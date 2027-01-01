use crate::domain_service::DomainCore;
use crate::mcp::pipeline::{build_tools_list_payload, dispatch_jsonrpc};
use crate::mcp::policy::{AuditLogger, ClientTokenStore, McpPrincipal, PolicyStore, RateLimiter};
use crate::mcp::registry::{build_domain_tools, McpRegistry};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::Arc;
use std::thread;

pub const MCP_API_ADDR: &str = "127.0.0.1:47334";
pub const MCP_BASE_URL: &str = "http://127.0.0.1:47334";

pub struct McpServerContext {
    pub core: Arc<DomainCore>,
    pub registry: Arc<McpRegistry>,
    pub policy_store: Arc<PolicyStore>,
    pub client_store: Arc<ClientTokenStore>,
    pub audit_logger: Arc<AuditLogger>,
    pub rate_limiter: Arc<RateLimiter>,
    pub on_mutation: Option<Arc<dyn Fn() + Send + Sync>>,
}

impl Clone for McpServerContext {
    fn clone(&self) -> Self {
        Self {
            core: Arc::clone(&self.core),
            registry: Arc::clone(&self.registry),
            policy_store: Arc::clone(&self.policy_store),
            client_store: Arc::clone(&self.client_store),
            audit_logger: Arc::clone(&self.audit_logger),
            rate_limiter: Arc::clone(&self.rate_limiter),
            on_mutation: self.on_mutation.clone(),
        }
    }
}

impl McpServerContext {
    pub fn new(core: Arc<DomainCore>, on_mutation: Option<Arc<dyn Fn() + Send + Sync>>) -> Self {
        let registry =
            McpRegistry::new(build_domain_tools()).expect("MCP tool registry must be unique");
        Self {
            core,
            registry: Arc::new(registry),
            policy_store: Arc::new(PolicyStore::new()),
            client_store: Arc::new(ClientTokenStore::new()),
            audit_logger: Arc::new(AuditLogger::new()),
            rate_limiter: Arc::new(RateLimiter::new(180)),
            on_mutation,
        }
    }
}

pub fn start_mcp_http_server(ctx: McpServerContext) {
    thread::spawn(move || {
        let Ok(listener) = TcpListener::bind(MCP_API_ADDR) else {
            eprintln!("[barao-vault] Não foi possível abrir {MCP_API_ADDR}");
            return;
        };
        for stream in listener.incoming().flatten() {
            let c = ctx.clone();
            thread::spawn(move || handle_http_connection(stream, c));
        }
    });
}

struct ParsedHttpRequest {
    method: String,
    path: String,
    query: String,
    headers: HashMap<String, String>,
    body: String,
}

fn read_http_request(stream: &mut TcpStream) -> Option<ParsedHttpRequest> {
    let mut reader = BufReader::new(stream.try_clone().ok()?);
    let mut req_line = String::new();
    if reader.read_line(&mut req_line).ok()? == 0 {
        return None;
    }
    let mut parts = req_line.split_whitespace();
    let method = parts.next()?.to_uppercase();
    let raw_target = parts.next()?;
    let (path, query) = match raw_target.split_once('?') {
        Some((p, q)) => (p.to_string(), q.to_string()),
        None => (raw_target.to_string(), String::new()),
    };

    let mut headers = HashMap::new();
    let mut content_length: usize = 0;
    loop {
        let mut header = String::new();
        if reader.read_line(&mut header).ok()? == 0 || header == "\r\n" || header == "\n" {
            break;
        }
        if let Some((k, v)) = header.split_once(':') {
            let key = k.trim().to_lowercase();
            let val = v.trim().to_string();
            if key == "content-length" {
                content_length = val.parse::<usize>().unwrap_or(0).min(1024 * 1024);
            }
            headers.insert(key, val);
        }
    }

    let mut body_bytes = vec![0u8; content_length];
    if content_length > 0 {
        reader.read_exact(&mut body_bytes).ok()?;
    }

    Some(ParsedHttpRequest {
        method,
        path,
        query,
        headers,
        body: String::from_utf8_lossy(&body_bytes).to_string(),
    })
}

fn write_http_response(
    stream: &mut TcpStream,
    status: u16,
    extra_headers: &[(&str, &str)],
    payload: Value,
) {
    let reason = match status {
        200 => "OK",
        201 => "Created",
        204 => "No Content",
        400 => "Bad Request",
        401 => "Unauthorized",
        403 => "Forbidden",
        404 => "Not Found",
        429 => "Too Many Requests",
        _ => "Internal Server Error",
    };
    let body = payload.to_string();
    let mut extra = String::new();
    for (k, v) in extra_headers {
        extra.push_str(&format!("{k}: {v}\r\n"));
    }
    let resp = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: http://127.0.0.1:1421\r\nAccess-Control-Allow-Headers: Authorization, Content-Type, X-MCP-Catalog\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\n{extra}Connection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(resp.as_bytes());
}

fn resolve_request_principal(
    req: &ParsedHttpRequest,
    ctx: &McpServerContext,
) -> Result<McpPrincipal, ()> {
    let policy = ctx.policy_store.load();
    if let Some(auth) = req.headers.get("authorization") {
        let token = auth
            .strip_prefix("Bearer ")
            .or_else(|| auth.strip_prefix("bearer "))
            .unwrap_or("");
        return ctx.client_store.authenticate_bearer(token).ok_or(());
    }
    if policy.require_bearer_token {
        return Err(());
    }
    Ok(McpPrincipal::local_owner())
}

fn parse_catalog_override(req: &ParsedHttpRequest) -> Option<&'static str> {
    if let Some(h) = req.headers.get("x-mcp-catalog") {
        if h.eq_ignore_ascii_case("compact") {
            return Some("compact");
        }
        if h.eq_ignore_ascii_case("classic") {
            return Some("classic");
        }
    }
    for pair in req.query.split('&') {
        if pair.eq_ignore_ascii_case("mode=compact") || pair.eq_ignore_ascii_case("catalog=compact")
        {
            return Some("compact");
        }
        if pair.eq_ignore_ascii_case("mode=classic") || pair.eq_ignore_ascii_case("catalog=classic")
        {
            return Some("classic");
        }
    }
    None
}

fn handle_http_connection(mut stream: TcpStream, ctx: McpServerContext) {
    let Some(req) = read_http_request(&mut stream) else {
        return;
    };

    if req.method == "OPTIONS" {
        write_http_response(&mut stream, 204, &[], json!({}));
        return;
    }

    match (req.method.as_str(), req.path.as_str()) {
        ("GET", "/health") => {
            let policy = ctx.policy_store.load();
            write_http_response(
                &mut stream,
                200,
                &[],
                json!({
                    "ok": true,
                    "service": "barao-vault",
                    "version": env!("CARGO_PKG_VERSION"),
                    "mcpEndpoint": format!("{MCP_BASE_URL}/api/mcp"),
                    "mcpEnabled": policy.enabled,
                    "catalogMode": policy.catalog_mode,
                    "requireBearerToken": policy.require_bearer_token
                }),
            );
        }
        ("GET", "/.well-known/oauth-protected-resource") => {
            write_http_response(
                &mut stream,
                200,
                &[],
                json!({
                    "resource": format!("{MCP_BASE_URL}/api/mcp"),
                    "bearer_methods_supported": ["header"],
                    "token_issuance": "Issue per-client bv_at_* tokens locally in Barão Vault -> MCP & Governança"
                }),
            );
        }
        ("GET", "/api/mcp") | ("GET", "/mcp") => {
            let www_auth = format!(
                "Bearer resource_metadata=\"{MCP_BASE_URL}/.well-known/oauth-protected-resource\""
            );
            let Ok(principal) = resolve_request_principal(&req, &ctx) else {
                write_http_response(
                    &mut stream,
                    401,
                    &[("WWW-Authenticate", &www_auth)],
                    json!({ "error": "Unauthorized: valid Bearer bv_at_* token required." }),
                );
                return;
            };
            let rate_key = format!("mcp:{}:{}", principal.user_id, principal.client_id);
            if !ctx.rate_limiter.check(&rate_key) {
                write_http_response(&mut stream, 429, &[], json!({ "error": "Rate limit exceeded" }));
                return;
            }

            let wants_sse = req
                .headers
                .get("accept")
                .map(|a| a.to_lowercase().contains("text/event-stream"))
                .unwrap_or(false);
            if wants_sse {
                let sse = "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-cache\r\nConnection: keep-alive\r\n\r\n: connected\n\n";
                let _ = stream.write_all(sse.as_bytes());
                return;
            }

            let catalog_override = parse_catalog_override(&req);
            let tools = build_tools_list_payload(
                &ctx.registry,
                &principal,
                &ctx.core,
                &ctx.policy_store,
                catalog_override,
            );
            write_http_response(
                &mut stream,
                200,
                &[],
                json!({
                    "server": "barao-vault",
                    "version": env!("CARGO_PKG_VERSION"),
                    "principal": {
                        "clientId": principal.client_id,
                        "clientOrigin": principal.client_origin,
                        "role": principal.role.as_str()
                    },
                    "tools": tools["tools"]
                }),
            );
        }
        ("POST", "/api/mcp") | ("POST", "/mcp") => {
            let www_auth = format!(
                "Bearer resource_metadata=\"{MCP_BASE_URL}/.well-known/oauth-protected-resource\""
            );
            let Ok(principal) = resolve_request_principal(&req, &ctx) else {
                write_http_response(
                    &mut stream,
                    401,
                    &[("WWW-Authenticate", &www_auth)],
                    json!({ "error": "Unauthorized: valid Bearer bv_at_* token required." }),
                );
                return;
            };
            let rate_key = format!("mcp:{}:{}", principal.user_id, principal.client_id);
            if !ctx.rate_limiter.check(&rate_key) {
                write_http_response(&mut stream, 429, &[], json!({ "error": "Rate limit exceeded" }));
                return;
            }

            let parsed_rpc: Value = match serde_json::from_str(&req.body) {
                Ok(v) => v,
                Err(e) => {
                    write_http_response(
                        &mut stream,
                        200,
                        &[],
                        json!({
                            "jsonrpc": "2.0",
                            "id": null,
                            "error": { "code": -32700, "message": format!("Parse error: {e}") }
                        }),
                    );
                    return;
                }
            };

            let is_call = parsed_rpc.get("method").and_then(Value::as_str) == Some("tools/call");
            let catalog_override = parse_catalog_override(&req);
            let resp = dispatch_jsonrpc(
                &parsed_rpc,
                &ctx.registry,
                &principal,
                &ctx.core,
                &ctx.policy_store,
                &ctx.audit_logger,
                catalog_override,
            );
            if is_call {
                if let Some(ref notify) = ctx.on_mutation {
                    notify();
                }
            }
            write_http_response(&mut stream, 200, &[], resp);
        }
        _ => write_http_response(&mut stream, 404, &[], json!({ "error": "Route not found" })),
    }
}

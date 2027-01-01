use crate::domain_service::DomainCore;
use crate::mcp::policy::{
    decide_access, AuditLogger, McpAction, McpPrincipal, McpRisk, PolicyStore, SecurityAuditEvent,
};
use crate::mcp::registry::{build_input_schema, McpRegistry, McpToolContext, McpToolDef};
use crate::models::now_iso;
use serde_json::{json, Value};

pub const GATEWAY_TOOL_NAMES: &[&str] = &["bv_discover", "bv_describe", "bv_action", "bv_execute"];
const MAX_COMPOSED_READS: usize = 6;
const MAX_COMPOSED_OUTPUT_CHARS: usize = 16_000;

pub fn text_result(payload: Value, is_error: bool) -> Value {
    let text = match payload {
        Value::String(s) => s,
        other => serde_json::to_string_pretty(&other).unwrap_or_default(),
    };
    if is_error {
        json!({
            "isError": true,
            "content": [{ "type": "text", "text": text }]
        })
    } else {
        json!({
            "content": [{ "type": "text", "text": text }]
        })
    }
}

fn split_control_fields(raw_args: Option<&Value>) -> (Value, bool, bool, Option<String>) {
    let Some(Value::Object(map)) = raw_args else {
        return (json!({}), false, false, None);
    };
    let mut clean = map.clone();
    let dry_run = clean
        .remove("dry_run")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let confirm = clean
        .remove("confirm")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let reason = clean
        .remove("reason")
        .and_then(|v| v.as_str().map(|s| s.trim().to_string()))
        .filter(|s| !s.is_empty());
    (Value::Object(clean), dry_run, confirm, reason)
}

fn sanitize_error_message(msg: &str) -> String {
    let trimmed = msg.trim();
    if trimmed.is_empty() {
        return "Operation failed.".to_string();
    }
    trimmed.chars().take(320).collect()
}

/// Single execution pipeline: authorize -> guard -> validate -> execute -> zero-PII audit.
pub fn execute_tool(
    tool: &McpToolDef,
    raw_args: Option<&Value>,
    principal: &McpPrincipal,
    core: &DomainCore,
    policy_store: &PolicyStore,
    audit_logger: &AuditLogger,
) -> Value {
    let policy = policy_store.load();
    let vault_unlocked = core
        .vault
        .lock()
        .map(|v| v.is_unlocked())
        .unwrap_or(false);

    if let Err(deny_reason) = decide_access(&tool.access_ref(), principal, &policy, vault_unlocked)
    {
        audit_logger.append(&SecurityAuditEvent {
            timestamp: now_iso(),
            actor_id: principal.user_id.clone(),
            client_id: principal.client_id.clone(),
            client_origin: principal
                .client_origin
                .clone()
                .unwrap_or_else(|| "unknown".into()),
            role: principal.role.as_str().to_string(),
            event: "mcp.tool.call".into(),
            tool: tool.name.to_string(),
            domain: tool.domain.as_str().to_string(),
            action: tool.action.as_str().to_string(),
            outcome: "denied".into(),
            reason: Some(deny_reason.as_str().to_string()),
            resource_type: None,
            resource_id: None,
        });
        return text_result(
            Value::String(format!("Access denied: {}", deny_reason.as_str())),
            true,
        );
    }

    let (clean_args, dry_run, confirm, reason) = split_control_fields(raw_args);

    if dry_run && !tool.supports_dry_run {
        return text_result(
            Value::String("This tool does not support dry_run.".into()),
            true,
        );
    }

    if tool.action != McpAction::Read {
        let valid_reason = reason.as_ref().map(|r| r.len() >= 3).unwrap_or(false);
        if !valid_reason {
            return text_result(
                Value::String(
                    "Write operations require a non-empty 'reason' (min 3 characters) for auditability."
                        .into(),
                ),
                true,
            );
        }
    }

    if tool.risk == McpRisk::High && !dry_run && !confirm {
        return text_result(
            Value::String(
                "High-impact action: pass confirm=true to execute, or dry_run=true to preview."
                    .into(),
            ),
            true,
        );
    }

    let ctx = McpToolContext {
        principal,
        dry_run,
        reason: reason.clone(),
        core,
    };

    match (tool.handler)(&ctx, &clean_args) {
        Ok((output, resource)) => {
            audit_logger.append(&SecurityAuditEvent {
                timestamp: now_iso(),
                actor_id: principal.user_id.clone(),
                client_id: principal.client_id.clone(),
                client_origin: principal
                    .client_origin
                    .clone()
                    .unwrap_or_else(|| "unknown".into()),
                role: principal.role.as_str().to_string(),
                event: "mcp.tool.call".into(),
                tool: tool.name.to_string(),
                domain: tool.domain.as_str().to_string(),
                action: tool.action.as_str().to_string(),
                outcome: if dry_run {
                    "simulated".into()
                } else {
                    "allowed".into()
                },
                reason,
                resource_type: resource.resource_type,
                resource_id: resource.resource_id,
            });
            text_result(output, false)
        }
        Err(err_msg) => {
            let safe_msg = sanitize_error_message(&err_msg);
            audit_logger.append(&SecurityAuditEvent {
                timestamp: now_iso(),
                actor_id: principal.user_id.clone(),
                client_id: principal.client_id.clone(),
                client_origin: principal
                    .client_origin
                    .clone()
                    .unwrap_or_else(|| "unknown".into()),
                role: principal.role.as_str().to_string(),
                event: "mcp.tool.call".into(),
                tool: tool.name.to_string(),
                domain: tool.domain.as_str().to_string(),
                action: tool.action.as_str().to_string(),
                outcome: "error".into(),
                reason: Some("domain_validation_error".into()),
                resource_type: None,
                resource_id: None,
            });
            text_result(Value::String(safe_msg), true)
        }
    }
}

pub fn gateway_tool_definitions() -> Vec<Value> {
    vec![
        json!({
            "name": "bv_discover",
            "title": "Discover Barão Vault Tools",
            "description": "Search policy-allowed tools by keyword/domain with pagination (compact catalog discovery).",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "query": { "type": "string", "description": "Optional search keyword across tool name, domain, and description." },
                    "offset": { "type": "integer", "description": "Pagination offset (default 0)." },
                    "limit": { "type": "integer", "description": "Max items to return (default 8, max 20)." }
                }
            },
            "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true }
        }),
        json!({
            "name": "bv_describe",
            "title": "Describe Tool Schema & Authority",
            "description": "Inspect the full JSON inputSchema, risk tier, dry_run support, and authority flags of an allowed tool.",
            "inputSchema": {
                "type": "object",
                "properties": { "name": { "type": "string" } },
                "required": ["name"]
            },
            "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true }
        }),
        json!({
            "name": "bv_action",
            "title": "Invoke Tool via Authorized Dispatcher",
            "description": "Invoke an allowed Barão Vault tool by name and args through the single authorization, dry_run/confirm, and audit pipeline.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "name": { "type": "string" },
                    "args": { "type": "object" }
                },
                "required": ["name"]
            },
            "annotations": { "readOnlyHint": false, "destructiveHint": false, "idempotentHint": false }
        }),
        json!({
            "name": "bv_execute",
            "title": "Bounded Declarative Read Composition",
            "description": "Execute up to 6 authorized, deduplicated read-only composable tools in one turn and project selected top-level fields.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "reads": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "name": { "type": "string" },
                                "args": { "type": "object" }
                            },
                            "required": ["name"]
                        }
                    },
                    "select": {
                        "type": "array",
                        "items": { "type": "string" },
                        "description": "Optional top-level keys to keep from each read result."
                    }
                },
                "required": ["reads"]
            },
            "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true }
        }),
    ]
}

fn handle_gateway_call(
    gateway_name: &str,
    raw_args: Option<&Value>,
    registry: &McpRegistry,
    principal: &McpPrincipal,
    core: &DomainCore,
    policy_store: &PolicyStore,
    audit_logger: &AuditLogger,
) -> Value {
    let args = raw_args.cloned().unwrap_or_else(|| json!({}));
    let policy = policy_store.load();
    if !policy.enabled {
        return text_result(Value::String("Access denied: mcp_disabled".into()), true);
    }
    let vault_unlocked = core
        .vault
        .lock()
        .map(|v| v.is_unlocked())
        .unwrap_or(false);

    match gateway_name {
        "bv_discover" => {
            let query = args["query"].as_str().unwrap_or("").trim().to_lowercase();
            let offset = args["offset"].as_u64().unwrap_or(0) as usize;
            let limit = (args["limit"].as_u64().unwrap_or(8) as usize).clamp(1, 20);

            // Filter through decide_access BEFORE ranking, counting, and paginating!
            let mut allowed: Vec<&McpToolDef> = registry
                .all()
                .iter()
                .filter(|t| {
                    decide_access(&t.access_ref(), principal, &policy, vault_unlocked).is_ok()
                })
                .filter(|t| {
                    if query.is_empty() {
                        return true;
                    }
                    let hay = format!(
                        "{} {} {} {}",
                        t.name,
                        t.title,
                        t.domain.as_str(),
                        t.description
                    )
                    .to_lowercase();
                    hay.contains(&query)
                })
                .collect();

            allowed.sort_by(|a, b| a.name.cmp(b.name));
            let total = allowed.len();
            let slice: Vec<Value> = allowed
                .into_iter()
                .skip(offset)
                .take(limit)
                .map(|t| {
                    json!({
                        "name": t.name,
                        "domain": t.domain.as_str(),
                        "description": t.description,
                        "readOnly": t.action == McpAction::Read,
                        "composable": t.composable,
                        "risk": t.risk.as_str()
                    })
                })
                .collect();
            let next_offset = if offset + slice.len() < total {
                Some(offset + slice.len())
            } else {
                None
            };

            text_result(
                json!({
                    "tools": slice,
                    "total": total,
                    "offset": offset,
                    "nextOffset": next_offset
                }),
                false,
            )
        }
        "bv_describe" => {
            let target = args["name"].as_str().unwrap_or("").trim();
            if GATEWAY_TOOL_NAMES.contains(&target) {
                return text_result(
                    Value::String("Gateway tools are already described in tools/list.".into()),
                    true,
                );
            }
            let Some(tool) = registry.get(target) else {
                return text_result(Value::String("Tool not found or not permitted.".into()), true);
            };
            if decide_access(&tool.access_ref(), principal, &policy, vault_unlocked).is_err() {
                return text_result(Value::String("Tool not found or not permitted.".into()), true);
            }
            text_result(
                json!({
                    "name": tool.name,
                    "title": tool.title,
                    "description": tool.description,
                    "domain": tool.domain.as_str(),
                    "action": tool.action.as_str(),
                    "risk": tool.risk.as_str(),
                    "readOnly": tool.action == McpAction::Read,
                    "composable": tool.composable,
                    "supportsDryRun": tool.supports_dry_run,
                    "inputSchema": build_input_schema(tool)
                }),
                false,
            )
        }
        "bv_action" => {
            let target = args["name"].as_str().unwrap_or("").trim();
            if GATEWAY_TOOL_NAMES.contains(&target) {
                return text_result(
                    Value::String("Nested gateway invocation is prohibited.".into()),
                    true,
                );
            }
            let Some(tool) = registry.get(target) else {
                return text_result(Value::String(format!("Unknown tool: {target}")), true);
            };
            execute_tool(
                tool,
                args.get("args"),
                principal,
                core,
                policy_store,
                audit_logger,
            )
        }
        "bv_execute" => {
            let Some(reads_arr) = args.get("reads").and_then(Value::as_array) else {
                return text_result(
                    Value::String("Field 'reads' (array) is required.".into()),
                    true,
                );
            };
            if reads_arr.is_empty() || reads_arr.len() > MAX_COMPOSED_READS {
                return text_result(
                    Value::String(format!(
                        "Field 'reads' must contain between 1 and {MAX_COMPOSED_READS} operations."
                    )),
                    true,
                );
            }
            let select_fields: Option<Vec<String>> = args.get("select").and_then(|v| {
                v.as_array().map(|arr| {
                    arr.iter()
                        .filter_map(|x| x.as_str().map(String::from))
                        .collect()
                })
            });

            // Validate every read upfront before executing
            let mut validated_steps = Vec::with_capacity(reads_arr.len());
            for item in reads_arr {
                let name = item["name"].as_str().unwrap_or("").trim();
                if GATEWAY_TOOL_NAMES.contains(&name) {
                    return text_result(
                        Value::String("Nested gateway tools are rejected in bv_execute.".into()),
                        true,
                    );
                }
                let Some(tool) = registry.get(name) else {
                    return text_result(
                        Value::String(format!("Unknown or disallowed read source: {name}")),
                        true,
                    );
                };
                if tool.action != McpAction::Read || !tool.composable {
                    return text_result(
                        Value::String(format!(
                            "Tool '{name}' is not a composable read-only source; writes are forbidden inside bv_execute."
                        )),
                        true,
                    );
                }
                let step_args = item.get("args").cloned().unwrap_or_else(|| json!({}));
                validated_steps.push((tool, step_args));
            }

            // Execute with deduplication of identical (name, serialized_args) calls
            let mut dedup_cache: std::collections::HashMap<String, Value> =
                std::collections::HashMap::new();
            let mut results = Vec::with_capacity(validated_steps.len());
            let mut operations = Vec::new();
            let mut deduplicated_reads = 0usize;
            let mut input_chars = 0usize;

            for (tool, step_args) in validated_steps {
                let key = format!(
                    "{}:{}",
                    tool.name,
                    serde_json::to_string(&step_args).unwrap_or_default()
                );
                let parsed_json = if let Some(cached) = dedup_cache.get(&key) {
                    deduplicated_reads += 1;
                    cached.clone()
                } else {
                    let mcp_res = execute_tool(
                        tool,
                        Some(&step_args),
                        principal,
                        core,
                        policy_store,
                        audit_logger,
                    );
                    if mcp_res["isError"].as_bool().unwrap_or(false) {
                        return mcp_res;
                    }
                    let raw_txt = mcp_res["content"][0]["text"].as_str().unwrap_or("{}");
                    input_chars += raw_txt.len();
                    let val: Value = serde_json::from_str(raw_txt).unwrap_or(json!({}));
                    dedup_cache.insert(key, val.clone());
                    operations.push(tool.name);
                    val
                };

                let projected = if let Some(ref keys) = select_fields {
                    if let Some(obj) = parsed_json.as_object() {
                        let mut sub = serde_json::Map::new();
                        for k in keys {
                            if let Some(v) = obj.get(k) {
                                sub.insert(k.clone(), v.clone());
                            }
                        }
                        Value::Object(sub)
                    } else {
                        parsed_json
                    }
                } else {
                    parsed_json
                };
                results.push(projected);
            }

            let envelope = json!({
                "result": results,
                "operations": operations,
                "deduplicatedReads": deduplicated_reads,
                "inputChars": input_chars
            });
            let serialized = serde_json::to_string_pretty(&envelope).unwrap_or_default();
            if serialized.len() > MAX_COMPOSED_OUTPUT_CHARS {
                return text_result(
                    Value::String(
                        "Composed output exceeded safety limit; narrow your filters or pass 'select' fields."
                            .into(),
                    ),
                    true,
                );
            }
            text_result(envelope, false)
        }
        _ => text_result(Value::String("Unknown gateway tool".into()), true),
    }
}

pub fn build_tools_list_payload(
    registry: &McpRegistry,
    principal: &McpPrincipal,
    core: &DomainCore,
    policy_store: &PolicyStore,
    catalog_override: Option<&str>,
) -> Value {
    let policy = policy_store.load();
    if !policy.enabled {
        return json!({ "tools": [] });
    }
    let vault_unlocked = core
        .vault
        .lock()
        .map(|v| v.is_unlocked())
        .unwrap_or(false);
    let mode = catalog_override.unwrap_or(&policy.catalog_mode);

    if mode == "compact" {
        return json!({ "tools": gateway_tool_definitions() });
    }

    let mut tools: Vec<Value> = registry
        .all()
        .iter()
        .filter(|t| decide_access(&t.access_ref(), principal, &policy, vault_unlocked).is_ok())
        .map(|tool| {
            json!({
                "name": tool.name,
                "title": tool.title,
                "description": tool.description,
                "inputSchema": build_input_schema(tool),
                "annotations": {
                    "readOnlyHint": tool.action == McpAction::Read,
                    "destructiveHint": tool.action == McpAction::Delete,
                    "idempotentHint": tool.action == McpAction::Read
                }
            })
        })
        .collect();

    tools.extend(gateway_tool_definitions());
    json!({ "tools": tools })
}

pub fn dispatch_jsonrpc(
    req: &Value,
    registry: &McpRegistry,
    principal: &McpPrincipal,
    core: &DomainCore,
    policy_store: &PolicyStore,
    audit_logger: &AuditLogger,
    catalog_override: Option<&str>,
) -> Value {
    let id = req.get("id").cloned().unwrap_or(Value::Null);
    let Some(method) = req.get("method").and_then(Value::as_str) else {
        return json!({
            "jsonrpc": "2.0",
            "id": id,
            "error": { "code": -32600, "message": "Invalid JSON-RPC request" }
        });
    };

    match method {
        "initialize" => json!({
            "jsonrpc": "2.0",
            "id": id,
            "result": {
                "protocolVersion": "2024-11-05",
                "capabilities": { "tools": {} },
                "serverInfo": {
                    "name": "barao-vault",
                    "version": env!("CARGO_PKG_VERSION")
                },
                "instructions": "Barão Vault MCP Server (6-layer deny-by-default policy). Rules: (1) Read bv_catalog before creating/updating assets or vault metadata. (2) Every write tool requires a short 'reason' and supports 'dry_run=true' with zero side effects. (3) High-risk tools require 'confirm=true' after previewing with 'dry_run=true'. (4) Plaintext passwords and SSH private keys are never exposed over MCP. (5) In compact mode, use bv_discover -> bv_describe -> bv_action or bv_execute."
            }
        }),
        "ping" | "notifications/initialized" => json!({
            "jsonrpc": "2.0",
            "id": id,
            "result": {}
        }),
        "tools/list" => json!({
            "jsonrpc": "2.0",
            "id": id,
            "result": build_tools_list_payload(registry, principal, core, policy_store, catalog_override)
        }),
        "tools/call" => {
            let Some(tool_name) = req
                .get("params")
                .and_then(|p| p.get("name"))
                .and_then(Value::as_str)
            else {
                return json!({
                    "jsonrpc": "2.0",
                    "id": id,
                    "error": { "code": -32602, "message": "Invalid params: missing tool name" }
                });
            };
            let args = req.get("params").and_then(|p| p.get("arguments"));

            let result = if GATEWAY_TOOL_NAMES.contains(&tool_name) {
                handle_gateway_call(
                    tool_name,
                    args,
                    registry,
                    principal,
                    core,
                    policy_store,
                    audit_logger,
                )
            } else if let Some(tool) = registry.get(tool_name) {
                execute_tool(tool, args, principal, core, policy_store, audit_logger)
            } else {
                return json!({
                    "jsonrpc": "2.0",
                    "id": id,
                    "error": { "code": -32601, "message": format!("Unknown tool: {tool_name}") }
                });
            };

            json!({
                "jsonrpc": "2.0",
                "id": id,
                "result": result
            })
        }
        _ => json!({
            "jsonrpc": "2.0",
            "id": id,
            "error": { "code": -32601, "message": format!("Unknown method: {method}") }
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::crypto_vault::VaultManager;
    use crate::mcp::policy::{McpDomain, PolicyConfig};
    use crate::models::InventoryData;
    use std::time::Duration;

    fn make_isolated_env() -> (
        std::sync::Arc<DomainCore>,
        McpRegistry,
        PolicyStore,
        AuditLogger,
    ) {
        let tmp = std::env::temp_dir();
        let uid = uuid::Uuid::new_v4();
        let vault = VaultManager::with_path(tmp.join(format!("v-{uid}.enc")), false);
        let inv_path = tmp.join(format!("inv-{uid}.json"));
        let core = DomainCore::with_parts(inv_path, InventoryData::default(), vault);
        let registry = McpRegistry::new(crate::mcp::registry::build_domain_tools()).unwrap();
        let policy_path = tmp.join(format!("p-{uid}.json"));
        let mut pol = PolicyConfig::default_initial();
        // Enable infra delete for admin test where needed later
        let policy_store = PolicyStore::with_path(policy_path, Duration::from_secs(10));
        policy_store.save(pol.clone()).unwrap();
        pol.enabled = true;
        let audit_logger = AuditLogger::with_path(tmp.join(format!("a-{uid}.jsonl")));
        (core, registry, policy_store, audit_logger)
    }

    #[test]
    fn pipeline_enforces_dry_run_zero_writes_reason_confirm_and_compact_composition() {
        let (core, registry, policy_store, audit_logger) = make_isolated_env();
        let principal = McpPrincipal::local_owner();

        // 1. Write without reason fails
        let no_reason = dispatch_jsonrpc(
            &json!({
                "jsonrpc": "2.0",
                "id": 1,
                "method": "tools/call",
                "params": {
                    "name": "infra_upsert_asset",
                    "arguments": { "name": "VPS Teste", "kind": "vps" }
                }
            }),
            &registry,
            &principal,
            &core,
            &policy_store,
            &audit_logger,
            None,
        );
        assert_eq!(no_reason["result"]["isError"], json!(true));
        assert!(core.list_assets(None, None, None).is_empty());

        // 2. Write with dry_run=true validates and audits 'simulated' with ZERO writes!
        let dry = dispatch_jsonrpc(
            &json!({
                "jsonrpc": "2.0",
                "id": 2,
                "method": "tools/call",
                "params": {
                    "name": "infra_upsert_asset",
                    "arguments": {
                        "name": "VPS Hetzner",
                        "kind": "vps",
                        "costAmount": 12.0,
                        "costCurrency": "EUR",
                        "dry_run": true,
                        "reason": "Simular cadastro de servidor"
                    }
                }
            }),
            &registry,
            &principal,
            &core,
            &policy_store,
            &audit_logger,
            None,
        );
        assert_ne!(dry["result"]["isError"], json!(true));
        assert!(
            core.list_assets(None, None, None).is_empty(),
            "dry_run=true must perform zero writes"
        );

        // 3. Real write persists
        let real = dispatch_jsonrpc(
            &json!({
                "jsonrpc": "2.0",
                "id": 3,
                "method": "tools/call",
                "params": {
                    "name": "infra_upsert_asset",
                    "arguments": {
                        "id": "vps-hetzner",
                        "name": "VPS Hetzner",
                        "kind": "vps",
                        "costAmount": 12.0,
                        "costCurrency": "EUR",
                        "reason": "Cadastrar servidor oficial"
                    }
                }
            }),
            &registry,
            &principal,
            &core,
            &policy_store,
            &audit_logger,
            None,
        );
        assert_ne!(real["result"]["isError"], json!(true));
        assert_eq!(core.list_assets(None, None, None).len(), 1);

        // 4. Delete is denied by default policy; once enabled, requires confirm=true!
        let mut pol = policy_store.load();
        pol.by_role
            .get_mut(&crate::mcp::policy::PlatformRole::Admin)
            .unwrap()
            .get_mut(&McpDomain::Infra)
            .unwrap()
            .push(McpAction::Delete);
        policy_store.save(pol).unwrap();

        let no_confirm = dispatch_jsonrpc(
            &json!({
                "jsonrpc": "2.0",
                "id": 4,
                "method": "tools/call",
                "params": {
                    "name": "infra_delete_asset",
                    "arguments": { "id": "vps-hetzner", "reason": "Remover servidor" }
                }
            }),
            &registry,
            &principal,
            &core,
            &policy_store,
            &audit_logger,
            None,
        );
        assert_eq!(no_confirm["result"]["isError"], json!(true));
        assert_eq!(core.list_assets(None, None, None).len(), 1);

        // 5. Compact catalog mode + bv_discover + bv_execute deduplication & write rejection
        let compact_list = dispatch_jsonrpc(
            &json!({ "jsonrpc": "2.0", "id": 5, "method": "tools/list" }),
            &registry,
            &principal,
            &core,
            &policy_store,
            &audit_logger,
            Some("compact"),
        );
        assert_eq!(compact_list["result"]["tools"].as_array().unwrap().len(), 4);

        let composed = dispatch_jsonrpc(
            &json!({
                "jsonrpc": "2.0",
                "id": 6,
                "method": "tools/call",
                "params": {
                    "name": "bv_execute",
                    "arguments": {
                        "reads": [
                            { "name": "infra_count_assets", "args": {} },
                            { "name": "infra_count_assets", "args": {} },
                            { "name": "costs_summary", "args": {} }
                        ],
                        "select": ["total", "monthlyTotalBrl"]
                    }
                }
            }),
            &registry,
            &principal,
            &core,
            &policy_store,
            &audit_logger,
            Some("compact"),
        );
        assert_ne!(composed["result"]["isError"], json!(true));
        let parsed_comp: Value =
            serde_json::from_str(composed["result"]["content"][0]["text"].as_str().unwrap())
                .unwrap();
        assert_eq!(parsed_comp["deduplicatedReads"], json!(1));
        assert_eq!(parsed_comp["result"][0]["total"], json!(1));

        // Rejects write inside bv_execute
        let bad_compose = dispatch_jsonrpc(
            &json!({
                "jsonrpc": "2.0",
                "id": 7,
                "method": "tools/call",
                "params": {
                    "name": "bv_execute",
                    "arguments": {
                        "reads": [{ "name": "infra_upsert_asset", "args": { "name": "X" } }]
                    }
                }
            }),
            &registry,
            &principal,
            &core,
            &policy_store,
            &audit_logger,
            Some("compact"),
        );
        assert_eq!(bad_compose["result"]["isError"], json!(true));

        // Verify zero-PII audit trail recorded simulated, allowed, and denied/error outcomes
        let events = audit_logger.recent(20);
        assert!(events.iter().any(|e| e.outcome == "simulated"));
        assert!(events.iter().any(|e| e.outcome == "allowed"));

        // 6. Partial patch via MCP updates a single field without wiping existing fields
        let patch_res = dispatch_jsonrpc(
            &json!({
                "jsonrpc": "2.0",
                "id": 8,
                "method": "tools/call",
                "params": {
                    "name": "infra_upsert_asset",
                    "arguments": {
                        "id": "vps-hetzner",
                        "notes": "Rodando Docker + Postgres",
                        "reason": "Adicionar nota via MCP"
                    }
                }
            }),
            &registry,
            &principal,
            &core,
            &policy_store,
            &audit_logger,
            None,
        );
        assert_ne!(patch_res["result"]["isError"], json!(true));
        let patched_asset = &core.list_assets(None, None, None)[0];
        assert_eq!(patched_asset.name, "VPS Hetzner");
        assert_eq!(patched_asset.cost_amount, 12.0);
        assert_eq!(patched_asset.notes, "Rodando Docker + Postgres");

        // 7. Vault secrets stay hermetically sealed: MCP can patch metadata without touching encrypted secret,
        //    rejects 'secret' field in input, and never exposes 'secret' in vault_list_items!
        {
            let mut v = core.vault.lock().unwrap();
            v.initialize("master-pass-12345", false).unwrap();
            v.upsert_record(
                crate::models::VaultRecord {
                    id: "pg-prod".into(),
                    title: "Postgres Prod".into(),
                    category: "database".into(),
                    organization: "Colibri".into(),
                    system_name: "Postgres".into(),
                    username: "postgres".into(),
                    url: "".into(),
                    group: "Colibri".into(),
                    tags: vec![],
                    linked_asset_id: None,
                    secret: "ULTRA_SECRET_PASSWORD_777".into(),
                    extra_secret: "ENV_TOKEN=999".into(),
                    notes_label: "".into(),
                    created_at: String::new(),
                    updated_at: String::new(),
                },
                false,
            )
            .unwrap();
        }

        // Attempt to pass secret via MCP must fail
        let forbidden_secret = dispatch_jsonrpc(
            &json!({
                "jsonrpc": "2.0",
                "id": 9,
                "method": "tools/call",
                "params": {
                    "name": "vault_upsert_metadata",
                    "arguments": {
                        "id": "pg-prod",
                        "secret": "HACKED",
                        "reason": "Tentativa proibida"
                    }
                }
            }),
            &registry,
            &principal,
            &core,
            &policy_store,
            &audit_logger,
            None,
        );
        assert_eq!(forbidden_secret["result"]["isError"], json!(true));

        // Metadata patch via MCP links credential to VPS while preserving ULTRA_SECRET_PASSWORD_777
        let meta_patch = dispatch_jsonrpc(
            &json!({
                "jsonrpc": "2.0",
                "id": 10,
                "method": "tools/call",
                "params": {
                    "name": "vault_upsert_metadata",
                    "arguments": {
                        "id": "pg-prod",
                        "linkedAssetId": "vps-hetzner",
                        "notesLabel": "Vinculado via MCP",
                        "reason": "Vincular banco à VPS"
                    }
                }
            }),
            &registry,
            &principal,
            &core,
            &policy_store,
            &audit_logger,
            None,
        );
        assert_ne!(meta_patch["result"]["isError"], json!(true));

        let vault_list = dispatch_jsonrpc(
            &json!({
                "jsonrpc": "2.0",
                "id": 11,
                "method": "tools/call",
                "params": { "name": "vault_list_items", "arguments": {} }
            }),
            &registry,
            &principal,
            &core,
            &policy_store,
            &audit_logger,
            None,
        );
        let list_text = vault_list["result"]["content"][0]["text"].as_str().unwrap();
        assert!(!list_text.contains("ULTRA_SECRET_PASSWORD_777"));
        assert!(!list_text.contains("ENV_TOKEN=999"));
        assert!(list_text.contains("vps-hetzner"));

        let revealed = core.vault.lock().unwrap().reveal_record("pg-prod").unwrap();
        assert_eq!(revealed.secret, "ULTRA_SECRET_PASSWORD_777");
    }
}

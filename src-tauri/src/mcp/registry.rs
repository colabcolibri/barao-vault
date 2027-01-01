use crate::domain_service::DomainCore;
use crate::mcp::policy::{McpAction, McpDomain, McpPrincipal, McpRisk, ToolAccessRef};
use crate::models::AppSettings;
use crate::ssh_ops::{build_safe_ssh_shell_command, open_ssh_in_terminal, terminate_ssh_pid};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

pub struct McpToolContext<'a> {
    pub principal: &'a McpPrincipal,
    pub dry_run: bool,
    pub reason: Option<String>,
    pub core: &'a DomainCore,
}

#[derive(Debug, Clone)]
pub struct AuditResourceInfo {
    pub resource_type: Option<String>,
    pub resource_id: Option<String>,
}

pub type ToolHandlerFn =
    fn(&McpToolContext<'_>, &Value) -> Result<(Value, AuditResourceInfo), String>;

pub struct McpToolDef {
    pub name: &'static str,
    pub title: &'static str,
    pub description: &'static str,
    pub domain: McpDomain,
    pub action: McpAction,
    pub risk: McpRisk,
    pub capability: Option<&'static str>,
    pub supports_dry_run: bool,
    pub composable: bool,
    pub requires_unlocked_vault: bool,
    pub base_schema: fn() -> Value,
    pub handler: ToolHandlerFn,
}

impl McpToolDef {
    pub fn access_ref(&self) -> ToolAccessRef<'_> {
        ToolAccessRef {
            name: self.name,
            domain: self.domain,
            action: self.action,
            capability: self.capability,
            requires_unlocked_vault: self.requires_unlocked_vault,
        }
    }
}

/// Auto-injects `dry_run`, `confirm`, and `reason` according to the MCP standard.
pub fn build_input_schema(tool: &McpToolDef) -> Value {
    let mut base = (tool.base_schema)();
    let obj = base.as_object_mut().expect("schema must be object");
    obj.insert("type".into(), json!("object"));

    let mut required: Vec<String> = obj
        .get("required")
        .and_then(|r| r.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|v| v.as_str().map(String::from))
                .collect()
        })
        .unwrap_or_default();

    let props = obj
        .entry("properties")
        .or_insert_with(|| json!({}))
        .as_object_mut()
        .expect("properties must be object");

    if tool.action != McpAction::Read {
        props.insert(
            "reason".into(),
            json!({
                "type": "string",
                "description": "Short non-empty audit reason explaining why this mutation is being performed."
            }),
        );
        if !required.iter().any(|r| r == "reason") {
            required.push("reason".into());
        }
    }

    if tool.supports_dry_run {
        props.insert(
            "dry_run".into(),
            json!({
                "type": "boolean",
                "description": "Simulate and validate the operation, returning a preview with zero disk writes."
            }),
        );
    }

    if tool.risk == McpRisk::High {
        props.insert(
            "confirm".into(),
            json!({
                "type": "boolean",
                "description": "Required (true) to execute high-impact operations. Run with dry_run=true first."
            }),
        );
    }

    if !required.is_empty() {
        obj.insert("required".into(), json!(required));
    }

    base
}

pub struct McpRegistry {
    tools: Vec<McpToolDef>,
    by_name: HashMap<&'static str, usize>,
}

impl McpRegistry {
    pub fn new(tools: Vec<McpToolDef>) -> Result<Self, String> {
        let mut seen = HashSet::new();
        let mut by_name = HashMap::new();
        for (idx, tool) in tools.iter().enumerate() {
            if !seen.insert(tool.name) {
                return Err(format!("Duplicate MCP tool name: {}", tool.name));
            }
            by_name.insert(tool.name, idx);
        }
        Ok(Self { tools, by_name })
    }

    pub fn all(&self) -> &[McpToolDef] {
        &self.tools
    }

    pub fn get(&self, name: &str) -> Option<&McpToolDef> {
        self.by_name.get(name).map(|&idx| &self.tools[idx])
    }
}

#[allow(dead_code)]
fn parse_string_list(val: Option<&Value>) -> Vec<String> {
    let Some(v) = val else {
        return Vec::new();
    };
    if let Some(arr) = v.as_array() {
        return arr
            .iter()
            .filter_map(|i| i.as_str().map(String::from))
            .collect();
    }
    if let Some(s) = v.as_str() {
        return s.split(',').map(|p| p.trim().to_string()).collect();
    }
    Vec::new()
}

pub fn build_domain_tools() -> Vec<McpToolDef> {
    vec![
        McpToolDef {
            name: "bv_catalog",
            title: "Barão Vault Closed Catalog",
            description: "Read closed-catalog enum values (assetKinds, environments, currencies, billingCycles, vaultCategories) before creating or updating items.",
            domain: McpDomain::Infra,
            action: McpAction::Read,
            risk: McpRisk::Low,
            capability: Some("infra:read"),
            supports_dry_run: false,
            composable: true,
            requires_unlocked_vault: false,
            base_schema: || json!({ "type": "object", "properties": {} }),
            handler: |_ctx, _args| {
                Ok((
                    DomainCore::catalog_enums(),
                    AuditResourceInfo {
                        resource_type: Some("catalog".into()),
                        resource_id: None,
                    },
                ))
            },
        },
        McpToolDef {
            name: "infra_list_assets",
            title: "List Infrastructure Assets",
            description: "List registered VPS servers, domains, databases, cloud accounts, and SaaS services with optional kind, group, or search filters.",
            domain: McpDomain::Infra,
            action: McpAction::Read,
            risk: McpRisk::Low,
            capability: Some("infra:read"),
            supports_dry_run: false,
            composable: true,
            requires_unlocked_vault: false,
            base_schema: || {
                json!({
                    "type": "object",
                    "properties": {
                        "kind": { "type": "string", "description": "Optional kind filter (vps, domain, database, cloud, saas, api, other)" },
                        "group": { "type": "string", "description": "Optional project/group filter" },
                        "search": { "type": "string", "description": "Optional text search across name, host, provider, notes, and tags" }
                    }
                })
            },
            handler: |ctx, args| {
                let list = ctx.core.list_assets(
                    args.get("kind").and_then(Value::as_str),
                    args.get("group").and_then(Value::as_str),
                    args.get("search").and_then(Value::as_str),
                );
                Ok((
                    json!({ "assets": list, "count": list.len() }),
                    AuditResourceInfo {
                        resource_type: Some("infra_asset".into()),
                        resource_id: None,
                    },
                ))
            },
        },
        McpToolDef {
            name: "infra_count_assets",
            title: "Count Infrastructure Assets",
            description: "Return exact source-side counts of registered infrastructure assets grouped by kind and environment.",
            domain: McpDomain::Infra,
            action: McpAction::Read,
            risk: McpRisk::Low,
            capability: Some("infra:read"),
            supports_dry_run: false,
            composable: true,
            requires_unlocked_vault: false,
            base_schema: || json!({ "type": "object", "properties": {} }),
            handler: |ctx, _args| {
                Ok((
                    ctx.core.count_assets_exact(),
                    AuditResourceInfo {
                        resource_type: Some("infra_asset".into()),
                        resource_id: None,
                    },
                ))
            },
        },
        McpToolDef {
            name: "infra_get_asset",
            title: "Get Asset Full Details & Live Connection Status",
            description: "Fetch a single infrastructure asset by id along with its cached connection status and linked vault credential metadata (zero secrets).",
            domain: McpDomain::Infra,
            action: McpAction::Read,
            risk: McpRisk::Low,
            capability: Some("infra:read"),
            supports_dry_run: false,
            composable: true,
            requires_unlocked_vault: false,
            base_schema: || {
                json!({
                    "type": "object",
                    "properties": { "id": { "type": "string" } },
                    "required": ["id"]
                })
            },
            handler: |ctx, args| {
                let id = args["id"].as_str().unwrap_or("").trim();
                let asset = ctx
                    .core
                    .list_assets(None, None, None)
                    .into_iter()
                    .find(|a| a.id == id)
                    .ok_or_else(|| format!("Asset '{id}' not found."))?;
                let ping = ctx
                    .core
                    .pings
                    .lock()
                    .ok()
                    .and_then(|m| m.get(id).cloned());
                let linked_vault = ctx
                    .core
                    .list_vault_meta()
                    .unwrap_or_default()
                    .into_iter()
                    .filter(|v| v.linked_asset_id.as_deref() == Some(id))
                    .collect::<Vec<_>>();
                Ok((
                    json!({
                        "asset": asset,
                        "connectionStatus": ping,
                        "linkedVaultMetadata": linked_vault
                    }),
                    AuditResourceInfo {
                        resource_type: Some("infra_asset".into()),
                        resource_id: Some(id.to_string()),
                    },
                ))
            },
        },
        McpToolDef {
            name: "infra_upsert_asset",
            title: "Create or Partial-Patch Infrastructure Asset",
            description: "Create a new asset (requires 'name') or update any subset of fields on an existing asset by 'id' (partial patch supported — omitted fields keep their existing values).",
            domain: McpDomain::Infra,
            action: McpAction::Upsert,
            risk: McpRisk::Medium,
            capability: Some("infra:write"),
            supports_dry_run: true,
            composable: false,
            requires_unlocked_vault: false,
            base_schema: || {
                json!({
                    "type": "object",
                    "properties": {
                        "id": { "type": "string", "description": "Asset id to update (partial patch) or custom slug for creation." },
                        "name": { "type": "string" },
                        "kind": { "type": "string" },
                        "organization": { "type": "string", "description": "Top-level organization (e.g. Colibri, Phomenta, Pessoal)." },
                        "provider": { "type": "string", "description": "Vendor/company account name (e.g. Hostinger, Railway, Supabase, Google)." },
                        "environment": { "type": "string" },
                        "group": { "type": "string" },
                        "tags": { "type": "array", "items": { "type": "string" } },
                        "host": { "type": "string" },
                        "sshPort": { "type": "integer" },
                        "sshUser": { "type": "string" },
                        "sshKeyPath": { "type": "string" },
                        "panelUrl": { "type": "string" },
                        "region": { "type": "string" },
                        "specs": { "type": "string" },
                        "costAmount": { "type": "number" },
                        "costCurrency": { "type": "string" },
                        "billingCycle": { "type": "string" },
                        "nextRenewal": { "type": "string", "description": "YYYY-MM-DD" },
                        "notes": { "type": "string" }
                    }
                })
            },
            handler: |ctx, args| {
                let saved = ctx.core.patch_or_create_asset(args, ctx.dry_run)?;
                let id = saved.id.clone();
                Ok((
                    json!({ "dry_run": ctx.dry_run, "asset": saved }),
                    AuditResourceInfo {
                        resource_type: Some("infra_asset".into()),
                        resource_id: Some(id),
                    },
                ))
            },
        },
        McpToolDef {
            name: "infra_delete_asset",
            title: "Delete Infrastructure Asset",
            description: "Delete an infrastructure asset by id. Disabled by default in policy; requires confirm=true.",
            domain: McpDomain::Infra,
            action: McpAction::Delete,
            risk: McpRisk::High,
            capability: Some("infra:delete"),
            supports_dry_run: true,
            composable: false,
            requires_unlocked_vault: false,
            base_schema: || {
                json!({
                    "type": "object",
                    "properties": { "id": { "type": "string" } },
                    "required": ["id"]
                })
            },
            handler: |ctx, args| {
                let id = args["id"].as_str().unwrap_or("").trim();
                if id.is_empty() {
                    return Err("Field 'id' is required.".into());
                }
                let existed = ctx.core.delete_asset(id, ctx.dry_run)?;
                Ok((
                    json!({ "dry_run": ctx.dry_run, "deleted": existed, "id": id }),
                    AuditResourceInfo {
                        resource_type: Some("infra_asset".into()),
                        resource_id: Some(id.to_string()),
                    },
                ))
            },
        },
        McpToolDef {
            name: "infra_probe_host",
            title: "Verify Server Connectivity, SSH Banner & Optional Auth",
            description: "Test live TCP latency, SSH server banner, web reachability, and optional non-interactive SSH key authentication (checkAuth=true) for one asset or all registered assets.",
            domain: McpDomain::Infra,
            action: McpAction::Read,
            risk: McpRisk::Low,
            capability: Some("infra:read"),
            supports_dry_run: false,
            composable: true,
            requires_unlocked_vault: false,
            base_schema: || {
                json!({
                    "type": "object",
                    "properties": {
                        "id": { "type": "string", "description": "Optional asset id. Omit to verify all configured assets." },
                        "checkAuth": { "type": "boolean", "description": "Set true to also run a non-interactive SSH BatchMode key login check." }
                    }
                })
            },
            handler: |ctx, args| {
                let check_auth = args
                    .get("checkAuth")
                    .and_then(Value::as_bool)
                    .unwrap_or(false);
                if let Some(id) = args
                    .get("id")
                    .and_then(Value::as_str)
                    .filter(|s| !s.trim().is_empty())
                {
                    let res = ctx.core.probe_asset(id.trim(), check_auth)?;
                    Ok((
                        json!({ "results": [res] }),
                        AuditResourceInfo {
                            resource_type: Some("infra_asset".into()),
                            resource_id: Some(id.trim().to_string()),
                        },
                    ))
                } else {
                    let all = ctx.core.probe_all_hosts(check_auth);
                    Ok((
                        json!({ "results": all, "count": all.len() }),
                        AuditResourceInfo {
                            resource_type: Some("infra_asset".into()),
                            resource_id: None,
                        },
                    ))
                }
            },
        },
        McpToolDef {
            name: "infra_open_ssh_terminal",
            title: "Launch Local SSH Terminal Session",
            description: "Open a native OS terminal window (macOS Terminal/iTerm2, Windows Terminal, or Linux terminal) directly connected to a registered VPS asset.",
            domain: McpDomain::Infra,
            action: McpAction::Upsert,
            risk: McpRisk::Low,
            capability: Some("infra:write"),
            supports_dry_run: true,
            composable: false,
            requires_unlocked_vault: false,
            base_schema: || {
                json!({
                    "type": "object",
                    "properties": { "id": { "type": "string" } },
                    "required": ["id"]
                })
            },
            handler: |ctx, args| {
                let id = args["id"].as_str().unwrap_or("").trim();
                let (asset, term) = {
                    let inv = ctx.core.inventory.lock().map_err(|e| e.to_string())?;
                    let found = inv
                        .assets
                        .iter()
                        .find(|a| a.id == id)
                        .cloned()
                        .ok_or_else(|| format!("Asset '{id}' not found."))?;
                    (found, inv.settings.preferred_terminal.clone())
                };
                let cmd_preview = build_safe_ssh_shell_command(&asset)?;
                if !ctx.dry_run {
                    open_ssh_in_terminal(&asset, &term)?;
                }
                Ok((
                    json!({
                        "dry_run": ctx.dry_run,
                        "launched": !ctx.dry_run,
                        "id": id,
                        "terminal": term,
                        "command": cmd_preview
                    }),
                    AuditResourceInfo {
                        resource_type: Some("infra_asset".into()),
                        resource_id: Some(id.to_string()),
                    },
                ))
            },
        },
        McpToolDef {
            name: "ssh_list_keys",
            title: "Inspect Local SSH Keys (~/.ssh)",
            description: "List local SSH keys on the Mac (algorithm, SHA256 fingerprint, permissions security check, ssh-agent status, public key, and linked hosts). Never exposes private keys.",
            domain: McpDomain::Ssh,
            action: McpAction::Read,
            risk: McpRisk::Low,
            capability: Some("ssh:read"),
            supports_dry_run: false,
            composable: true,
            requires_unlocked_vault: false,
            base_schema: || json!({ "type": "object", "properties": {} }),
            handler: |ctx, _args| {
                let snap = ctx.core.inspect_ssh();
                Ok((
                    json!({
                        "keys": snap.keys,
                        "count": snap.keys.len(),
                        "knownHostsCount": snap.known_hosts_count
                    }),
                    AuditResourceInfo {
                        resource_type: Some("ssh_key".into()),
                        resource_id: None,
                    },
                ))
            },
        },
        McpToolDef {
            name: "ssh_list_connections",
            title: "List Active SSH Sessions & Tunnels",
            description: "Inspect live SSH/SFTP sessions and port-forwarding tunnels (-L, -R, -D) currently active on this Mac.",
            domain: McpDomain::Ssh,
            action: McpAction::Read,
            risk: McpRisk::Low,
            capability: Some("ssh:read"),
            supports_dry_run: false,
            composable: true,
            requires_unlocked_vault: false,
            base_schema: || json!({ "type": "object", "properties": {} }),
            handler: |ctx, _args| {
                let snap = ctx.core.inspect_ssh();
                Ok((
                    json!({
                        "connections": snap.active_connections,
                        "count": snap.active_connections.len()
                    }),
                    AuditResourceInfo {
                        resource_type: Some("ssh_connection".into()),
                        resource_id: None,
                    },
                ))
            },
        },
        McpToolDef {
            name: "ssh_list_config_hosts",
            title: "List Hosts from ~/.ssh/config",
            description: "Parse ~/.ssh/config on this Mac and show configured Host aliases, HostName, User, Port, IdentityFile, and whether each is already imported.",
            domain: McpDomain::Ssh,
            action: McpAction::Read,
            risk: McpRisk::Low,
            capability: Some("ssh:read"),
            supports_dry_run: false,
            composable: true,
            requires_unlocked_vault: false,
            base_schema: || json!({ "type": "object", "properties": {} }),
            handler: |ctx, _args| {
                let snap = ctx.core.inspect_ssh();
                Ok((
                    json!({
                        "hosts": snap.config_hosts,
                        "count": snap.config_hosts.len()
                    }),
                    AuditResourceInfo {
                        resource_type: Some("ssh_config".into()),
                        resource_id: None,
                    },
                ))
            },
        },
        McpToolDef {
            name: "ssh_import_config_hosts",
            title: "Import Hosts from ~/.ssh/config",
            description: "Import unimported Host entries from ~/.ssh/config into Barão Vault infrastructure inventory. Supports dry_run=true to preview.",
            domain: McpDomain::Ssh,
            action: McpAction::Upsert,
            risk: McpRisk::Medium,
            capability: Some("ssh:write"),
            supports_dry_run: true,
            composable: false,
            requires_unlocked_vault: false,
            base_schema: || {
                json!({
                    "type": "object",
                    "properties": {
                        "aliases": {
                            "type": "array",
                            "items": { "type": "string" },
                            "description": "Optional list of specific Host aliases to import. Omit to import all new hosts."
                        }
                    }
                })
            },
            handler: |ctx, args| {
                let aliases = args.get("aliases").and_then(|v| {
                    v.as_array().map(|arr| {
                        arr.iter()
                            .filter_map(|x| x.as_str().map(String::from))
                            .collect::<Vec<_>>()
                    })
                });
                let imported = ctx.core.import_ssh_config_hosts(aliases, ctx.dry_run)?;
                Ok((
                    json!({
                        "dry_run": ctx.dry_run,
                        "importedCount": imported.len(),
                        "imported": imported
                    }),
                    AuditResourceInfo {
                        resource_type: Some("ssh_config".into()),
                        resource_id: None,
                    },
                ))
            },
        },
        McpToolDef {
            name: "ssh_terminate_connection",
            title: "Terminate Active SSH Tunnel or Session",
            description: "Terminate a stuck local ssh/sftp/autossh session by PID. Disabled by default in policy; requires confirm=true.",
            domain: McpDomain::Ssh,
            action: McpAction::Delete,
            risk: McpRisk::High,
            capability: Some("infra:delete"),
            supports_dry_run: true,
            composable: false,
            requires_unlocked_vault: false,
            base_schema: || {
                json!({
                    "type": "object",
                    "properties": { "pid": { "type": "integer" } },
                    "required": ["pid"]
                })
            },
            handler: |ctx, args| {
                let pid = args["pid"].as_u64().unwrap_or(0) as u32;
                if pid == 0 {
                    return Err("Valid 'pid' is required.".into());
                }
                if !ctx.dry_run {
                    terminate_ssh_pid(pid)?;
                }
                Ok((
                    json!({ "dry_run": ctx.dry_run, "terminatedPid": pid }),
                    AuditResourceInfo {
                        resource_type: Some("ssh_connection".into()),
                        resource_id: Some(pid.to_string()),
                    },
                ))
            },
        },
        McpToolDef {
            name: "costs_summary",
            title: "Technology Costs & Renewal Summary",
            description: "Compute consolidated monthly and annual technology run-rate in BRL (with multi-currency conversion), grouped by project, kind, and provider, plus upcoming renewal alerts.",
            domain: McpDomain::Costs,
            action: McpAction::Read,
            risk: McpRisk::Low,
            capability: Some("costs:read"),
            supports_dry_run: false,
            composable: true,
            requires_unlocked_vault: false,
            base_schema: || json!({ "type": "object", "properties": {} }),
            handler: |ctx, _args| {
                Ok((
                    json!(ctx.core.get_costs_summary()),
                    AuditResourceInfo {
                        resource_type: Some("costs_summary".into()),
                        resource_id: None,
                    },
                ))
            },
        },
        McpToolDef {
            name: "costs_update_rates",
            title: "Update Currency Exchange Rates & Alert Window",
            description: "Update USD/BRL, EUR/BRL conversion rates and renewal alert days used in cost calculations.",
            domain: McpDomain::Costs,
            action: McpAction::Upsert,
            risk: McpRisk::Low,
            capability: Some("costs:write"),
            supports_dry_run: true,
            composable: false,
            requires_unlocked_vault: false,
            base_schema: || {
                json!({
                    "type": "object",
                    "properties": {
                        "usdToBrl": { "type": "number" },
                        "eurToBrl": { "type": "number" },
                        "renewalAlertDays": { "type": "integer" }
                    }
                })
            },
            handler: |ctx, args| {
                let current = ctx
                    .core
                    .inventory
                    .lock()
                    .map(|g| g.settings.clone())
                    .unwrap_or_default();
                let next = AppSettings {
                    usd_to_brl: args["usdToBrl"].as_f64().unwrap_or(current.usd_to_brl),
                    eur_to_brl: args["eurToBrl"].as_f64().unwrap_or(current.eur_to_brl),
                    preferred_terminal: current.preferred_terminal,
                    renewal_alert_days: args["renewalAlertDays"]
                        .as_i64()
                        .unwrap_or(current.renewal_alert_days),
                };
                let saved = ctx.core.update_settings(next, ctx.dry_run)?;
                Ok((
                    json!({ "dry_run": ctx.dry_run, "settings": saved }),
                    AuditResourceInfo {
                        resource_type: Some("settings".into()),
                        resource_id: Some("exchange_rates".into()),
                    },
                ))
            },
        },
        McpToolDef {
            name: "vault_status",
            title: "Encrypted Vault Status",
            description: "Check whether the AES-256-GCM personal systems vault is initialized, unlocked, and how many items it holds.",
            domain: McpDomain::Vault,
            action: McpAction::Read,
            risk: McpRisk::Low,
            capability: Some("vault:metadata"),
            supports_dry_run: false,
            composable: true,
            requires_unlocked_vault: false,
            base_schema: || json!({ "type": "object", "properties": {} }),
            handler: |ctx, _args| {
                let st = ctx
                    .core
                    .vault
                    .lock()
                    .map_err(|e| e.to_string())?
                    .status();
                Ok((
                    json!(st),
                    AuditResourceInfo {
                        resource_type: Some("vault".into()),
                        resource_id: None,
                    },
                ))
            },
        },
        McpToolDef {
            name: "vault_list_items",
            title: "List Vault Items Metadata (Zero Plaintext Secrets)",
            description: "List metadata of saved system credentials (title, category, systemName, url, group, tags, linkedAssetId, hasSecret). Plaintext passwords/tokens are never exposed over MCP.",
            domain: McpDomain::Vault,
            action: McpAction::Read,
            risk: McpRisk::Low,
            capability: Some("vault:metadata"),
            supports_dry_run: false,
            composable: true,
            requires_unlocked_vault: true,
            base_schema: || json!({ "type": "object", "properties": {} }),
            handler: |ctx, _args| {
                let items = ctx.core.list_vault_meta()?;
                Ok((
                    json!({ "items": items, "count": items.len() }),
                    AuditResourceInfo {
                        resource_type: Some("vault_item".into()),
                        resource_id: None,
                    },
                ))
            },
        },
        McpToolDef {
            name: "vault_upsert_metadata",
            title: "Create or Partial-Patch Vault Metadata (Secrets Hermetically Sealed)",
            description: "Create or partial-patch organizational metadata for a credential in the unlocked vault (title, category, systemName, username, url, group, tags, linkedAssetId, notesLabel). Existing encrypted passwords/secrets are preserved untouched and can never be read or set via MCP.",
            domain: McpDomain::Vault,
            action: McpAction::Upsert,
            risk: McpRisk::Medium,
            capability: Some("vault:write"),
            supports_dry_run: true,
            composable: false,
            requires_unlocked_vault: true,
            base_schema: || {
                json!({
                    "type": "object",
                    "properties": {
                        "id": { "type": "string", "description": "Credential id to partial-patch, or omit/custom slug when creating metadata." },
                        "title": { "type": "string" },
                        "category": { "type": "string" },
                        "organization": { "type": "string", "description": "Top-level organization owning this account (e.g. Colibri, Phomenta, Pessoal)." },
                        "systemName": { "type": "string", "description": "Provider/company name (e.g. Hostinger) — automatically shares login across all assets of this provider in the same organization when linkedAssetId is empty." },
                        "username": { "type": "string" },
                        "url": { "type": "string" },
                        "group": { "type": "string" },
                        "tags": { "type": "array", "items": { "type": "string" } },
                        "linkedAssetId": { "type": "string" },
                        "notesLabel": { "type": "string" }
                    }
                })
            },
            handler: |ctx, args| {
                let saved = ctx.core.patch_or_create_vault_metadata(args, ctx.dry_run)?;
                let id = saved.id.clone();
                Ok((
                    json!({
                        "dry_run": ctx.dry_run,
                        "secretPolicy": "sealed_local_only",
                        "item": saved
                    }),
                    AuditResourceInfo {
                        resource_type: Some("vault_item".into()),
                        resource_id: Some(id),
                    },
                ))
            },
        },
        McpToolDef {
            name: "vault_delete_item",
            title: "Delete Vault Credential Item",
            description: "Delete a credential item from the unlocked vault by id. Disabled by default in policy; requires confirm=true.",
            domain: McpDomain::Vault,
            action: McpAction::Delete,
            risk: McpRisk::High,
            capability: Some("vault:delete"),
            supports_dry_run: true,
            composable: false,
            requires_unlocked_vault: true,
            base_schema: || {
                json!({
                    "type": "object",
                    "properties": { "id": { "type": "string" } },
                    "required": ["id"]
                })
            },
            handler: |ctx, args| {
                let id = args["id"].as_str().unwrap_or("").trim();
                if id.is_empty() {
                    return Err("Field 'id' is required.".into());
                }
                let deleted = ctx.core.delete_vault_item(id, ctx.dry_run)?;
                Ok((
                    json!({ "dry_run": ctx.dry_run, "deleted": deleted, "id": id }),
                    AuditResourceInfo {
                        resource_type: Some("vault_item".into()),
                        resource_id: Some(id.to_string()),
                    },
                ))
            },
        },
    ]
}

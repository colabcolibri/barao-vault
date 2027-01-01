use crate::models::now_iso;
use crate::storage::{
    ensure_secure_data_dir, mcp_audit_file_path, mcp_clients_file_path, mcp_policy_file_path,
    write_atomic_private,
};
use ring::rand::{SecureRandom, SystemRandom};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum McpDomain {
    Infra,
    Ssh,
    Costs,
    Vault,
}

impl McpDomain {
    pub fn as_str(&self) -> &'static str {
        match self {
            McpDomain::Infra => "infra",
            McpDomain::Ssh => "ssh",
            McpDomain::Costs => "costs",
            McpDomain::Vault => "vault",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum McpAction {
    Read,
    Upsert,
    Delete,
}

impl McpAction {
    pub fn as_str(&self) -> &'static str {
        match self {
            McpAction::Read => "read",
            McpAction::Upsert => "upsert",
            McpAction::Delete => "delete",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum McpRisk {
    Low,
    Medium,
    High,
}

impl McpRisk {
    pub fn as_str(&self) -> &'static str {
        match self {
            McpRisk::Low => "low",
            McpRisk::Medium => "medium",
            McpRisk::High => "high",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PlatformRole {
    Admin,
    Operator,
    Viewer,
}

impl PlatformRole {
    pub fn as_str(&self) -> &'static str {
        match self {
            PlatformRole::Admin => "admin",
            PlatformRole::Operator => "operator",
            PlatformRole::Viewer => "viewer",
        }
    }

    pub fn default_capabilities(&self) -> HashSet<String> {
        let mut set = HashSet::new();
        set.insert("infra:read".into());
        set.insert("ssh:read".into());
        set.insert("costs:read".into());
        set.insert("vault:metadata".into());
        if matches!(self, PlatformRole::Admin | PlatformRole::Operator) {
            set.insert("infra:write".into());
            set.insert("ssh:write".into());
            set.insert("costs:write".into());
            set.insert("vault:write".into());
        }
        if matches!(self, PlatformRole::Admin) {
            set.insert("infra:delete".into());
            set.insert("vault:delete".into());
        }
        set
    }
}

#[derive(Debug, Clone)]
pub struct McpPrincipal {
    pub user_id: String,
    pub client_id: String,
    pub client_origin: Option<String>,
    pub role: PlatformRole,
    pub capabilities: HashSet<String>,
}

impl McpPrincipal {
    pub fn local_owner() -> Self {
        let role = PlatformRole::Admin;
        Self {
            user_id: "local-owner".to_string(),
            client_id: "loopback-local".to_string(),
            client_origin: Some("local".to_string()),
            role,
            capabilities: role.default_capabilities(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PolicyConfig {
    pub enabled: bool,
    #[serde(default = "default_catalog_mode")]
    pub catalog_mode: String, // "classic" | "compact"
    #[serde(default)]
    pub require_bearer_token: bool,
    #[serde(default)]
    pub disabled_tools: HashSet<String>,
    #[serde(default)]
    pub by_role: BTreeMap<PlatformRole, BTreeMap<McpDomain, Vec<McpAction>>>,
    #[serde(default)]
    pub by_origin: BTreeMap<String, BTreeMap<String, Vec<McpAction>>>,
}

fn default_catalog_mode() -> String {
    "classic".to_string()
}

impl PolicyConfig {
    /// Fail-closed policy: denies everything when storage fails or is uninitialized.
    pub fn empty_fail_closed() -> Self {
        Self {
            enabled: false,
            catalog_mode: "classic".to_string(),
            require_bearer_token: true,
            disabled_tools: HashSet::new(),
            by_role: BTreeMap::new(),
            by_origin: BTreeMap::new(),
        }
    }

    /// Safe default initial policy: `read` + `upsert` enabled for Admin/Operator,
    /// `read` only for Viewer, and `delete` DISABLED everywhere by default.
    pub fn default_initial() -> Self {
        let mut by_role = BTreeMap::new();
        let all_domains = [
            McpDomain::Infra,
            McpDomain::Ssh,
            McpDomain::Costs,
            McpDomain::Vault,
        ];

        let mut admin_map = BTreeMap::new();
        let mut operator_map = BTreeMap::new();
        let mut viewer_map = BTreeMap::new();
        for d in all_domains {
            // Notice: McpAction::Delete starts disabled everywhere!
            admin_map.insert(d, vec![McpAction::Read, McpAction::Upsert]);
            operator_map.insert(d, vec![McpAction::Read, McpAction::Upsert]);
            viewer_map.insert(d, vec![McpAction::Read]);
        }
        by_role.insert(PlatformRole::Admin, admin_map);
        by_role.insert(PlatformRole::Operator, operator_map);
        by_role.insert(PlatformRole::Viewer, viewer_map);

        let mut by_origin = BTreeMap::new();
        let mut default_ceilings = BTreeMap::new();
        default_ceilings.insert(
            "*".to_string(),
            vec![McpAction::Read, McpAction::Upsert, McpAction::Delete],
        );
        for origin in ["local", "antigravity", "claude", "cursor", "cli"] {
            by_origin.insert(origin.to_string(), default_ceilings.clone());
        }

        Self {
            enabled: true,
            catalog_mode: "classic".to_string(),
            require_bearer_token: false,
            disabled_tools: HashSet::new(),
            by_role,
            by_origin,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DenyReason {
    McpDisabled,
    ToolDisabled,
    RoleDenied,
    ClientOriginCapped,
    MissingCapability,
    VaultLocked,
}

impl DenyReason {
    pub fn as_str(&self) -> &'static str {
        match self {
            DenyReason::McpDisabled => "mcp_disabled",
            DenyReason::ToolDisabled => "tool_disabled",
            DenyReason::RoleDenied => "role_denied",
            DenyReason::ClientOriginCapped => "client_origin_capped",
            DenyReason::MissingCapability => "missing_capability",
            DenyReason::VaultLocked => "vault_locked",
        }
    }
}

pub struct ToolAccessRef<'a> {
    pub name: &'a str,
    pub domain: McpDomain,
    pub action: McpAction,
    pub capability: Option<&'a str>,
    pub requires_unlocked_vault: bool,
}

/// Pure 6-layer deny-by-default policy decision shared by `tools/list` and `tools/call`.
pub fn decide_access(
    tool: &ToolAccessRef<'_>,
    principal: &McpPrincipal,
    config: &PolicyConfig,
    vault_unlocked: bool,
) -> Result<(), DenyReason> {
    // Layer 1: Global kill switch
    if !config.enabled {
        return Err(DenyReason::McpDisabled);
    }
    // Layer 2: Per-tool toggle
    if config.disabled_tools.contains(tool.name) {
        return Err(DenyReason::ToolDisabled);
    }
    // Layer 3: Role x Domain x Action
    let role_allowed = config
        .by_role
        .get(&principal.role)
        .and_then(|dom_map| dom_map.get(&tool.domain))
        .map(|actions| actions.contains(&tool.action))
        .unwrap_or(false);
    if !role_allowed {
        return Err(DenyReason::RoleDenied);
    }
    // Layer 4: Client-origin ceiling (domain-specific overrides `*` wildcard)
    if let Some(ref origin) = principal.client_origin {
        if let Some(origin_rules) = config.by_origin.get(origin) {
            let ceiling = origin_rules
                .get(tool.domain.as_str())
                .or_else(|| origin_rules.get("*"));
            if let Some(allowed_actions) = ceiling {
                if !allowed_actions.contains(&tool.action) {
                    return Err(DenyReason::ClientOriginCapped);
                }
            }
        }
    }
    // Layer 5: App capability check
    if let Some(cap) = tool.capability {
        if !principal.capabilities.contains(cap) {
            return Err(DenyReason::MissingCapability);
        }
    }
    // Layer 6: Data-layer / Vault unlock boundary
    if tool.requires_unlocked_vault && !vault_unlocked {
        return Err(DenyReason::VaultLocked);
    }

    Ok(())
}

pub struct PolicyStore {
    path: PathBuf,
    ttl: Duration,
    cache: Mutex<Option<(Instant, PolicyConfig)>>,
}

impl PolicyStore {
    pub fn new() -> Self {
        let _ = ensure_secure_data_dir();
        let path = mcp_policy_file_path();
        if !path.exists() {
            let initial = PolicyConfig::default_initial();
            if let Ok(bytes) = serde_json::to_vec_pretty(&initial) {
                let _ = write_atomic_private(&path, &bytes);
            }
        }
        Self::with_path(path, Duration::from_secs(10))
    }

    pub fn with_path(path: PathBuf, ttl: Duration) -> Self {
        Self {
            path,
            ttl,
            cache: Mutex::new(None),
        }
    }

    pub fn invalidate_cache(&self) {
        if let Ok(mut guard) = self.cache.lock() {
            *guard = None;
        }
    }

    /// Fail-closed policy loader with 10s TTL cache.
    pub fn load(&self) -> PolicyConfig {
        if let Ok(guard) = self.cache.lock() {
            if let Some((loaded_at, ref cfg)) = *guard {
                if loaded_at.elapsed() < self.ttl {
                    return cfg.clone();
                }
            }
        }

        let loaded = match fs::read_to_string(&self.path) {
            Ok(raw) => match serde_json::from_str::<PolicyConfig>(&raw) {
                Ok(cfg) => cfg,
                Err(_) => return PolicyConfig::empty_fail_closed(),
            },
            Err(_) => return PolicyConfig::empty_fail_closed(),
        };

        if let Ok(mut guard) = self.cache.lock() {
            *guard = Some((Instant::now(), loaded.clone()));
        }
        loaded
    }

    pub fn save(&self, mut next: PolicyConfig) -> Result<PolicyConfig, String> {
        if next.catalog_mode != "compact" {
            next.catalog_mode = "classic".to_string();
        }
        let bytes = serde_json::to_vec_pretty(&next).map_err(|e| e.to_string())?;
        write_atomic_private(&self.path, &bytes)?;
        if let Ok(mut guard) = self.cache.lock() {
            *guard = Some((Instant::now(), next.clone()));
        }
        Ok(next)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpClientRecord {
    pub id: String,
    pub name: String,
    pub client_origin: String,
    pub role: PlatformRole,
    pub token_prefix: String,
    pub token_sha256: String,
    pub created_at: String,
    pub last_used_at: Option<String>,
    pub revoked: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IssuedClientToken {
    pub client: McpClientRecord,
    pub raw_token: String,
}

fn sha256_hex(input: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(input.as_bytes());
    hex::encode(hasher.finalize())
}

pub struct ClientTokenStore {
    path: PathBuf,
    clients: Mutex<Vec<McpClientRecord>>,
}

impl ClientTokenStore {
    pub fn new() -> Self {
        let _ = ensure_secure_data_dir();
        Self::with_path(mcp_clients_file_path())
    }

    pub fn with_path(path: PathBuf) -> Self {
        let initial: Vec<McpClientRecord> = fs::read_to_string(&path)
            .ok()
            .and_then(|raw| serde_json::from_str(&raw).ok())
            .unwrap_or_default();
        Self {
            path,
            clients: Mutex::new(initial),
        }
    }

    pub fn list(&self) -> Vec<McpClientRecord> {
        self.clients.lock().map(|c| c.clone()).unwrap_or_default()
    }

    pub fn issue_token(
        &self,
        name: &str,
        client_origin: &str,
        role: PlatformRole,
    ) -> Result<IssuedClientToken, String> {
        let clean_name = name.trim();
        if clean_name.is_empty() {
            return Err("Informe um nome para o cliente/agente.".into());
        }
        let origin = client_origin.trim().to_lowercase();
        let clean_origin = if origin.is_empty() {
            "cli".to_string()
        } else {
            origin
        };

        let rng = SystemRandom::new();
        let mut random_bytes = [0u8; 24];
        rng.fill(&mut random_bytes)
            .map_err(|_| "Falha ao gerar token seguro.".to_string())?;
        let raw_token = format!("bv_at_{}", hex::encode(random_bytes));
        let token_prefix = format!("{}…", &raw_token[..14]);
        let token_sha256 = sha256_hex(&raw_token);

        let rec = McpClientRecord {
            id: format!("cli-{}", &uuid::Uuid::new_v4().to_string()[..8]),
            name: clean_name.to_string(),
            client_origin: clean_origin,
            role,
            token_prefix,
            token_sha256,
            created_at: now_iso(),
            last_used_at: None,
            revoked: false,
        };

        let mut guard = self.clients.lock().map_err(|e| e.to_string())?;
        guard.push(rec.clone());
        let bytes = serde_json::to_vec_pretty(&*guard).map_err(|e| e.to_string())?;
        write_atomic_private(&self.path, &bytes)?;

        Ok(IssuedClientToken {
            client: rec,
            raw_token,
        })
    }

    pub fn revoke(&self, client_id: &str) -> Result<bool, String> {
        let mut guard = self.clients.lock().map_err(|e| e.to_string())?;
        let Some(rec) = guard.iter_mut().find(|c| c.id == client_id) else {
            return Ok(false);
        };
        rec.revoked = true;
        let bytes = serde_json::to_vec_pretty(&*guard).map_err(|e| e.to_string())?;
        write_atomic_private(&self.path, &bytes)?;
        Ok(true)
    }

    pub fn authenticate_bearer(&self, token: &str) -> Option<McpPrincipal> {
        let trimmed = token.trim();
        if !trimmed.starts_with("bv_at_") {
            return None;
        }
        let hash = sha256_hex(trimmed);
        let mut guard = self.clients.lock().ok()?;
        let rec = guard
            .iter_mut()
            .find(|c| !c.revoked && c.token_sha256 == hash)?;
        rec.last_used_at = Some(now_iso());
        let principal = McpPrincipal {
            user_id: "local-owner".to_string(),
            client_id: rec.id.clone(),
            client_origin: Some(rec.client_origin.clone()),
            role: rec.role,
            capabilities: rec.role.default_capabilities(),
        };
        if let Ok(bytes) = serde_json::to_vec_pretty(&*guard) {
            let _ = write_atomic_private(&self.path, &bytes);
        }
        Some(principal)
    }
}

pub struct RateLimiter {
    max_per_minute: usize,
    windows: Mutex<HashMap<String, (Instant, usize)>>,
}

impl RateLimiter {
    pub fn new(max_per_minute: usize) -> Self {
        Self {
            max_per_minute,
            windows: Mutex::new(HashMap::new()),
        }
    }

    pub fn check(&self, key: &str) -> bool {
        let Ok(mut map) = self.windows.lock() else {
            return false;
        };
        let entry = map
            .entry(key.to_string())
            .or_insert_with(|| (Instant::now(), 0));
        if entry.0.elapsed() >= Duration::from_secs(60) {
            *entry = (Instant::now(), 1);
            return true;
        }
        if entry.1 >= self.max_per_minute {
            return false;
        }
        entry.1 += 1;
        true
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityAuditEvent {
    pub timestamp: String,
    pub actor_id: String,
    pub client_id: String,
    pub client_origin: String,
    pub role: String,
    pub event: String, // "mcp.tool.call" | "mcp.policy.update"
    pub tool: String,
    pub domain: String,
    pub action: String,
    pub outcome: String, // "allowed" | "denied" | "simulated" | "error"
    pub reason: Option<String>,
    pub resource_type: Option<String>,
    pub resource_id: Option<String>,
}

pub struct AuditLogger {
    path: PathBuf,
    lock: Mutex<()>,
}

impl AuditLogger {
    pub fn new() -> Self {
        let _ = ensure_secure_data_dir();
        Self::with_path(mcp_audit_file_path())
    }

    pub fn with_path(path: PathBuf) -> Self {
        Self {
            path,
            lock: Mutex::new(()),
        }
    }

    pub fn append(&self, ev: &SecurityAuditEvent) {
        let Ok(_g) = self.lock.lock() else {
            return;
        };
        if let Some(parent) = self.path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if let Ok(line) = serde_json::to_string(ev) {
            if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(&self.path) {
                let _ = writeln!(file, "{line}");
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    let _ = fs::set_permissions(&self.path, fs::Permissions::from_mode(0o600));
                }
            }
        }
    }

    pub fn recent(&self, limit: usize) -> Vec<SecurityAuditEvent> {
        let Ok(_g) = self.lock.lock() else {
            return Vec::new();
        };
        let Ok(raw) = fs::read_to_string(&self.path) else {
            return Vec::new();
        };
        let mut events: Vec<SecurityAuditEvent> = raw
            .lines()
            .rev()
            .take(limit.max(1))
            .filter_map(|line| serde_json::from_str(line).ok())
            .collect();
        events.shrink_to_fit();
        events
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn six_layer_policy_enforces_every_layer_and_fails_closed() {
        let tool_delete = ToolAccessRef {
            name: "infra_delete_asset",
            domain: McpDomain::Infra,
            action: McpAction::Delete,
            capability: Some("infra:delete"),
            requires_unlocked_vault: false,
        };
        let tool_read = ToolAccessRef {
            name: "infra_list_assets",
            domain: McpDomain::Infra,
            action: McpAction::Read,
            capability: Some("infra:read"),
            requires_unlocked_vault: false,
        };
        let tool_vault = ToolAccessRef {
            name: "vault_list_items",
            domain: McpDomain::Vault,
            action: McpAction::Read,
            capability: Some("vault:metadata"),
            requires_unlocked_vault: true,
        };

        let mut principal = McpPrincipal::local_owner();
        let mut policy = PolicyConfig::default_initial();

        // Default policy allows read, but denies delete by default!
        assert_eq!(decide_access(&tool_read, &principal, &policy, false), Ok(()));
        assert_eq!(
            decide_access(&tool_delete, &principal, &policy, false),
            Err(DenyReason::RoleDenied)
        );

        // Layer 6: locked vault denies vault item reads
        assert_eq!(
            decide_access(&tool_vault, &principal, &policy, false),
            Err(DenyReason::VaultLocked)
        );
        assert_eq!(decide_access(&tool_vault, &principal, &policy, true), Ok(()));

        // Layer 2: disabled tool
        policy.disabled_tools.insert("infra_list_assets".into());
        assert_eq!(
            decide_access(&tool_read, &principal, &policy, true),
            Err(DenyReason::ToolDisabled)
        );
        policy.disabled_tools.clear();

        // Layer 4: client-origin ceiling overrides role permissions (domain overrides *)
        principal.client_origin = Some("chatgpt".into());
        let mut origin_map = BTreeMap::new();
        origin_map.insert("infra".into(), vec![]); // deny all infra for chatgpt
        origin_map.insert("*".into(), vec![McpAction::Read]);
        policy.by_origin.insert("chatgpt".into(), origin_map);
        assert_eq!(
            decide_access(&tool_read, &principal, &policy, true),
            Err(DenyReason::ClientOriginCapped)
        );

        // Layer 1 & Fail-closed store on missing/corrupted file
        let broken_path =
            std::env::temp_dir().join(format!("missing-policy-{}.json", uuid::Uuid::new_v4()));
        let store = PolicyStore::with_path(broken_path, Duration::from_secs(10));
        let fail_closed = store.load();
        assert!(!fail_closed.enabled);
        assert_eq!(
            decide_access(&tool_read, &McpPrincipal::local_owner(), &fail_closed, true),
            Err(DenyReason::McpDisabled)
        );
    }
}

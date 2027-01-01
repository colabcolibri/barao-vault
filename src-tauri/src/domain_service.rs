use crate::crypto_vault::VaultManager;
use crate::models::{
    compute_costs_summary, normalize_tags, now_iso, slugify_id, ActiveSshConnection, AppSettings,
    CostsSummary, HostPingResult, InfraAsset, InventoryData, LocalSshKey, SshConfigHost,
    VaultItemMeta, VaultRecord, VaultStatus, ASSET_KINDS, BILLING_CYCLES, CURRENCIES, ENVIRONMENTS,
    VAULT_CATEGORIES,
};
use crate::ssh_ops::{
    count_known_hosts, read_local_ssh_config, scan_active_ssh_connections, scan_local_ssh_keys,
    verify_asset_connection,
};
use crate::storage::{inventory_file_path, load_inventory, save_inventory_to};
use serde::Serialize;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SshEnvironmentSnapshot {
    pub keys: Vec<LocalSshKey>,
    pub config_hosts: Vec<SshConfigHost>,
    pub active_connections: Vec<ActiveSshConnection>,
    pub known_hosts_count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DashboardSnapshot {
    pub assets: Vec<InfraAsset>,
    pub settings: AppSettings,
    pub costs: CostsSummary,
    pub vault: VaultStatus,
    pub pings: HashMap<String, HostPingResult>,
    pub ssh: SshEnvironmentSnapshot,
}

pub struct DomainCore {
    pub inventory_path: PathBuf,
    pub inventory: Mutex<InventoryData>,
    pub vault: Mutex<VaultManager>,
    pub pings: Mutex<HashMap<String, HostPingResult>>,
}

impl DomainCore {
    pub fn new() -> Arc<Self> {
        Arc::new(Self {
            inventory_path: inventory_file_path(),
            inventory: Mutex::new(load_inventory()),
            vault: Mutex::new(VaultManager::new()),
            pings: Mutex::new(HashMap::new()),
        })
    }

    pub fn with_parts(
        inventory_path: PathBuf,
        inventory: InventoryData,
        vault: VaultManager,
    ) -> Arc<Self> {
        Arc::new(Self {
            inventory_path,
            inventory: Mutex::new(inventory),
            vault: Mutex::new(vault),
            pings: Mutex::new(HashMap::new()),
        })
    }

    pub fn snapshot(&self) -> DashboardSnapshot {
        let inv = self
            .inventory
            .lock()
            .map(|g| g.clone())
            .unwrap_or_default();
        let costs = compute_costs_summary(&inv.assets, &inv.settings);
        let vault_status = self
            .vault
            .lock()
            .map(|v| v.status())
            .unwrap_or(VaultStatus {
                initialized: false,
                unlocked: false,
                keychain_available: false,
                keychain_saved: false,
                os_store_label: String::new(),
                items_count: 0,
                unlocked_at: None,
            });
        let pings = self.pings.lock().map(|p| p.clone()).unwrap_or_default();
        let ssh = self.inspect_ssh_with_assets(&inv.assets);

        DashboardSnapshot {
            assets: inv.assets,
            settings: inv.settings,
            costs,
            vault: vault_status,
            pings,
            ssh,
        }
    }

    pub fn inspect_ssh(&self) -> SshEnvironmentSnapshot {
        let assets = self
            .inventory
            .lock()
            .map(|g| g.assets.clone())
            .unwrap_or_default();
        self.inspect_ssh_with_assets(&assets)
    }

    fn inspect_ssh_with_assets(&self, assets: &[InfraAsset]) -> SshEnvironmentSnapshot {
        let config_hosts = read_local_ssh_config(assets);
        let keys = scan_local_ssh_keys(assets, &config_hosts);
        let active_connections = scan_active_ssh_connections(assets);
        let known_hosts_count = count_known_hosts();
        SshEnvironmentSnapshot {
            keys,
            config_hosts,
            active_connections,
            known_hosts_count,
        }
    }

    pub fn list_assets(
        &self,
        kind: Option<&str>,
        group: Option<&str>,
        search: Option<&str>,
    ) -> Vec<InfraAsset> {
        let inv = self
            .inventory
            .lock()
            .map(|g| g.clone())
            .unwrap_or_default();
        let q = search.unwrap_or("").trim().to_lowercase();
        inv.assets
            .into_iter()
            .filter(|a| {
                if let Some(k) = kind.filter(|s| !s.trim().is_empty()) {
                    if !a.kind.eq_ignore_ascii_case(k.trim()) {
                        return false;
                    }
                }
                if let Some(gr) = group.filter(|s| !s.trim().is_empty()) {
                    if !a.group.eq_ignore_ascii_case(gr.trim()) {
                        return false;
                    }
                }
                if !q.is_empty() {
                    let hay = format!(
                        "{} {} {} {} {} {} {}",
                        a.name,
                        a.provider,
                        a.host,
                        a.group,
                        a.region,
                        a.notes,
                        a.tags.join(" ")
                    )
                    .to_lowercase();
                    if !hay.contains(&q) {
                        return false;
                    }
                }
                true
            })
            .collect()
    }

    pub fn count_assets_exact(&self) -> serde_json::Value {
        let inv = self
            .inventory
            .lock()
            .map(|g| g.clone())
            .unwrap_or_default();
        let mut by_kind: std::collections::BTreeMap<String, usize> =
            std::collections::BTreeMap::new();
        let mut by_env: std::collections::BTreeMap<String, usize> =
            std::collections::BTreeMap::new();
        for a in &inv.assets {
            *by_kind.entry(a.kind.clone()).or_insert(0) += 1;
            *by_env.entry(a.environment.clone()).or_insert(0) += 1;
        }
        serde_json::json!({
            "total": inv.assets.len(),
            "byKind": by_kind,
            "byEnvironment": by_env
        })
    }

    pub fn upsert_asset(&self, mut asset: InfraAsset, dry_run: bool) -> Result<InfraAsset, String> {
        asset.name = asset.name.trim().to_string();
        if asset.name.is_empty() {
            return Err("O campo 'name' é obrigatório.".into());
        }
        asset.kind = asset.kind.trim().to_lowercase();
        if asset.kind.is_empty() {
            asset.kind = "vps".to_string();
        }
        if !ASSET_KINDS.contains(&asset.kind.as_str()) {
            return Err(format!(
                "Tipo inválido '{}'. Valores aceitos: {}",
                asset.kind,
                ASSET_KINDS.join(", ")
            ));
        }
        asset.environment = asset.environment.trim().to_lowercase();
        if asset.environment.is_empty() {
            asset.environment = "prod".to_string();
        }
        if !ENVIRONMENTS.contains(&asset.environment.as_str()) {
            return Err(format!(
                "Ambiente inválido '{}'. Valores aceitos: {}",
                asset.environment,
                ENVIRONMENTS.join(", ")
            ));
        }
        asset.cost_currency = asset.cost_currency.trim().to_uppercase();
        if asset.cost_currency.is_empty() {
            asset.cost_currency = "BRL".to_string();
        }
        if !CURRENCIES.contains(&asset.cost_currency.as_str()) {
            return Err(format!(
                "Moeda inválida '{}'. Valores aceitos: {}",
                asset.cost_currency,
                CURRENCIES.join(", ")
            ));
        }
        asset.billing_cycle = asset.billing_cycle.trim().to_lowercase();
        if asset.billing_cycle.is_empty() {
            asset.billing_cycle = "monthly".to_string();
        }
        if !BILLING_CYCLES.contains(&asset.billing_cycle.as_str()) {
            return Err(format!(
                "Ciclo inválido '{}'. Valores aceitos: {}",
                asset.billing_cycle,
                BILLING_CYCLES.join(", ")
            ));
        }
        if asset.cost_amount < 0.0 || !asset.cost_amount.is_finite() {
            return Err("O valor de custo não pode ser negativo.".into());
        }

        if asset.id.trim().is_empty() {
            asset.id = slugify_id(&asset.name, &asset.kind);
        } else {
            asset.id = asset.id.trim().to_string();
        }
        if asset.ssh_port == 0 {
            asset.ssh_port = 22;
        }
        asset.organization = asset.organization.trim().to_string();
        if asset.organization.is_empty() {
            asset.organization = "Colibri".to_string();
        }
        asset.provider = asset.provider.trim().to_string();
        asset.group = crate::models::clean_redundant_group(
            &asset.group,
            &asset.organization,
            &asset.provider,
        );
        asset.host = asset.host.trim().to_string();
        asset.ssh_user = asset.ssh_user.trim().to_string();
        asset.ssh_key_path = asset.ssh_key_path.trim().to_string();
        asset.panel_url = asset.panel_url.trim().to_string();
        asset.tags = normalize_tags(asset.tags);
        asset.updated_at = now_iso();

        let mut inv = self.inventory.lock().map_err(|e| e.to_string())?;
        let existing_pos = inv.assets.iter().position(|a| a.id == asset.id);
        if let Some(pos) = existing_pos {
            asset.created_at = inv.assets[pos].created_at.clone();
        } else {
            asset.created_at = now_iso();
        }

        if dry_run {
            return Ok(asset);
        }

        if let Some(pos) = existing_pos {
            inv.assets[pos] = asset.clone();
        } else {
            inv.assets.push(asset.clone());
        }
        if !inv
            .settings
            .organizations
            .iter()
            .any(|o| o.eq_ignore_ascii_case(&asset.organization))
        {
            inv.settings.organizations.push(asset.organization.clone());
        }
        save_inventory_to(&self.inventory_path, &inv)?;
        Ok(asset)
    }

    pub fn delete_asset(&self, id: &str, dry_run: bool) -> Result<bool, String> {
        let mut inv = self.inventory.lock().map_err(|e| e.to_string())?;
        let exists = inv.assets.iter().any(|a| a.id == id);
        if !exists || dry_run {
            return Ok(exists);
        }
        inv.assets.retain(|a| a.id != id);
        save_inventory_to(&self.inventory_path, &inv)?;
        Ok(true)
    }

    pub fn update_settings(&self, mut next: AppSettings, dry_run: bool) -> Result<AppSettings, String> {
        if next.usd_to_brl <= 0.0 || next.eur_to_brl <= 0.0 {
            return Err("As taxas de câmbio devem ser maiores que zero.".into());
        }
        if next.preferred_terminal.trim().is_empty() {
            next.preferred_terminal = "Terminal".to_string();
        }
        next.renewal_alert_days = next.renewal_alert_days.clamp(1, 365);
        let mut inv = self.inventory.lock().map_err(|e| e.to_string())?;
        if next.organizations.is_empty() {
            next.organizations = if inv.settings.organizations.is_empty() {
                crate::models::default_organizations()
            } else {
                inv.settings.organizations.clone()
            };
        } else {
            next.organizations = crate::models::dedup_names(next.organizations);
        }
        if next.providers.is_empty() && !inv.settings.providers.is_empty() {
            next.providers = inv.settings.providers.clone();
        } else {
            next.providers = crate::models::dedup_names(next.providers);
        }
        if dry_run {
            return Ok(next);
        }
        inv.settings = next.clone();
        save_inventory_to(&self.inventory_path, &inv)?;
        Ok(next)
    }

    pub fn manage_organization(
        &self,
        action: &str,
        name: &str,
        new_name: Option<&str>,
        fallback_org: Option<&str>,
    ) -> Result<DashboardSnapshot, String> {
        let target = name.trim();
        if target.is_empty() {
            return Err("Informe o nome da organização.".into());
        }
        {
            let mut inv = self.inventory.lock().map_err(|e| e.to_string())?;
            if inv.settings.organizations.is_empty() {
                inv.settings.organizations = crate::models::default_organizations();
            }
            match action {
                "add" => {
                    if !inv
                        .settings
                        .organizations
                        .iter()
                        .any(|o| o.eq_ignore_ascii_case(target))
                    {
                        inv.settings.organizations.push(target.to_string());
                    }
                }
                "rename" => {
                    let replacement = new_name.unwrap_or("").trim();
                    if replacement.is_empty() {
                        return Err("Informe o novo nome da organização.".into());
                    }
                    let mut found = false;
                    for org in &mut inv.settings.organizations {
                        if org.eq_ignore_ascii_case(target) {
                            *org = replacement.to_string();
                            found = true;
                        }
                    }
                    if !found {
                        inv.settings.organizations.push(replacement.to_string());
                    }
                    inv.settings.organizations =
                        crate::models::dedup_names(std::mem::take(&mut inv.settings.organizations));
                    for asset in &mut inv.assets {
                        if asset.organization.trim().eq_ignore_ascii_case(target) {
                            asset.organization = replacement.to_string();
                            asset.group = crate::models::clean_redundant_group(
                                &asset.group,
                                &asset.organization,
                                &asset.provider,
                            );
                            asset.updated_at = now_iso();
                        }
                    }
                    if let Ok(mut vm) = self.vault.lock() {
                        let _ = vm.rename_organization(target, replacement);
                    }
                }
                "delete" => {
                    if inv.settings.organizations.len() <= 1 {
                        return Err("Mantenha pelo menos uma organização cadastrada.".into());
                    }
                    inv.settings
                        .organizations
                        .retain(|o| !o.eq_ignore_ascii_case(target));
                    if inv.settings.organizations.is_empty() {
                        inv.settings.organizations.push("Colibri".to_string());
                    }
                    let fallback = fallback_org
                        .map(|s| s.trim())
                        .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case(target))
                        .map(|s| s.to_string())
                        .unwrap_or_else(|| inv.settings.organizations[0].clone());
                    for asset in &mut inv.assets {
                        if asset.organization.trim().eq_ignore_ascii_case(target) {
                            asset.organization = fallback.clone();
                            asset.group = crate::models::clean_redundant_group(
                                &asset.group,
                                &asset.organization,
                                &asset.provider,
                            );
                            asset.updated_at = now_iso();
                        }
                    }
                    if let Ok(mut vm) = self.vault.lock() {
                        let _ = vm.rename_organization(target, &fallback);
                    }
                }
                _ => return Err(format!("Ação inválida '{action}'.")),
            }
            save_inventory_to(&self.inventory_path, &inv)?;
        }
        Ok(self.snapshot())
    }

    pub fn manage_provider(
        &self,
        action: &str,
        name: &str,
        new_name: Option<&str>,
    ) -> Result<DashboardSnapshot, String> {
        let target = name.trim();
        if target.is_empty() {
            return Err("Informe o nome da empresa/fornecedor.".into());
        }
        {
            let mut inv = self.inventory.lock().map_err(|e| e.to_string())?;
            match action {
                "add" => {
                    if !inv
                        .settings
                        .providers
                        .iter()
                        .any(|p| p.eq_ignore_ascii_case(target))
                    {
                        inv.settings.providers.push(target.to_string());
                    }
                }
                "rename" => {
                    let replacement = new_name.unwrap_or("").trim();
                    if replacement.is_empty() {
                        return Err("Informe o novo nome da empresa.".into());
                    }
                    let mut found = false;
                    for p in &mut inv.settings.providers {
                        if p.eq_ignore_ascii_case(target) {
                            *p = replacement.to_string();
                            found = true;
                        }
                    }
                    if !found {
                        inv.settings.providers.push(replacement.to_string());
                    }
                    inv.settings.providers =
                        crate::models::dedup_names(std::mem::take(&mut inv.settings.providers));
                    for asset in &mut inv.assets {
                        if asset.provider.trim().eq_ignore_ascii_case(target) {
                            asset.provider = replacement.to_string();
                            asset.group = crate::models::clean_redundant_group(
                                &asset.group,
                                &asset.organization,
                                &asset.provider,
                            );
                            asset.updated_at = now_iso();
                        }
                    }
                    if let Ok(mut vm) = self.vault.lock() {
                        let _ = vm.rename_provider(target, replacement);
                    }
                }
                "delete" => {
                    inv.settings
                        .providers
                        .retain(|p| !p.eq_ignore_ascii_case(target));
                    for asset in &mut inv.assets {
                        if asset.provider.trim().eq_ignore_ascii_case(target) {
                            asset.provider.clear();
                            asset.updated_at = now_iso();
                        }
                    }
                }
                _ => return Err(format!("Ação inválida '{action}'.")),
            }
            save_inventory_to(&self.inventory_path, &inv)?;
        }
        Ok(self.snapshot())
    }

    pub fn import_ssh_config_hosts(
        &self,
        aliases: Option<Vec<String>>,
        dry_run: bool,
    ) -> Result<Vec<InfraAsset>, String> {
        let existing_assets = self
            .inventory
            .lock()
            .map_err(|e| e.to_string())?
            .assets
            .clone();
        let discovered = read_local_ssh_config(&existing_assets);
        let filter_set: Option< Vec<String> > =
            aliases.map(|v| v.into_iter().map(|s| s.to_lowercase()).collect());

        let mut created = Vec::new();
        for host_cfg in discovered {
            if host_cfg.already_imported {
                continue;
            }
            if let Some(ref allowed) = filter_set {
                if !allowed.contains(&host_cfg.alias.to_lowercase()) {
                    continue;
                }
            }
            let draft = InfraAsset {
                id: slugify_id(&host_cfg.alias, "vps"),
                name: host_cfg.alias.clone(),
                kind: "vps".to_string(),
                organization: "Colibri".to_string(),
                provider: "SSH Config".to_string(),
                environment: "prod".to_string(),
                group: String::new(),
                tags: vec!["ssh-config".to_string()],
                host: host_cfg.host_name,
                ssh_port: host_cfg.port,
                ssh_user: host_cfg.user,
                ssh_key_path: host_cfg.identity_file,
                panel_url: String::new(),
                region: String::new(),
                specs: String::new(),
                cost_amount: 0.0,
                cost_currency: "BRL".to_string(),
                billing_cycle: "monthly".to_string(),
                next_renewal: String::new(),
                notes: "Importado de ~/.ssh/config".to_string(),
                created_at: now_iso(),
                updated_at: now_iso(),
            };
            let saved = self.upsert_asset(draft, dry_run)?;
            created.push(saved);
        }
        Ok(created)
    }

    pub fn get_costs_summary(&self) -> CostsSummary {
        let inv = self
            .inventory
            .lock()
            .map(|g| g.clone())
            .unwrap_or_default();
        compute_costs_summary(&inv.assets, &inv.settings)
    }

    pub fn probe_asset(&self, asset_id: &str, check_ssh_auth: bool) -> Result<HostPingResult, String> {
        let asset = {
            let inv = self.inventory.lock().map_err(|e| e.to_string())?;
            inv.assets
                .iter()
                .find(|a| a.id == asset_id)
                .cloned()
                .ok_or_else(|| format!("Ativo '{asset_id}' não encontrado."))?
        };
        let res = verify_asset_connection(&asset, check_ssh_auth, 1800);
        if let Ok(mut map) = self.pings.lock() {
            map.insert(asset.id.clone(), res.clone());
        }
        Ok(res)
    }

    pub fn probe_all_hosts(&self, check_ssh_auth: bool) -> Vec<HostPingResult> {
        let targets: Vec<InfraAsset> = {
            let inv = self
                .inventory
                .lock()
                .map(|g| g.clone())
                .unwrap_or_default();
            inv.assets
                .into_iter()
                .filter(|a| !a.host.trim().is_empty() || !a.panel_url.trim().is_empty())
                .collect()
        };

        let handles: Vec<_> = targets
            .into_iter()
            .map(|asset| {
                std::thread::spawn(move || verify_asset_connection(&asset, check_ssh_auth, 1600))
            })
            .collect();

        let mut results = Vec::new();
        for h in handles {
            if let Ok(r) = h.join() {
                results.push(r);
            }
        }
        if let Ok(mut map) = self.pings.lock() {
            for r in &results {
                map.insert(r.asset_id.clone(), r.clone());
            }
        }
        results
    }

    /// Partial-patch or create an InfraAsset from JSON (ideal for easy MCP edits without resending every field).
    pub fn patch_or_create_asset(
        &self,
        args: &serde_json::Value,
        dry_run: bool,
    ) -> Result<InfraAsset, String> {
        let id_arg = args.get("id").and_then(|v| v.as_str()).unwrap_or("").trim();
        let existing = if !id_arg.is_empty() {
            self.inventory
                .lock()
                .ok()
                .and_then(|inv| inv.assets.iter().find(|a| a.id == id_arg).cloned())
        } else {
            None
        };

        let str_or = |key: &str, fallback: &str| -> String {
            args.get(key)
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
                .unwrap_or_else(|| fallback.to_string())
        };

        let tags = if let Some(t_val) = args.get("tags") {
            if let Some(arr) = t_val.as_array() {
                arr.iter()
                    .filter_map(|x| x.as_str().map(String::from))
                    .collect()
            } else if let Some(s) = t_val.as_str() {
                s.split(',').map(|p| p.trim().to_string()).collect()
            } else {
                Vec::new()
            }
        } else {
            existing.as_ref().map(|e| e.tags.clone()).unwrap_or_default()
        };

        let draft = if let Some(prev) = existing {
            InfraAsset {
                id: prev.id,
                name: str_or("name", &prev.name),
                kind: str_or("kind", &prev.kind),
                organization: str_or("organization", &prev.organization),
                provider: str_or("provider", &prev.provider),
                environment: str_or("environment", &prev.environment),
                group: str_or("group", &prev.group),
                tags,
                host: str_or("host", &prev.host),
                ssh_port: args
                    .get("sshPort")
                    .and_then(|v| v.as_u64())
                    .map(|p| p as u16)
                    .unwrap_or(prev.ssh_port),
                ssh_user: str_or("sshUser", &prev.ssh_user),
                ssh_key_path: str_or("sshKeyPath", &prev.ssh_key_path),
                panel_url: str_or("panelUrl", &prev.panel_url),
                region: str_or("region", &prev.region),
                specs: str_or("specs", &prev.specs),
                cost_amount: args
                    .get("costAmount")
                    .and_then(|v| v.as_f64())
                    .unwrap_or(prev.cost_amount),
                cost_currency: str_or("costCurrency", &prev.cost_currency),
                billing_cycle: str_or("billingCycle", &prev.billing_cycle),
                next_renewal: str_or("nextRenewal", &prev.next_renewal),
                notes: str_or("notes", &prev.notes),
                created_at: prev.created_at,
                updated_at: now_iso(),
            }
        } else {
            InfraAsset {
                id: id_arg.to_string(),
                name: str_or("name", ""),
                kind: str_or("kind", "vps"),
                organization: str_or("organization", "Colibri"),
                provider: str_or("provider", ""),
                environment: str_or("environment", "prod"),
                group: str_or("group", ""),
                tags,
                host: str_or("host", ""),
                ssh_port: args
                    .get("sshPort")
                    .and_then(|v| v.as_u64())
                    .unwrap_or(22) as u16,
                ssh_user: str_or("sshUser", ""),
                ssh_key_path: str_or("sshKeyPath", ""),
                panel_url: str_or("panelUrl", ""),
                region: str_or("region", ""),
                specs: str_or("specs", ""),
                cost_amount: args
                    .get("costAmount")
                    .and_then(|v| v.as_f64())
                    .unwrap_or(0.0),
                cost_currency: str_or("costCurrency", "BRL"),
                billing_cycle: str_or("billingCycle", "monthly"),
                next_renewal: str_or("nextRenewal", ""),
                notes: str_or("notes", ""),
                created_at: now_iso(),
                updated_at: now_iso(),
            }
        };

        self.upsert_asset(draft, dry_run)
    }

    /// Partial-patch or create Vault metadata ONLY — hermetically preserving encrypted secrets.
    pub fn patch_or_create_vault_metadata(
        &self,
        args: &serde_json::Value,
        dry_run: bool,
    ) -> Result<VaultItemMeta, String> {
        if args.get("secret").is_some() || args.get("extraSecret").is_some() {
            return Err(
                "Por segurança, senhas e segredos não trafegam via MCP. Cadastre ou edite o valor secreto apenas na interface local do Barão Vault."
                    .into(),
            );
        }

        let id_arg = args.get("id").and_then(|v| v.as_str()).unwrap_or("").trim();
        let existing_meta = if !id_arg.is_empty() {
            self.list_vault_meta()?
                .into_iter()
                .find(|m| m.id == id_arg)
        } else {
            None
        };

        let str_or = |key: &str, fallback: &str| -> String {
            args.get(key)
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
                .unwrap_or_else(|| fallback.to_string())
        };

        let tags = if let Some(t_val) = args.get("tags") {
            if let Some(arr) = t_val.as_array() {
                arr.iter()
                    .filter_map(|x| x.as_str().map(String::from))
                    .collect()
            } else if let Some(s) = t_val.as_str() {
                s.split(',').map(|p| p.trim().to_string()).collect()
            } else {
                Vec::new()
            }
        } else {
            existing_meta
                .as_ref()
                .map(|e| e.tags.clone())
                .unwrap_or_default()
        };

        let linked_asset_id = if let Some(la) = args.get("linkedAssetId") {
            la.as_str()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
        } else {
            existing_meta.as_ref().and_then(|e| e.linked_asset_id.clone())
        };

        let rec = if let Some(prev) = existing_meta {
            VaultRecord {
                id: prev.id,
                title: str_or("title", &prev.title),
                category: str_or("category", &prev.category),
                organization: str_or("organization", &prev.organization),
                system_name: str_or("systemName", &prev.system_name),
                username: str_or("username", &prev.username),
                url: str_or("url", &prev.url),
                group: str_or("group", &prev.group),
                tags,
                linked_asset_id,
                // Empty strings instruct VaultManager::upsert_record to keep existing encrypted secrets intact!
                secret: String::new(),
                extra_secret: String::new(),
                notes_label: str_or("notesLabel", &prev.notes_label),
                created_at: prev.created_at,
                updated_at: now_iso(),
            }
        } else {
            VaultRecord {
                id: id_arg.to_string(),
                title: str_or("title", ""),
                category: str_or("category", "system_login"),
                organization: str_or("organization", "Colibri"),
                system_name: str_or("systemName", ""),
                username: str_or("username", ""),
                url: str_or("url", ""),
                group: str_or("group", ""),
                tags,
                linked_asset_id,
                secret: String::new(),
                extra_secret: String::new(),
                notes_label: str_or("notesLabel", ""),
                created_at: now_iso(),
                updated_at: now_iso(),
            }
        };

        self.upsert_vault_item(rec, dry_run)
    }

    pub fn list_vault_meta(&self) -> Result<Vec<VaultItemMeta>, String> {
        let vault = self.vault.lock().map_err(|e| e.to_string())?;
        vault.list_meta()
    }

    pub fn upsert_vault_item(
        &self,
        mut record: VaultRecord,
        dry_run: bool,
    ) -> Result<VaultItemMeta, String> {
        record.category = record.category.trim().to_lowercase();
        if record.category.is_empty() {
            record.category = "system_login".to_string();
        }
        if !VAULT_CATEGORIES.contains(&record.category.as_str()) {
            return Err(format!(
                "Categoria inválida '{}'. Valores aceitos: {}",
                record.category,
                VAULT_CATEGORIES.join(", ")
            ));
        }
        let mut vault = self.vault.lock().map_err(|e| e.to_string())?;
        vault.upsert_record(record, dry_run)
    }

    pub fn delete_vault_item(&self, id: &str, dry_run: bool) -> Result<bool, String> {
        let mut vault = self.vault.lock().map_err(|e| e.to_string())?;
        vault.delete_record(id, dry_run)
    }

    pub fn catalog_enums() -> serde_json::Value {
        serde_json::json!({
            "assetKinds": ASSET_KINDS,
            "environments": ENVIRONMENTS,
            "currencies": CURRENCIES,
            "billingCycles": BILLING_CYCLES,
            "vaultCategories": VAULT_CATEGORIES
        })
    }
}

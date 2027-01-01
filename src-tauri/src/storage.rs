use crate::models::InventoryData;
use std::fs;
use std::path::{Path, PathBuf};

pub fn home_dir() -> PathBuf {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."))
}

pub fn expand_tilde(raw: &str) -> PathBuf {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed == "~" {
        return home_dir();
    }
    if let Some(rest) = trimmed.strip_prefix("~/") {
        return home_dir().join(rest);
    }
    PathBuf::from(trimmed)
}

pub fn collapse_tilde(path: &Path) -> String {
    let home = home_dir();
    if let Ok(rel) = path.strip_prefix(&home) {
        let rel_s = rel.to_string_lossy();
        if rel_s.is_empty() {
            return "~".to_string();
        }
        return format!("~/{rel_s}");
    }
    path.to_string_lossy().to_string()
}

pub fn data_dir() -> PathBuf {
    if let Ok(override_dir) = std::env::var("BARAO_VAULT_DATA_DIR") {
        if !override_dir.trim().is_empty() {
            return PathBuf::from(override_dir);
        }
    }
    home_dir().join(".barao-vault")
}

pub fn ensure_secure_data_dir() -> Result<PathBuf, String> {
    let dir = data_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("Falha ao criar diretório de dados: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&dir, fs::Permissions::from_mode(0o700));
    }
    Ok(dir)
}

pub fn write_atomic_private(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp_path = path.with_extension("tmp");
    fs::write(&tmp_path, bytes).map_err(|e| format!("Erro ao gravar arquivo temporário: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&tmp_path, fs::Permissions::from_mode(0o600));
    }
    fs::rename(&tmp_path, path).map_err(|e| format!("Erro ao finalizar gravação atômica: {e}"))
}

pub fn inventory_file_path() -> PathBuf {
    data_dir().join("inventory.json")
}

pub fn vault_file_path() -> PathBuf {
    data_dir().join("vault.enc.json")
}

pub fn mcp_policy_file_path() -> PathBuf {
    data_dir().join("mcp_policy.json")
}

pub fn mcp_clients_file_path() -> PathBuf {
    data_dir().join("mcp_clients.json")
}

pub fn mcp_audit_file_path() -> PathBuf {
    data_dir().join("mcp_audit.jsonl")
}

pub fn load_inventory() -> InventoryData {
    let _ = ensure_secure_data_dir();
    let path = inventory_file_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(mut parsed) = serde_json::from_str::<InventoryData>(&raw) {
            let mut dirty = false;
            if parsed.settings.organizations.is_empty() {
                parsed.settings.organizations = crate::models::default_organizations();
                dirty = true;
            } else {
                let deduped = crate::models::dedup_names(parsed.settings.organizations.clone());
                if deduped != parsed.settings.organizations {
                    parsed.settings.organizations = deduped;
                    dirty = true;
                }
            }
            parsed.settings.providers =
                crate::models::dedup_names(std::mem::take(&mut parsed.settings.providers));

            for asset in &mut parsed.assets {
                asset.tags = crate::models::normalize_tags(std::mem::take(&mut asset.tags));
                let org_trimmed = asset.organization.trim();
                if !org_trimmed.is_empty()
                    && !parsed
                        .settings
                        .organizations
                        .iter()
                        .any(|o| o.eq_ignore_ascii_case(org_trimmed))
                {
                    parsed.settings.organizations.push(org_trimmed.to_string());
                    dirty = true;
                }
                let cleaned_grp = crate::models::clean_redundant_group(
                    &asset.group,
                    &asset.organization,
                    &asset.provider,
                );
                if cleaned_grp != asset.group {
                    asset.group = cleaned_grp;
                    dirty = true;
                }
            }
            if dirty {
                let _ = save_inventory_to(&path, &parsed);
            }
            return parsed;
        }
    }
    InventoryData::default()
}

pub fn save_inventory_to(path: &Path, data: &InventoryData) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Falha ao criar diretório: {e}"))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = fs::set_permissions(parent, fs::Permissions::from_mode(0o700));
        }
    }
    let serialized = serde_json::to_vec_pretty(data).map_err(|e| e.to_string())?;
    write_atomic_private(path, &serialized)
}

pub fn save_inventory(data: &InventoryData) -> Result<(), String> {
    ensure_secure_data_dir()?;
    save_inventory_to(&inventory_file_path(), data)
}

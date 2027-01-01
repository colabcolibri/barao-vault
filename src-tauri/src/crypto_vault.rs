use crate::models::{normalize_tags, now_iso, slugify_id, VaultItemMeta, VaultRecord, VaultStatus};
use crate::storage::{ensure_secure_data_dir, vault_file_path, write_atomic_private};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use ring::aead::{Aad, LessSafeKey, Nonce, UnboundKey, AES_256_GCM};
use ring::pbkdf2::{self, PBKDF2_HMAC_SHA256};
use ring::rand::{SecureRandom, SystemRandom};
use serde::{Deserialize, Serialize};
use std::fs;
use std::num::NonZeroU32;
use std::path::PathBuf;
use std::process::Command;
use zeroize::Zeroizing;

const PBKDF2_ITERATIONS: u32 = 600_000;
const VAULT_AAD: &[u8] = b"barao-vault-aes256gcm-v1";
const KEYCHAIN_SERVICE: &str = "com.barao.vault.master";
const KEYCHAIN_ACCOUNT: &str = "barao-vault-local";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct EncryptedVaultEnvelope {
    version: u8,
    kdf: String,
    iterations: u32,
    salt_b64: String,
    nonce_b64: String,
    ciphertext_b64: String,
    items_count_hint: usize,
    updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct VaultPayload {
    records: Vec<VaultRecord>,
}

fn derive_key(passphrase: &str, salt: &[u8], iterations: u32) -> Zeroizing<[u8; 32]> {
    let mut key = Zeroizing::new([0u8; 32]);
    let iter = NonZeroU32::new(iterations.max(100_000)).unwrap();
    pbkdf2::derive(
        PBKDF2_HMAC_SHA256,
        iter,
        salt,
        passphrase.as_bytes(),
        &mut *key,
    );
    key
}

fn encrypt_payload(
    key_bytes: &[u8; 32],
    salt: &[u8; 16],
    iterations: u32,
    payload: &VaultPayload,
) -> Result<EncryptedVaultEnvelope, String> {
    let rng = SystemRandom::new();
    let mut nonce_bytes = [0u8; 12];
    rng.fill(&mut nonce_bytes)
        .map_err(|_| "Falha ao gerar nonce criptográfico.".to_string())?;

    let plaintext = Zeroizing::new(
        serde_json::to_vec(payload).map_err(|e| format!("Falha ao serializar cofre: {e}"))?,
    );
    let mut in_out = plaintext.to_vec();

    let unbound = UnboundKey::new(&AES_256_GCM, key_bytes)
        .map_err(|_| "Falha ao inicializar chave AES-256-GCM.".to_string())?;
    let key = LessSafeKey::new(unbound);
    let nonce = Nonce::assume_unique_for_key(nonce_bytes);

    key.seal_in_place_append_tag(nonce, Aad::from(VAULT_AAD), &mut in_out)
        .map_err(|_| "Falha ao criptografar dados do cofre.".to_string())?;

    Ok(EncryptedVaultEnvelope {
        version: 1,
        kdf: "pbkdf2-hmac-sha256".to_string(),
        iterations,
        salt_b64: B64.encode(salt),
        nonce_b64: B64.encode(nonce_bytes),
        ciphertext_b64: B64.encode(in_out),
        items_count_hint: payload.records.len(),
        updated_at: now_iso(),
    })
}

fn decrypt_envelope(
    passphrase: &str,
    env: &EncryptedVaultEnvelope,
) -> Result<(Zeroizing<[u8; 32]>, [u8; 16], VaultPayload), String> {
    let salt_vec = B64
        .decode(&env.salt_b64)
        .map_err(|_| "Envelope do cofre inválido (salt).".to_string())?;
    if salt_vec.len() != 16 {
        return Err("Tamanho de salt inválido no cofre.".to_string());
    }
    let mut salt = [0u8; 16];
    salt.copy_from_slice(&salt_vec);

    let nonce_vec = B64
        .decode(&env.nonce_b64)
        .map_err(|_| "Envelope do cofre inválido (nonce).".to_string())?;
    if nonce_vec.len() != 12 {
        return Err("Tamanho de nonce inválido no cofre.".to_string());
    }
    let mut nonce_bytes = [0u8; 12];
    nonce_bytes.copy_from_slice(&nonce_vec);

    let mut ciphertext = B64
        .decode(&env.ciphertext_b64)
        .map_err(|_| "Envelope do cofre inválido (ciphertext).".to_string())?;

    let derived_key = derive_key(passphrase, &salt, env.iterations);
    let unbound = UnboundKey::new(&AES_256_GCM, &*derived_key)
        .map_err(|_| "Falha ao preparar chave AES-256-GCM.".to_string())?;
    let key = LessSafeKey::new(unbound);
    let nonce = Nonce::assume_unique_for_key(nonce_bytes);

    let decrypted_slice = key
        .open_in_place(nonce, Aad::from(VAULT_AAD), &mut ciphertext)
        .map_err(|_| "Senha mestra incorreta ou cofre corrompido.".to_string())?;

    let mut payload: VaultPayload = serde_json::from_slice(decrypted_slice)
        .map_err(|_| "Falha ao ler estrutura interna do cofre.".to_string())?;
    for rec in &mut payload.records {
        rec.tags = normalize_tags(std::mem::take(&mut rec.tags));
        rec.group = crate::models::clean_redundant_group(
            &rec.group,
            &rec.organization,
            &rec.system_name,
        );
    }

    Ok((derived_key, salt, payload))
}

pub struct VaultManager {
    file_path: PathBuf,
    master_key: Option<Zeroizing<[u8; 32]>>,
    salt: [u8; 16],
    iterations: u32,
    records: Vec<VaultRecord>,
    unlocked_at: Option<String>,
    enable_keychain: bool,
}

impl VaultManager {
    pub fn new() -> Self {
        let _ = ensure_secure_data_dir();
        Self::with_path(vault_file_path(), os_secret_store_available())
    }

    pub fn with_path(file_path: PathBuf, enable_keychain: bool) -> Self {
        Self {
            file_path,
            master_key: None,
            salt: [0u8; 16],
            iterations: PBKDF2_ITERATIONS,
            records: Vec::new(),
            unlocked_at: None,
            enable_keychain,
        }
    }

    pub fn is_initialized(&self) -> bool {
        self.file_path.exists()
    }

    pub fn is_unlocked(&self) -> bool {
        self.master_key.is_some()
    }

    pub fn status(&self) -> VaultStatus {
        let items_count = if self.is_unlocked() {
            self.records.len()
        } else if let Ok(raw) = fs::read_to_string(&self.file_path) {
            serde_json::from_str::<EncryptedVaultEnvelope>(&raw)
                .map(|e| e.items_count_hint)
                .unwrap_or(0)
        } else {
            0
        };

        VaultStatus {
            initialized: self.is_initialized(),
            unlocked: self.is_unlocked(),
            keychain_available: self.enable_keychain && os_secret_store_available(),
            keychain_saved: self.enable_keychain && keychain_has_passphrase(),
            os_store_label: os_secret_store_name().to_string(),
            items_count,
            unlocked_at: self.unlocked_at.clone(),
        }
    }

    pub fn initialize(&mut self, passphrase: &str, save_in_keychain: bool) -> Result<VaultStatus, String> {
        if self.is_initialized() {
            return Err("O cofre já foi inicializado. Use sua senha mestra para destravar.".into());
        }
        if passphrase.trim().len() < 8 {
            return Err("A senha mestra deve ter pelo menos 8 caracteres.".into());
        }

        let rng = SystemRandom::new();
        let mut salt = [0u8; 16];
        rng.fill(&mut salt)
            .map_err(|_| "Falha ao gerar salt criptográfico.".to_string())?;

        let key = derive_key(passphrase, &salt, self.iterations);
        let payload = VaultPayload { records: Vec::new() };
        let envelope = encrypt_payload(&key, &salt, self.iterations, &payload)?;
        let bytes = serde_json::to_vec_pretty(&envelope).map_err(|e| e.to_string())?;
        write_atomic_private(&self.file_path, &bytes)?;

        self.salt = salt;
        self.master_key = Some(key);
        self.records.clear();
        self.unlocked_at = Some(now_iso());

        if self.enable_keychain && save_in_keychain {
            let _ = keychain_save_passphrase(passphrase);
        }

        Ok(self.status())
    }

    pub fn unlock(&mut self, passphrase: &str, save_in_keychain: bool) -> Result<VaultStatus, String> {
        if !self.is_initialized() {
            return Err("O cofre ainda não foi criado. Defina uma senha mestra primeiro.".into());
        }
        let raw = fs::read_to_string(&self.file_path)
            .map_err(|e| format!("Falha ao abrir arquivo do cofre: {e}"))?;
        let env: EncryptedVaultEnvelope = serde_json::from_str(&raw)
            .map_err(|_| "Formato do arquivo de cofre inválido.".to_string())?;

        let (key, salt, payload) = decrypt_envelope(passphrase, &env)?;
        self.master_key = Some(key);
        self.salt = salt;
        self.iterations = env.iterations;
        self.records = payload.records;
        self.unlocked_at = Some(now_iso());

        if self.enable_keychain && save_in_keychain {
            let _ = keychain_save_passphrase(passphrase);
        }

        Ok(self.status())
    }

    pub fn unlock_with_keychain(&mut self) -> Result<VaultStatus, String> {
        if !self.enable_keychain {
            return Err("Keychain não disponível neste ambiente.".into());
        }
        let pass = keychain_read_passphrase()?;
        self.unlock(&pass, false)
    }

    pub fn clear_keychain(&self) -> Result<(), String> {
        if self.enable_keychain {
            keychain_delete_passphrase()?;
        }
        Ok(())
    }

    pub fn lock(&mut self) -> VaultStatus {
        for rec in &mut self.records {
            zeroize::Zeroize::zeroize(&mut rec.secret);
            zeroize::Zeroize::zeroize(&mut rec.extra_secret);
        }
        self.records.clear();
        self.master_key = None;
        self.unlocked_at = None;
        self.status()
    }

    fn persist_unlocked(&self) -> Result<(), String> {
        let key = self
            .master_key
            .as_ref()
            .ok_or_else(|| "Cofre trancado. Destrave para salvar alterações.".to_string())?;
        let payload = VaultPayload {
            records: self.records.clone(),
        };
        let envelope = encrypt_payload(key, &self.salt, self.iterations, &payload)?;
        let bytes = serde_json::to_vec_pretty(&envelope).map_err(|e| e.to_string())?;
        write_atomic_private(&self.file_path, &bytes)
    }

    pub fn list_meta(&self) -> Result<Vec<VaultItemMeta>, String> {
        if !self.is_unlocked() {
            return Err("Cofre trancado. Destrave o cofre para consultar os itens.".into());
        }
        Ok(self.records.iter().map(VaultItemMeta::from).collect())
    }

    pub fn count_by_category(&self) -> Result<(usize, std::collections::BTreeMap<String, usize>), String> {
        if !self.is_unlocked() {
            return Err("Cofre trancado.".into());
        }
        let mut by_cat = std::collections::BTreeMap::new();
        for rec in &self.records {
            *by_cat.entry(rec.category.clone()).or_insert(0) += 1;
        }
        Ok((self.records.len(), by_cat))
    }

    /// Returns the full decrypted record (for local desktop UI only — NEVER called by MCP).
    pub fn reveal_record(&self, id: &str) -> Result<VaultRecord, String> {
        if !self.is_unlocked() {
            return Err("Cofre trancado. Destrave para revelar segredos.".into());
        }
        self.records
            .iter()
            .find(|r| r.id == id)
            .cloned()
            .ok_or_else(|| format!("Credencial '{id}' não encontrada no cofre."))
    }

    pub fn upsert_record(&mut self, mut input: VaultRecord, dry_run: bool) -> Result<VaultItemMeta, String> {
        if !self.is_unlocked() {
            return Err("Cofre trancado. Destrave para criar ou editar itens.".into());
        }
        input.title = input.title.trim().to_string();
        if input.title.is_empty() {
            return Err("O campo 'title' é obrigatório.".into());
        }
        if input.id.trim().is_empty() {
            input.id = slugify_id(&input.title, "cred");
        } else {
            input.id = input.id.trim().to_string();
        }
        input.tags = normalize_tags(input.tags);
        input.group = crate::models::clean_redundant_group(
            &input.group,
            &input.organization,
            &input.system_name,
        );
        input.updated_at = now_iso();

        let existing_idx = self.records.iter().position(|r| r.id == input.id);
        let final_record = if let Some(idx) = existing_idx {
            let prev = &self.records[idx];
            VaultRecord {
                created_at: prev.created_at.clone(),
                // Preserve existing secret if empty secret was sent during metadata-only update
                secret: if input.secret.is_empty() {
                    prev.secret.clone()
                } else {
                    input.secret
                },
                extra_secret: if input.extra_secret.is_empty() {
                    prev.extra_secret.clone()
                } else {
                    input.extra_secret
                },
                ..input
            }
        } else {
            VaultRecord {
                created_at: now_iso(),
                ..input
            }
        };

        let meta = VaultItemMeta::from(&final_record);
        if dry_run {
            return Ok(meta);
        }

        if let Some(idx) = existing_idx {
            self.records[idx] = final_record;
        } else {
            self.records.push(final_record);
        }
        self.persist_unlocked()?;
        Ok(meta)
    }

    pub fn delete_record(&mut self, id: &str, dry_run: bool) -> Result<bool, String> {
        if !self.is_unlocked() {
            return Err("Cofre trancado. Destrave para remover itens.".into());
        }
        let exists = self.records.iter().any(|r| r.id == id);
        if !exists || dry_run {
            return Ok(exists);
        }
        self.records.retain(|r| r.id != id);
        self.persist_unlocked()?;
        Ok(true)
    }

    pub fn rename_organization(&mut self, old_name: &str, new_name: &str) -> Result<usize, String> {
        if !self.is_unlocked() {
            return Ok(0);
        }
        let mut count = 0;
        for rec in &mut self.records {
            if rec.organization.trim().eq_ignore_ascii_case(old_name.trim()) {
                rec.organization = new_name.trim().to_string();
                rec.group = crate::models::clean_redundant_group(
                    &rec.group,
                    &rec.organization,
                    &rec.system_name,
                );
                rec.updated_at = now_iso();
                count += 1;
            }
        }
        if count > 0 {
            self.persist_unlocked()?;
        }
        Ok(count)
    }

    pub fn rename_provider(&mut self, old_name: &str, new_name: &str) -> Result<usize, String> {
        if !self.is_unlocked() {
            return Ok(0);
        }
        let mut count = 0;
        for rec in &mut self.records {
            if rec.system_name.trim().eq_ignore_ascii_case(old_name.trim()) {
                rec.system_name = new_name.trim().to_string();
                rec.group = crate::models::clean_redundant_group(
                    &rec.group,
                    &rec.organization,
                    &rec.system_name,
                );
                rec.updated_at = now_iso();
                count += 1;
            }
        }
        if count > 0 {
            self.persist_unlocked()?;
        }
        Ok(count)
    }
}

fn os_secret_store_name() -> &'static str {
    if cfg!(target_os = "macos") {
        "macOS Keychain"
    } else if cfg!(target_os = "windows") {
        "Windows DPAPI Vault"
    } else {
        "Linux Secret Service"
    }
}

#[cfg(target_os = "macos")]
fn os_secret_store_available() -> bool {
    PathBuf::from("/usr/bin/security").exists()
}

#[cfg(target_os = "windows")]
fn os_secret_store_available() -> bool {
    true
}

#[cfg(target_os = "linux")]
fn os_secret_store_available() -> bool {
    Command::new("which")
        .arg("secret-tool")
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
fn os_secret_store_available() -> bool {
    false
}

#[cfg(target_os = "windows")]
fn windows_dpapi_file() -> PathBuf {
    crate::storage::data_dir().join("master.dpapi")
}

#[cfg(target_os = "macos")]
fn keychain_has_passphrase() -> bool {
    Command::new("/usr/bin/security")
        .args([
            "find-generic-password",
            "-a",
            KEYCHAIN_ACCOUNT,
            "-s",
            KEYCHAIN_SERVICE,
        ])
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

#[cfg(target_os = "windows")]
fn keychain_has_passphrase() -> bool {
    windows_dpapi_file().is_file()
}

#[cfg(target_os = "linux")]
fn keychain_has_passphrase() -> bool {
    Command::new("secret-tool")
        .args(["lookup", "service", KEYCHAIN_SERVICE, "account", KEYCHAIN_ACCOUNT])
        .output()
        .map(|o| o.status.success() && !o.stdout.is_empty())
        .unwrap_or(false)
}

#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
fn keychain_has_passphrase() -> bool {
    false
}

#[cfg(target_os = "macos")]
fn keychain_save_passphrase(passphrase: &str) -> Result<(), String> {
    let out = Command::new("/usr/bin/security")
        .args([
            "add-generic-password",
            "-U",
            "-a",
            KEYCHAIN_ACCOUNT,
            "-s",
            KEYCHAIN_SERVICE,
            "-w",
            passphrase,
        ])
        .output()
        .map_err(|e| format!("Erro ao acionar Keychain do macOS: {e}"))?;
    if out.status.success() {
        Ok(())
    } else {
        Err("Não foi possível salvar no Keychain do macOS.".into())
    }
}

#[cfg(target_os = "windows")]
fn keychain_save_passphrase(passphrase: &str) -> Result<(), String> {
    use std::io::Write;
    use std::process::Stdio;
    let target = windows_dpapi_file();
    let script = r#"
        Add-Type -AssemblyName System.Security
        $plain = [Console]::In.ReadToEnd()
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($plain)
        $enc = [System.Security.Cryptography.ProtectedData]::Protect($bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)
        [System.IO.File]::WriteAllBytes($env:BV_DPAPI_PATH, $enc)
    "#;
    let mut child = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .env("BV_DPAPI_PATH", &target)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Erro ao iniciar Windows DPAPI: {e}"))?;
    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(passphrase.as_bytes());
    }
    let st = child.wait().map_err(|e| e.to_string())?;
    if st.success() {
        Ok(())
    } else {
        Err("Falha ao proteger chave via Windows DPAPI.".into())
    }
}

#[cfg(target_os = "linux")]
fn keychain_save_passphrase(passphrase: &str) -> Result<(), String> {
    use std::io::Write;
    use std::process::Stdio;
    let mut child = Command::new("secret-tool")
        .args([
            "store",
            "--label=Barão Vault Master Key",
            "service",
            KEYCHAIN_SERVICE,
            "account",
            KEYCHAIN_ACCOUNT,
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Instale libsecret-tools (secret-tool) no Linux: {e}"))?;
    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(passphrase.as_bytes());
    }
    let st = child.wait().map_err(|e| e.to_string())?;
    if st.success() {
        Ok(())
    } else {
        Err("Não foi possível salvar no Linux Secret Service.".into())
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
fn keychain_save_passphrase(_passphrase: &str) -> Result<(), String> {
    Err("Cofre nativo do sistema operacional não disponível.".into())
}

#[cfg(target_os = "macos")]
fn keychain_read_passphrase() -> Result<Zeroizing<String>, String> {
    let out = Command::new("/usr/bin/security")
        .args([
            "find-generic-password",
            "-a",
            KEYCHAIN_ACCOUNT,
            "-s",
            KEYCHAIN_SERVICE,
            "-w",
        ])
        .output()
        .map_err(|e| format!("Erro ao consultar Keychain do macOS: {e}"))?;
    if !out.status.success() {
        return Err("Nenhuma chave salva no Keychain do macOS.".into());
    }
    let raw = String::from_utf8_lossy(&out.stdout)
        .trim_end_matches(['\r', '\n'])
        .to_string();
    if raw.is_empty() {
        return Err("Chave vazia retornada pelo Keychain.".into());
    }
    Ok(Zeroizing::new(raw))
}

#[cfg(target_os = "windows")]
fn keychain_read_passphrase() -> Result<Zeroizing<String>, String> {
    let target = windows_dpapi_file();
    if !target.is_file() {
        return Err("Nenhuma chave salva no Windows DPAPI.".into());
    }
    let script = r#"
        Add-Type -AssemblyName System.Security
        $enc = [System.IO.File]::ReadAllBytes($env:BV_DPAPI_PATH)
        $dec = [System.Security.Cryptography.ProtectedData]::Unprotect($enc, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)
        [Console]::Out.Write([System.Text.Encoding]::UTF8.GetString($dec))
    "#;
    let out = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .env("BV_DPAPI_PATH", &target)
        .output()
        .map_err(|e| format!("Erro ao consultar Windows DPAPI: {e}"))?;
    if !out.status.success() {
        return Err("Falha ao descriptografar chave no Windows DPAPI.".into());
    }
    let raw = String::from_utf8_lossy(&out.stdout).to_string();
    if raw.is_empty() {
        return Err("Chave vazia no Windows DPAPI.".into());
    }
    Ok(Zeroizing::new(raw))
}

#[cfg(target_os = "linux")]
fn keychain_read_passphrase() -> Result<Zeroizing<String>, String> {
    let out = Command::new("secret-tool")
        .args(["lookup", "service", KEYCHAIN_SERVICE, "account", KEYCHAIN_ACCOUNT])
        .output()
        .map_err(|e| format!("Erro ao consultar Linux Secret Service: {e}"))?;
    if !out.status.success() {
        return Err("Nenhuma chave salva no Linux Secret Service.".into());
    }
    let raw = String::from_utf8_lossy(&out.stdout)
        .trim_end_matches(['\r', '\n'])
        .to_string();
    if raw.is_empty() {
        return Err("Chave vazia no Linux Secret Service.".into());
    }
    Ok(Zeroizing::new(raw))
}

#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
fn keychain_read_passphrase() -> Result<Zeroizing<String>, String> {
    Err("Cofre nativo do sistema operacional não disponível.".into())
}

#[cfg(target_os = "macos")]
fn keychain_delete_passphrase() -> Result<(), String> {
    let _ = Command::new("/usr/bin/security")
        .args([
            "delete-generic-password",
            "-a",
            KEYCHAIN_ACCOUNT,
            "-s",
            KEYCHAIN_SERVICE,
        ])
        .output();
    Ok(())
}

#[cfg(target_os = "windows")]
fn keychain_delete_passphrase() -> Result<(), String> {
    let _ = fs::remove_file(windows_dpapi_file());
    Ok(())
}

#[cfg(target_os = "linux")]
fn keychain_delete_passphrase() -> Result<(), String> {
    let _ = Command::new("secret-tool")
        .args(["clear", "service", KEYCHAIN_SERVICE, "account", KEYCHAIN_ACCOUNT])
        .output();
    Ok(())
}

#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
fn keychain_delete_passphrase() -> Result<(), String> {
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_vault_path() -> PathBuf {
        std::env::temp_dir().join(format!("barao-vault-test-{}.enc.json", uuid::Uuid::new_v4()))
    }

    #[test]
    fn aes256_gcm_roundtrip_and_zero_write_dry_run() {
        let path = temp_vault_path();
        let mut mgr = VaultManager::with_path(path.clone(), false);
        mgr.iterations = 100_000; // fast unit test floor

        mgr.initialize("senha-forte-mineira-123", false)
            .expect("vault init");
        assert!(mgr.is_unlocked());

        // Dry run must NOT persist anything
        let sample = VaultRecord {
            id: "hetzner-console".into(),
            title: "Painel Hetzner".into(),
            category: "panel".into(),
            organization: "Colibri".into(),
            system_name: "Hetzner".into(),
            username: "sergio@exemplo.com".into(),
            url: "https://console.hetzner.cloud".into(),
            group: "Barão".into(),
            tags: vec!["#Cloud".into()],
            linked_asset_id: None,
            secret: "super-segredo-999".into(),
            extra_secret: "RECOVERY=abc".into(),
            notes_label: "Conta principal".into(),
            created_at: String::new(),
            updated_at: String::new(),
        };

        let preview = mgr.upsert_record(sample.clone(), true).expect("dry run");
        assert_eq!(preview.id, "hetzner-console");
        assert!(mgr.list_meta().unwrap().is_empty(), "dry_run must perform zero writes");

        // Real write
        mgr.upsert_record(sample, false).expect("real write");
        assert_eq!(mgr.list_meta().unwrap().len(), 1);

        // Verify raw file on disk contains ZERO plaintext secrets
        let disk_raw = fs::read_to_string(&path).expect("read encrypted file");
        assert!(!disk_raw.contains("super-segredo-999"));
        assert!(!disk_raw.contains("sergio@exemplo.com"));

        // Lock & unlock with wrong password must fail
        mgr.lock();
        assert!(!mgr.is_unlocked());
        assert!(mgr.unlock("senha-errada-000", false).is_err());

        // Unlock with right password restores decrypted secret
        mgr.unlock("senha-forte-mineira-123", false)
            .expect("valid unlock");
        let revealed = mgr.reveal_record("hetzner-console").expect("reveal");
        assert_eq!(revealed.secret, "super-segredo-999");

        let _ = fs::remove_file(&path);
    }
}

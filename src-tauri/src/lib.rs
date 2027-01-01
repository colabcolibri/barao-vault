pub mod crypto_vault;
pub mod domain_service;
pub mod mcp;
pub mod models;
pub mod ssh_ops;
pub mod storage;

use domain_service::{DashboardSnapshot, DomainCore, SshEnvironmentSnapshot};
use mcp::http::{start_mcp_http_server, McpServerContext, MCP_BASE_URL};
use mcp::policy::{
    IssuedClientToken, McpClientRecord, PlatformRole, PolicyConfig, SecurityAuditEvent,
};
use models::{
    now_iso, AppSettings, CostsSummary, HostPingResult, InfraAsset, VaultItemMeta, VaultRecord,
    VaultStatus,
};
use serde::Serialize;
use ssh_ops::{
    fix_ssh_key_permissions, open_external_url, open_ssh_in_terminal, terminate_ssh_pid,
};
use std::sync::{Arc, Mutex};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent, Wry};

pub struct VaultAppState {
    pub core: Arc<DomainCore>,
    pub mcp_ctx: McpServerContext,
    pub lock_menu: Arc<Mutex<Option<MenuItem<Wry>>>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpAdminSnapshot {
    pub endpoint: String,
    pub policy: PolicyConfig,
    pub clients: Vec<McpClientRecord>,
    pub audit_events: Vec<SecurityAuditEvent>,
    pub registered_tools: Vec<McpAdminToolRow>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpAdminToolRow {
    pub name: String,
    pub title: String,
    pub description: String,
    pub domain: String,
    pub action: String,
    pub risk: String,
    pub supports_dry_run: bool,
    pub composable: bool,
    pub enabled: bool,
}

fn vault_tray_label(unlocked: bool) -> &'static str {
    if unlocked {
        "Trancar Cofre Agora 🔒"
    } else {
        "Cofre Trancado ✓"
    }
}

fn sync_tray_lock_label(menu_handle: &Arc<Mutex<Option<MenuItem<Wry>>>>, unlocked: bool) {
    if let Ok(guard) = menu_handle.lock() {
        if let Some(ref item) = *guard {
            let _ = item.set_text(vault_tray_label(unlocked));
        }
    }
}

#[tauri::command]
fn get_dashboard_snapshot(state: State<VaultAppState>) -> DashboardSnapshot {
    state.core.snapshot()
}

#[tauri::command]
fn inspect_ssh_environment(state: State<VaultAppState>) -> SshEnvironmentSnapshot {
    state.core.inspect_ssh()
}

#[tauri::command]
fn save_infra_asset(
    app_handle: AppHandle,
    state: State<VaultAppState>,
    asset: InfraAsset,
) -> Result<InfraAsset, String> {
    let saved = state.core.upsert_asset(asset, false)?;
    let _ = app_handle.emit("vault-data-updated", ());
    Ok(saved)
}

#[tauri::command]
fn delete_infra_asset(
    app_handle: AppHandle,
    state: State<VaultAppState>,
    id: String,
) -> Result<bool, String> {
    let deleted = state.core.delete_asset(&id, false)?;
    let _ = app_handle.emit("vault-data-updated", ());
    Ok(deleted)
}

#[tauri::command]
fn import_ssh_hosts(
    app_handle: AppHandle,
    state: State<VaultAppState>,
    aliases: Option<Vec<String>>,
) -> Result<Vec<InfraAsset>, String> {
    let imported = state.core.import_ssh_config_hosts(aliases, false)?;
    let _ = app_handle.emit("vault-data-updated", ());
    Ok(imported)
}

#[tauri::command]
fn probe_single_host(
    app_handle: AppHandle,
    state: State<VaultAppState>,
    id: String,
    check_auth: Option<bool>,
) -> Result<HostPingResult, String> {
    let res = state.core.probe_asset(&id, check_auth.unwrap_or(false))?;
    let _ = app_handle.emit("vault-data-updated", ());
    Ok(res)
}

#[tauri::command]
fn probe_all_hosts_cmd(
    app_handle: AppHandle,
    state: State<VaultAppState>,
    check_auth: Option<bool>,
) -> Vec<HostPingResult> {
    let res = state.core.probe_all_hosts(check_auth.unwrap_or(false));
    let _ = app_handle.emit("vault-data-updated", ());
    res
}

#[tauri::command]
fn open_asset_ssh_terminal(state: State<VaultAppState>, id: String) -> Result<String, String> {
    let (asset, term) = {
        let inv = state.core.inventory.lock().map_err(|e| e.to_string())?;
        let found = inv
            .assets
            .iter()
            .find(|a| a.id == id)
            .cloned()
            .ok_or_else(|| "Ativo não encontrado.".to_string())?;
        (found, inv.settings.preferred_terminal.clone())
    };
    open_ssh_in_terminal(&asset, &term)
}

#[tauri::command]
fn kill_ssh_connection(
    app_handle: AppHandle,
    pid: u32,
) -> Result<(), String> {
    terminate_ssh_pid(pid)?;
    let _ = app_handle.emit("vault-data-updated", ());
    Ok(())
}

#[tauri::command]
fn save_app_settings(
    app_handle: AppHandle,
    state: State<VaultAppState>,
    settings: AppSettings,
) -> Result<CostsSummary, String> {
    state.core.update_settings(settings, false)?;
    let summary = state.core.get_costs_summary();
    let _ = app_handle.emit("vault-data-updated", ());
    Ok(summary)
}

#[tauri::command]
fn manage_organization_cmd(
    app_handle: AppHandle,
    state: State<VaultAppState>,
    action: String,
    name: String,
    new_name: Option<String>,
    fallback_org: Option<String>,
) -> Result<DashboardSnapshot, String> {
    let snap = state.core.manage_organization(
        action.trim(),
        &name,
        new_name.as_deref(),
        fallback_org.as_deref(),
    )?;
    let _ = app_handle.emit("vault-data-updated", ());
    Ok(snap)
}

#[tauri::command]
fn manage_provider_cmd(
    app_handle: AppHandle,
    state: State<VaultAppState>,
    action: String,
    name: String,
    new_name: Option<String>,
) -> Result<DashboardSnapshot, String> {
    let snap = state
        .core
        .manage_provider(action.trim(), &name, new_name.as_deref())?;
    let _ = app_handle.emit("vault-data-updated", ());
    Ok(snap)
}

#[tauri::command]
fn fix_ssh_key_perms_cmd(
    app_handle: AppHandle,
    private_path: String,
) -> Result<(), String> {
    fix_ssh_key_permissions(&private_path)?;
    let _ = app_handle.emit("vault-data-updated", ());
    Ok(())
}

#[tauri::command]
fn open_external_link(url: String) -> Result<(), String> {
    open_external_url(&url)
}

// --- Encrypted Vault Commands (Local Desktop IPC Only) ---

#[tauri::command]
fn initialize_vault(
    app_handle: AppHandle,
    state: State<VaultAppState>,
    passphrase: String,
    save_in_keychain: bool,
) -> Result<VaultStatus, String> {
    let st = state
        .core
        .vault
        .lock()
        .map_err(|e| e.to_string())?
        .initialize(&passphrase, save_in_keychain)?;
    sync_tray_lock_label(&state.lock_menu, st.unlocked);
    let _ = app_handle.emit("vault-data-updated", ());
    Ok(st)
}

#[tauri::command]
fn unlock_vault(
    app_handle: AppHandle,
    state: State<VaultAppState>,
    passphrase: String,
    save_in_keychain: bool,
) -> Result<VaultStatus, String> {
    let st = state
        .core
        .vault
        .lock()
        .map_err(|e| e.to_string())?
        .unlock(&passphrase, save_in_keychain)?;
    sync_tray_lock_label(&state.lock_menu, st.unlocked);
    let _ = app_handle.emit("vault-data-updated", ());
    Ok(st)
}

#[tauri::command]
fn unlock_vault_keychain(
    app_handle: AppHandle,
    state: State<VaultAppState>,
) -> Result<VaultStatus, String> {
    let st = state
        .core
        .vault
        .lock()
        .map_err(|e| e.to_string())?
        .unlock_with_keychain()?;
    sync_tray_lock_label(&state.lock_menu, st.unlocked);
    let _ = app_handle.emit("vault-data-updated", ());
    Ok(st)
}

#[tauri::command]
fn remove_vault_keychain(
    app_handle: AppHandle,
    state: State<VaultAppState>,
) -> Result<VaultStatus, String> {
    let vault = state.core.vault.lock().map_err(|e| e.to_string())?;
    vault.clear_keychain()?;
    let st = vault.status();
    let _ = app_handle.emit("vault-data-updated", ());
    Ok(st)
}

#[tauri::command]
fn lock_vault(app_handle: AppHandle, state: State<VaultAppState>) -> Result<VaultStatus, String> {
    let st = state.core.vault.lock().map_err(|e| e.to_string())?.lock();
    sync_tray_lock_label(&state.lock_menu, st.unlocked);
    let _ = app_handle.emit("vault-data-updated", ());
    Ok(st)
}

#[tauri::command]
fn list_vault_items(state: State<VaultAppState>) -> Result<Vec<VaultItemMeta>, String> {
    state.core.list_vault_meta()
}

#[tauri::command]
fn reveal_vault_item(state: State<VaultAppState>, id: String) -> Result<VaultRecord, String> {
    let rec = state
        .core
        .vault
        .lock()
        .map_err(|e| e.to_string())?
        .reveal_record(&id)?;
    state
        .mcp_ctx
        .audit_logger
        .append(&mcp::policy::SecurityAuditEvent {
            timestamp: now_iso(),
            actor_id: "local-owner".into(),
            client_id: "desktop-ui".into(),
            client_origin: "desktop".into(),
            role: "admin".into(),
            event: "vault.secret.reveal".into(),
            tool: "ui_reveal_secret".into(),
            domain: "vault".into(),
            action: "read".into(),
            outcome: "allowed".into(),
            reason: None,
            resource_type: Some("vault_item".into()),
            resource_id: Some(id),
        });
    Ok(rec)
}

#[tauri::command]
fn save_vault_item(
    app_handle: AppHandle,
    state: State<VaultAppState>,
    record: VaultRecord,
) -> Result<VaultItemMeta, String> {
    let meta = state.core.upsert_vault_item(record, false)?;
    let _ = app_handle.emit("vault-data-updated", ());
    Ok(meta)
}

#[tauri::command]
fn delete_vault_item_cmd(
    app_handle: AppHandle,
    state: State<VaultAppState>,
    id: String,
) -> Result<bool, String> {
    let deleted = state.core.delete_vault_item(&id, false)?;
    let _ = app_handle.emit("vault-data-updated", ());
    Ok(deleted)
}

// --- Isolated MCP Admin Control Plane Commands (Desktop UI Only — Never in MCP!) ---

#[tauri::command]
fn get_mcp_admin_snapshot(state: State<VaultAppState>) -> McpAdminSnapshot {
    let policy = state.mcp_ctx.policy_store.load();
    let clients = state.mcp_ctx.client_store.list();
    let audit_events = state.mcp_ctx.audit_logger.recent(80);
    let registered_tools = state
        .mcp_ctx
        .registry
        .all()
        .iter()
        .map(|t| McpAdminToolRow {
            name: t.name.to_string(),
            title: t.title.to_string(),
            description: t.description.to_string(),
            domain: t.domain.as_str().to_string(),
            action: t.action.as_str().to_string(),
            risk: t.risk.as_str().to_string(),
            supports_dry_run: t.supports_dry_run,
            composable: t.composable,
            enabled: !policy.disabled_tools.contains(t.name),
        })
        .collect();

    McpAdminSnapshot {
        endpoint: format!("{MCP_BASE_URL}/api/mcp"),
        policy,
        clients,
        audit_events,
        registered_tools,
    }
}

#[tauri::command]
fn update_mcp_policy(
    app_handle: AppHandle,
    state: State<VaultAppState>,
    policy: PolicyConfig,
) -> Result<PolicyConfig, String> {
    let saved = state.mcp_ctx.policy_store.save(policy)?;
    state.mcp_ctx.policy_store.invalidate_cache();
    state.mcp_ctx.audit_logger.append(&SecurityAuditEvent {
        timestamp: now_iso(),
        actor_id: "local-owner".into(),
        client_id: "desktop-ui".into(),
        client_origin: "desktop".into(),
        role: "admin".into(),
        event: "mcp.policy.update".into(),
        tool: "admin_policy_control_plane".into(),
        domain: "mcp".into(),
        action: "upsert".into(),
        outcome: "allowed".into(),
        reason: Some("Updated MCP policy via isolated desktop control plane".into()),
        resource_type: Some("mcp_policy".into()),
        resource_id: None,
    });
    let _ = app_handle.emit("vault-data-updated", ());
    Ok(saved)
}

#[tauri::command]
fn issue_mcp_client_token(
    app_handle: AppHandle,
    state: State<VaultAppState>,
    name: String,
    client_origin: String,
    role: PlatformRole,
) -> Result<IssuedClientToken, String> {
    let issued = state
        .mcp_ctx
        .client_store
        .issue_token(&name, &client_origin, role)?;
    state.mcp_ctx.audit_logger.append(&SecurityAuditEvent {
        timestamp: now_iso(),
        actor_id: "local-owner".into(),
        client_id: "desktop-ui".into(),
        client_origin: "desktop".into(),
        role: "admin".into(),
        event: "mcp.client.issue".into(),
        tool: "admin_issue_token".into(),
        domain: "mcp".into(),
        action: "upsert".into(),
        outcome: "allowed".into(),
        reason: Some(format!("Issued token for origin {}", issued.client.client_origin)),
        resource_type: Some("mcp_client".into()),
        resource_id: Some(issued.client.id.clone()),
    });
    let _ = app_handle.emit("vault-data-updated", ());
    Ok(issued)
}

#[tauri::command]
fn revoke_mcp_client_token(
    app_handle: AppHandle,
    state: State<VaultAppState>,
    client_id: String,
) -> Result<bool, String> {
    let ok = state.mcp_ctx.client_store.revoke(&client_id)?;
    if ok {
        state.mcp_ctx.audit_logger.append(&SecurityAuditEvent {
            timestamp: now_iso(),
            actor_id: "local-owner".into(),
            client_id: "desktop-ui".into(),
            client_origin: "desktop".into(),
            role: "admin".into(),
            event: "mcp.client.revoke".into(),
            tool: "admin_revoke_token".into(),
            domain: "mcp".into(),
            action: "delete".into(),
            outcome: "allowed".into(),
            reason: Some("Revoked client token".into()),
            resource_type: Some("mcp_client".into()),
            resource_id: Some(client_id),
        });
    }
    let _ = app_handle.emit("vault-data-updated", ());
    Ok(ok)
}

fn run_headless_daemon() {
    let core = DomainCore::new();
    let mcp_ctx = McpServerContext::new(Arc::clone(&core), None);
    println!(
        "[barao-vault] Modo Headless ativo (zero WebView/Chromium) em {MCP_BASE_URL}/api/mcp"
    );
    start_mcp_http_server(mcp_ctx);
    loop {
        std::thread::park();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    if std::env::args().any(|a| a == "--headless") {
        run_headless_daemon();
        return;
    }

    let core = DomainCore::new();
    let lock_menu_handle: Arc<Mutex<Option<MenuItem<Wry>>>> = Arc::new(Mutex::new(None));

    let core_for_tray = Arc::clone(&core);
    let lock_menu_for_setup = Arc::clone(&lock_menu_handle);

    let emitter_holder: Arc<Mutex<Option<AppHandle>>> = Arc::new(Mutex::new(None));
    let emitter_for_cb = Arc::clone(&emitter_holder);
    let on_mutation: Arc<dyn Fn() + Send + Sync> = Arc::new(move || {
        if let Ok(guard) = emitter_for_cb.lock() {
            if let Some(ref handle) = *guard {
                let _ = handle.emit("vault-data-updated", ());
            }
        }
    });

    let mcp_ctx = McpServerContext::new(Arc::clone(&core), Some(on_mutation));
    let mcp_ctx_for_server = mcp_ctx.clone();

    let app_state = VaultAppState {
        core: Arc::clone(&core),
        mcp_ctx,
        lock_menu: Arc::clone(&lock_menu_handle),
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(app_state)
        .setup(move |app| {
            if let Ok(mut g) = emitter_holder.lock() {
                *g = Some(app.handle().clone());
            }

            let show_i =
                MenuItem::with_id(app, "show", "Abrir Barão Vault", true, None::<&str>)?;
            let probe_i = MenuItem::with_id(
                app,
                "probe",
                "Testar Latência das VPS Agora",
                true,
                None::<&str>,
            )?;
            let lock_i = MenuItem::with_id(
                app,
                "lock",
                vault_tray_label(false),
                true,
                None::<&str>,
            )?;
            if let Ok(mut g) = lock_menu_for_setup.lock() {
                *g = Some(lock_i.clone());
            }
            let quit_i =
                MenuItem::with_id(app, "quit", "Sair do Barão Vault", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_i, &probe_i, &lock_i, &quit_i])?;

            #[cfg(target_os = "macos")]
            let icon = Some(tauri::include_image!("icons/tray-icon.png"));
            #[cfg(not(target_os = "macos"))]
            let icon = app.default_window_icon().cloned();

            let core_menu = Arc::clone(&core_for_tray);
            let lock_menu_cb = Arc::clone(&lock_menu_for_setup);

            let mut tray = TrayIconBuilder::new()
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(move |app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                    "probe" => {
                        let c = Arc::clone(&core_menu);
                        let h = app.clone();
                        std::thread::spawn(move || {
                            c.probe_all_hosts(false);
                            let _ = h.emit("vault-data-updated", ());
                        });
                    }
                    "lock" => {
                        if let Ok(mut v) = core_menu.vault.lock() {
                            v.lock();
                        }
                        sync_tray_lock_label(&lock_menu_cb, false);
                        let _ = app.emit("vault-data-updated", ());
                    }
                    "quit" => {
                        if let Ok(mut v) = core_menu.vault.lock() {
                            v.lock();
                        }
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(win) = app.get_webview_window("main") {
                            if win.is_visible().unwrap_or(false) {
                                let _ = win.hide();
                            } else {
                                let _ = win.show();
                                let _ = win.set_focus();
                            }
                        }
                    }
                });

            if let Some(ic) = icon {
                tray = tray.icon(ic);
            }
            #[cfg(target_os = "macos")]
            {
                tray = tray.icon_as_template(true);
            }
            let _ = tray.build(app)?;

            start_mcp_http_server(mcp_ctx_for_server);

            // Background auto-healthcheck loop: verifies TCP/SSH reachability automatically on startup and every 45s
            let bg_core = Arc::clone(&core_for_tray);
            let bg_app = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(2));
                loop {
                    let results = bg_core.probe_all_hosts(false);
                    if !results.is_empty() {
                        let _ = bg_app.emit("vault-data-updated", ());
                    }
                    std::thread::sleep(std::time::Duration::from_secs(45));
                }
            });

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let _ = window.hide();
                api.prevent_close();
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_dashboard_snapshot,
            inspect_ssh_environment,
            save_infra_asset,
            delete_infra_asset,
            import_ssh_hosts,
            probe_single_host,
            probe_all_hosts_cmd,
            open_asset_ssh_terminal,
            kill_ssh_connection,
            save_app_settings,
            manage_organization_cmd,
            manage_provider_cmd,
            fix_ssh_key_perms_cmd,
            open_external_link,
            initialize_vault,
            unlock_vault,
            unlock_vault_keychain,
            remove_vault_keychain,
            lock_vault,
            list_vault_items,
            reveal_vault_item,
            save_vault_item,
            delete_vault_item_cmd,
            get_mcp_admin_snapshot,
            update_mcp_policy,
            issue_mcp_client_token,
            revoke_mcp_client_token
        ])
        .run(tauri::generate_context!())
        .expect("Erro ao iniciar Barão Vault");
}

use crate::models::{
    now_iso, ActiveSshConnection, HostPingResult, InfraAsset, LocalSshKey, SshConfigHost,
};
use crate::storage::{collapse_tilde, expand_tilde, home_dir};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Read;
use std::net::{TcpStream, ToSocketAddrs};
use std::path::Path;
use std::process::Command;
use std::time::{Duration, Instant};

pub fn ssh_dir() -> std::path::PathBuf {
    home_dir().join(".ssh")
}

pub fn count_known_hosts() -> usize {
    let path = ssh_dir().join("known_hosts");
    let Ok(raw) = fs::read_to_string(path) else {
        return 0;
    };
    raw.lines()
        .map(str::trim)
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
        .count()
}

pub fn parse_ssh_config_text(raw: &str, existing_assets: &[InfraAsset]) -> Vec<SshConfigHost> {
    #[derive(Default)]
    struct Draft {
        aliases: Vec<String>,
        host_name: String,
        user: String,
        port: u16,
        identity_file: String,
    }

    let mut drafts: Vec<Draft> = Vec::new();
    let mut current: Option<Draft> = None;

    for line in raw.lines() {
        let clean = line.split('#').next().unwrap_or("").trim();
        if clean.is_empty() {
            continue;
        }
        let mut parts = clean.splitn(2, |c: char| c.is_whitespace() || c == '=');
        let Some(key_raw) = parts.next() else {
            continue;
        };
        let val = parts.next().unwrap_or("").trim().trim_matches('"');
        if val.is_empty() {
            continue;
        }
        let key = key_raw.trim().to_lowercase();

        if key == "host" {
            if let Some(prev) = current.take() {
                drafts.push(prev);
            }
            let aliases: Vec<String> = val
                .split_whitespace()
                .filter(|a| !a.contains('*') && !a.contains('?') && !a.starts_with('!'))
                .map(|a| a.to_string())
                .collect();
            if !aliases.is_empty() {
                current = Some(Draft {
                    aliases,
                    port: 22,
                    ..Default::default()
                });
            }
        } else if let Some(ref mut d) = current {
            match key.as_str() {
                "hostname" => d.host_name = val.to_string(),
                "user" => d.user = val.to_string(),
                "port" => {
                    if let Ok(p) = val.parse::<u16>() {
                        d.port = p;
                    }
                }
                "identityfile" => {
                    if d.identity_file.is_empty() {
                        d.identity_file = val.to_string();
                    }
                }
                _ => {}
            }
        }
    }
    if let Some(last) = current {
        drafts.push(last);
    }

    let mut out = Vec::new();
    for d in drafts {
        for alias in d.aliases {
            let effective_host = if d.host_name.is_empty() {
                alias.clone()
            } else {
                d.host_name.clone()
            };
            let already_imported = existing_assets.iter().any(|a| {
                a.host.eq_ignore_ascii_case(&effective_host)
                    || a.host.eq_ignore_ascii_case(&alias)
                    || a.name.eq_ignore_ascii_case(&alias)
            });
            out.push(SshConfigHost {
                alias,
                host_name: effective_host,
                user: d.user.clone(),
                port: if d.port == 0 { 22 } else { d.port },
                identity_file: d.identity_file.clone(),
                already_imported,
            });
        }
    }
    out
}

pub fn read_local_ssh_config(existing_assets: &[InfraAsset]) -> Vec<SshConfigHost> {
    let cfg_path = ssh_dir().join("config");
    let Ok(raw) = fs::read_to_string(cfg_path) else {
        return Vec::new();
    };
    parse_ssh_config_text(&raw, existing_assets)
}

fn loaded_agent_fingerprints() -> HashSet<String> {
    let mut set = HashSet::new();
    if let Ok(out) = Command::new("ssh-add").arg("-l").output() {
        if out.status.success() {
            let text = String::from_utf8_lossy(&out.stdout);
            for line in text.lines() {
                for token in line.split_whitespace() {
                    if token.starts_with("SHA256:") || token.starts_with("MD5:") {
                        set.insert(token.to_string());
                    }
                }
            }
        }
    }
    set
}

fn parse_keygen_fingerprint(path: &Path) -> (Option<u32>, String, String, String) {
    if let Ok(out) = Command::new("ssh-keygen").args(["-lf"]).arg(path).output() {
        if out.status.success() {
            let line = String::from_utf8_lossy(&out.stdout)
                .lines()
                .next()
                .unwrap_or("")
                .trim()
                .to_string();
            // Format: "256 SHA256:xxxx comment (ED25519)"
            let algo = line
                .rsplit_once('(')
                .and_then(|(_, r)| r.strip_suffix(')'))
                .unwrap_or("SSH")
                .to_string();
            let without_algo = line
                .rsplit_once('(')
                .map(|(l, _)| l.trim())
                .unwrap_or(&line);
            let mut parts = without_algo.splitn(3, char::is_whitespace);
            let bits = parts.next().and_then(|b| b.parse::<u32>().ok());
            let fp = parts.next().unwrap_or("").to_string();
            let comment = parts.next().unwrap_or("").trim().to_string();
            return (bits, fp, comment, algo);
        }
    }
    (None, String::new(), String::new(), "SSH".to_string())
}

fn is_ignored_ssh_filename(name: &str) -> bool {
    let lower = name.to_lowercase();
    lower.starts_with('.')
        || lower == "config"
        || lower.starts_with("known_hosts")
        || lower.starts_with("authorized_keys")
        || lower.ends_with(".pub")
        || lower.ends_with(".old")
        || lower.ends_with(".bak")
        || lower.ends_with(".pem.bak")
        || lower.contains("agent")
}

pub fn scan_local_ssh_keys(
    assets: &[InfraAsset],
    config_hosts: &[SshConfigHost],
) -> Vec<LocalSshKey> {
    let dir = ssh_dir();
    let Ok(entries) = fs::read_dir(&dir) else {
        return Vec::new();
    };

    let agent_fps = loaded_agent_fingerprints();
    let mut keys = Vec::new();

    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if is_ignored_ssh_filename(name) {
            continue;
        }

        let pub_candidate = dir.join(format!("{name}.pub"));
        let has_pub = pub_candidate.is_file();
        let looks_like_key = has_pub
            || name.starts_with("id_")
            || name.ends_with(".pem")
            || name.ends_with("_key")
            || name.contains("ed25519")
            || name.contains("rsa")
            || name.contains("ecdsa");
        if !looks_like_key {
            continue;
        }

        #[cfg(unix)]
        let (permissions_octal, permissions_secure) = {
            use std::os::unix::fs::PermissionsExt;
            let mode = entry
                .metadata()
                .map(|m| m.permissions().mode() & 0o777)
                .unwrap_or(0);
            let secure = (mode & 0o077) == 0;
            (format!("{mode:04o}"), secure)
        };
        #[cfg(not(unix))]
        let (permissions_octal, permissions_secure) = ("0600".to_string(), true);

        let inspect_target = if has_pub { &pub_candidate } else { &path };
        let (bits, fingerprint, comment, algorithm) = parse_keygen_fingerprint(inspect_target);

        let public_key = if has_pub {
            fs::read_to_string(&pub_candidate)
                .unwrap_or_default()
                .trim()
                .to_string()
        } else {
            String::new()
        };

        let private_tilde = collapse_tilde(&path);
        let public_tilde = if has_pub {
            Some(collapse_tilde(&pub_candidate))
        } else {
            None
        };

        let key_filename = path.file_name().and_then(|n| n.to_str()).unwrap_or("");

        let used_by_config_hosts: Vec<String> = config_hosts
            .iter()
            .filter(|h| {
                if h.identity_file.is_empty() {
                    return false;
                }
                let expanded = expand_tilde(&h.identity_file);
                expanded == path
                    || expanded
                        .file_name()
                        .and_then(|n| n.to_str())
                        .map(|n| n == key_filename)
                        .unwrap_or(false)
            })
            .map(|h| h.alias.clone())
            .collect();

        let used_by_assets: Vec<String> = assets
            .iter()
            .filter(|a| {
                if a.ssh_key_path.trim().is_empty() {
                    return false;
                }
                let expanded = expand_tilde(&a.ssh_key_path);
                expanded == path
                    || expanded
                        .file_name()
                        .and_then(|n| n.to_str())
                        .map(|n| n == key_filename)
                        .unwrap_or(false)
            })
            .map(|a| a.name.clone())
            .collect();

        let loaded_in_agent = !fingerprint.is_empty() && agent_fps.contains(&fingerprint);

        keys.push(LocalSshKey {
            name: name.to_string(),
            private_path: private_tilde,
            public_path: public_tilde,
            algorithm,
            bits,
            fingerprint,
            comment,
            public_key,
            permissions_octal,
            permissions_secure,
            loaded_in_agent,
            used_by_config_hosts,
            used_by_assets,
        });
    }

    keys.sort_by(|a, b| a.name.cmp(&b.name));
    keys
}

pub fn parse_ssh_command_details(cmd: &str) -> (String, Vec<String>, String) {
    let tokens: Vec<&str> = cmd.split_whitespace().collect();
    let mut tunnels = Vec::new();
    let mut target_host = String::new();
    let bin_name = tokens
        .first()
        .and_then(|b| Path::new(b).file_name())
        .and_then(|s| s.to_str())
        .unwrap_or("ssh")
        .to_lowercase();

    let flags_with_arg = [
        "-b", "-c", "-D", "-E", "-e", "-F", "-I", "-i", "-J", "-L", "-l", "-m", "-O", "-o", "-p",
        "-Q", "-R", "-S", "-W", "-w",
    ];

    let mut i = 1;
    while i < tokens.len() {
        let tk = tokens[i];
        if matches!(tk, "-L" | "-R" | "-D") {
            if let Some(spec) = tokens.get(i + 1) {
                tunnels.push(format!("{tk} {spec}"));
                i += 2;
                continue;
            }
        } else if tk.starts_with("-L") || tk.starts_with("-R") || tk.starts_with("-D") {
            tunnels.push(tk.to_string());
            i += 1;
            continue;
        } else if flags_with_arg.contains(&tk) {
            i += 2;
            continue;
        } else if tk.starts_with('-') {
            i += 1;
            continue;
        } else if target_host.is_empty() {
            target_host = tk.to_string();
        }
        i += 1;
    }

    let kind = if bin_name.contains("sftp") || bin_name.contains("scp") {
        "sftp_scp"
    } else if !tunnels.is_empty() {
        "tunnel"
    } else {
        "interactive"
    };

    (target_host, tunnels, kind.to_string())
}

pub fn scan_active_ssh_connections(assets: &[InfraAsset]) -> Vec<ActiveSshConnection> {
    let mut remote_by_pid: HashMap<u32, String> = HashMap::new();

    #[cfg(any(target_os = "macos", target_os = "linux"))]
    {
        if let Ok(out) = Command::new("lsof")
            .args(["-iTCP", "-n", "-P", "-a", "-c", "ssh", "-F", "pn"])
            .output()
        {
            let text = String::from_utf8_lossy(&out.stdout);
            let mut cur_pid: Option<u32> = None;
            for line in text.lines() {
                if let Some(rest) = line.strip_prefix('p') {
                    cur_pid = rest.trim().parse::<u32>().ok();
                } else if let Some(rest) = line.strip_prefix('n') {
                    if let Some(pid) = cur_pid {
                        if rest.contains("->") {
                            let remote = rest.split("->").nth(1).unwrap_or(rest).trim().to_string();
                            remote_by_pid.insert(pid, remote);
                        } else {
                            remote_by_pid.entry(pid).or_insert_with(|| rest.trim().to_string());
                        }
                    }
                }
            }
        }
    }

    let mut list = Vec::new();

    #[cfg(any(target_os = "macos", target_os = "linux"))]
    {
        if let Ok(out) = Command::new("ps")
            .args(["-axo", "pid=,comm=,command="])
            .output()
        {
            let text = String::from_utf8_lossy(&out.stdout);
            for line in text.lines() {
                let trimmed = line.trim_start();
                let Some((pid_s, rest)) = trimmed.split_once(char::is_whitespace) else {
                    continue;
                };
                let Ok(pid) = pid_s.trim().parse::<u32>() else {
                    continue;
                };
                let rest = rest.trim_start();
                let Some((comm_raw, cmd_raw)) = rest.split_once(char::is_whitespace) else {
                    continue;
                };
                let proc_base = Path::new(comm_raw.trim())
                    .file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or(comm_raw.trim());
                if !matches!(
                    proc_base,
                    "ssh" | "autossh" | "sftp" | "scp" | "mosh-client"
                ) {
                    continue;
                }
                let cmd_line = cmd_raw.trim().to_string();
                let (target_host, tunnels, kind) = parse_ssh_command_details(&cmd_line);
                if target_host.is_empty() && tunnels.is_empty() && !remote_by_pid.contains_key(&pid)
                {
                    continue;
                }

                let remote_endpoint = remote_by_pid.remove(&pid).unwrap_or_default();
                let host_only = target_host
                    .rsplit('@')
                    .next()
                    .unwrap_or(&target_host)
                    .split(':')
                    .next()
                    .unwrap_or("");
                let remote_ip = remote_endpoint.split(':').next().unwrap_or("");

                let matched = assets.iter().find(|a| {
                    let ah = a.host.trim();
                    !ah.is_empty()
                        && (ah.eq_ignore_ascii_case(host_only)
                            || (!remote_ip.is_empty() && ah.eq_ignore_ascii_case(remote_ip)))
                });

                list.push(ActiveSshConnection {
                    pid,
                    process_name: proc_base.to_string(),
                    command_line: cmd_line,
                    target_host,
                    remote_endpoint,
                    tunnels,
                    kind,
                    matched_asset_id: matched.map(|a| a.id.clone()),
                    matched_asset_name: matched.map(|a| a.name.clone()),
                });
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        let mut ssh_pids: HashMap<u32, String> = HashMap::new();
        if let Ok(out) = Command::new("tasklist").args(["/FO", "CSV", "/NH"]).output() {
            let text = String::from_utf8_lossy(&out.stdout);
            for line in text.lines() {
                let cols: Vec<&str> = line.split(',').map(|c| c.trim_matches('"')).collect();
                if cols.len() >= 2 {
                    let proc_lower = cols[0].to_lowercase();
                    if matches!(proc_lower.as_str(), "ssh.exe" | "sftp.exe" | "scp.exe") {
                        if let Ok(pid) = cols[1].parse::<u32>() {
                            ssh_pids.insert(pid, cols[0].to_string());
                        }
                    }
                }
            }
        }
        if !ssh_pids.is_empty() {
            if let Ok(out) = Command::new("netstat").args(["-ano"]).output() {
                let text = String::from_utf8_lossy(&out.stdout);
                for line in text.lines() {
                    if !line.contains("ESTABLISHED") {
                        continue;
                    }
                    let parts: Vec<&str> = line.split_whitespace().collect();
                    if parts.len() >= 5 {
                        if let Ok(pid) = parts[4].parse::<u32>() {
                            if let Some(proc_name) = ssh_pids.get(&pid) {
                                let remote = parts[2].to_string();
                                let remote_ip = remote.split(':').next().unwrap_or("");
                                let matched = assets.iter().find(|a| {
                                    !a.host.trim().is_empty()
                                        && a.host.trim().eq_ignore_ascii_case(remote_ip)
                                });
                                list.push(ActiveSshConnection {
                                    pid,
                                    process_name: proc_name.clone(),
                                    command_line: format!("{proc_name} -> {remote}"),
                                    target_host: remote_ip.to_string(),
                                    remote_endpoint: remote,
                                    tunnels: Vec::new(),
                                    kind: "interactive".to_string(),
                                    matched_asset_id: matched.map(|a| a.id.clone()),
                                    matched_asset_name: matched.map(|a| a.name.clone()),
                                });
                            }
                        }
                    }
                }
            }
        }
    }

    list.sort_by_key(|c| c.pid);
    list
}

pub fn terminate_ssh_pid(pid: u32) -> Result<(), String> {
    if pid == 0 {
        return Err("PID inválido.".into());
    }
    #[cfg(unix)]
    {
        let out = Command::new("ps")
            .args(["-p", &pid.to_string(), "-o", "comm="])
            .output()
            .map_err(|e| e.to_string())?;
        let comm = String::from_utf8_lossy(&out.stdout).trim().to_string();
        let base = Path::new(&comm)
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or(&comm);
        if !matches!(base, "ssh" | "autossh" | "sftp" | "scp" | "mosh-client") {
            return Err("Por segurança, apenas sessões SSH/SFTP/túneis podem ser encerradas por aqui.".into());
        }
        let status = Command::new("kill")
            .args(["-TERM", &pid.to_string()])
            .status()
            .map_err(|e| e.to_string())?;
        if !status.success() {
            return Err(format!("Não foi possível encerrar a sessão SSH (PID {pid})."));
        }
    }
    #[cfg(target_os = "windows")]
    {
        let status = Command::new("taskkill")
            .args(["/PID", &pid.to_string(), "/F"])
            .status()
            .map_err(|e| e.to_string())?;
        if !status.success() {
            return Err(format!("Não foi possível encerrar a sessão SSH (PID {pid})."));
        }
    }
    Ok(())
}

fn parse_url_host_port(raw_url: &str) -> Option<(String, u16)> {
    let trimmed = raw_url.trim();
    let (default_port, rest) = if let Some(r) = trimmed.strip_prefix("https://") {
        (443u16, r)
    } else if let Some(r) = trimmed.strip_prefix("http://") {
        (80u16, r)
    } else {
        return None;
    };
    let authority = rest.split('/').next()?.split('?').next()?;
    let host_port = authority.rsplit('@').next().unwrap_or(authority);
    if let Some((h, p_str)) = host_port.rsplit_once(':') {
        if let Ok(p) = p_str.parse::<u16>() {
            return Some((h.to_string(), p));
        }
    }
    if host_port.is_empty() {
        None
    } else {
        Some((host_port.to_string(), default_port))
    }
}

fn run_batch_ssh_auth_check(asset: &InfraAsset) -> (String, Option<String>, Option<String>) {
    let host = asset.host.trim();
    if host.is_empty() || host.starts_with('-') || host.chars().any(char::is_whitespace) {
        return ("untested".into(), None, Some("Host inválido.".into()));
    }
    let mut cmd = Command::new("ssh");
    cmd.args([
        "-o",
        "BatchMode=yes",
        "-o",
        "ConnectTimeout=5",
        "-o",
        "StrictHostKeyChecking=accept-new",
    ]);
    if !asset.ssh_key_path.trim().is_empty() {
        let expanded = expand_tilde(asset.ssh_key_path.trim());
        cmd.arg("-i").arg(expanded);
    }
    if asset.ssh_port > 0 && asset.ssh_port != 22 {
        cmd.arg("-p").arg(asset.ssh_port.to_string());
    }
    let target = if asset.ssh_user.trim().is_empty() {
        host.to_string()
    } else {
        format!("{}@{host}", asset.ssh_user.trim())
    };
    cmd.arg(&target).arg("uname -sr");

    match cmd.output() {
        Ok(out) if out.status.success() => {
            let info = String::from_utf8_lossy(&out.stdout)
                .lines()
                .next()
                .unwrap_or("SSH OK")
                .trim()
                .to_string();
            (
                "ssh_auth_ok".into(),
                Some(if info.is_empty() { "SSH OK".into() } else { info }),
                None,
            )
        }
        Ok(out) => {
            let stderr = String::from_utf8_lossy(&out.stderr)
                .lines()
                .last()
                .unwrap_or("Autenticação recusada ou exige senha interativa.")
                .trim()
                .to_string();
            ("ssh_auth_failed".into(), None, Some(stderr))
        }
        Err(e) => ("ssh_auth_failed".into(), None, Some(e.to_string())),
    }
}

pub fn verify_asset_connection(
    asset: &InfraAsset,
    check_ssh_auth: bool,
    timeout_ms: u64,
) -> HostPingResult {
    let has_ssh_host = !asset.host.trim().is_empty();
    let (clean_host, target_port, is_web_fallback) = if has_ssh_host {
        (
            asset.host.trim().to_string(),
            if asset.ssh_port == 0 { 22 } else { asset.ssh_port },
            false,
        )
    } else if let Some((wh, wp)) = parse_url_host_port(&asset.panel_url) {
        (wh, wp, true)
    } else {
        return HostPingResult {
            asset_id: asset.id.clone(),
            host: String::new(),
            port: 0,
            online: false,
            latency_ms: None,
            ssh_banner: None,
            auth_status: "untested".into(),
            remote_info: None,
            checked_at: now_iso(),
            error: Some("Sem IP/Host ou URL configurados.".into()),
        };
    };

    let start = Instant::now();
    let addr_spec = format!("{clean_host}:{target_port}");
    let Ok(mut addrs) = addr_spec.to_socket_addrs() else {
        return HostPingResult {
            asset_id: asset.id.clone(),
            host: clean_host,
            port: target_port,
            online: false,
            latency_ms: None,
            ssh_banner: None,
            auth_status: "offline".into(),
            remote_info: None,
            checked_at: now_iso(),
            error: Some("Falha na resolução DNS.".into()),
        };
    };

    let Some(first_addr) = addrs.next() else {
        return HostPingResult {
            asset_id: asset.id.clone(),
            host: clean_host,
            port: target_port,
            online: false,
            latency_ms: None,
            ssh_banner: None,
            auth_status: "offline".into(),
            remote_info: None,
            checked_at: now_iso(),
            error: Some("Nenhum IP resolvido.".into()),
        };
    };

    match TcpStream::connect_timeout(&first_addr, Duration::from_millis(timeout_ms)) {
        Ok(mut stream) => {
            let latency_ms = start.elapsed().as_millis() as u64;
            let mut ssh_banner = None;
            if !is_web_fallback {
                let _ = stream.set_read_timeout(Some(Duration::from_millis(450)));
                let mut buf = [0u8; 128];
                if let Ok(n) = stream.read(&mut buf) {
                    if n > 0 {
                        let line = String::from_utf8_lossy(&buf[..n])
                            .lines()
                            .next()
                            .unwrap_or("")
                            .trim()
                            .to_string();
                        if line.starts_with("SSH-") {
                            ssh_banner = Some(line);
                        }
                    }
                }
            }
            drop(stream);

            let (auth_status, remote_info, auth_err) = if is_web_fallback {
                ("web_ok".to_string(), Some(format!("TCP :{target_port} OK")), None)
            } else if check_ssh_auth {
                run_batch_ssh_auth_check(asset)
            } else {
                ("untested".to_string(), None, None)
            };

            HostPingResult {
                asset_id: asset.id.clone(),
                host: clean_host,
                port: target_port,
                online: true,
                latency_ms: Some(latency_ms),
                ssh_banner,
                auth_status,
                remote_info,
                checked_at: now_iso(),
                error: auth_err,
            }
        }
        Err(e) => HostPingResult {
            asset_id: asset.id.clone(),
            host: clean_host,
            port: target_port,
            online: false,
            latency_ms: None,
            ssh_banner: None,
            auth_status: "offline".into(),
            remote_info: None,
            checked_at: now_iso(),
            error: Some(e.to_string()),
        },
    }
}

pub fn probe_host_tcp(asset_id: &str, host: &str, port: u16, timeout_ms: u64) -> HostPingResult {
    let dummy = InfraAsset {
        id: asset_id.to_string(),
        name: asset_id.to_string(),
        kind: "vps".into(),
        organization: "Colibri".into(),
        provider: String::new(),
        environment: "prod".into(),
        group: String::new(),
        tags: Vec::new(),
        host: host.to_string(),
        ssh_port: port,
        ssh_user: String::new(),
        ssh_key_path: String::new(),
        panel_url: String::new(),
        region: String::new(),
        specs: String::new(),
        cost_amount: 0.0,
        cost_currency: "BRL".into(),
        billing_cycle: "monthly".into(),
        next_renewal: String::new(),
        notes: String::new(),
        created_at: String::new(),
        updated_at: String::new(),
    };
    verify_asset_connection(&dummy, false, timeout_ms)
}

fn posix_quote(arg: &str) -> String {
    format!("'{}'", arg.replace('\'', "'\\''"))
}

pub fn build_safe_ssh_shell_command(asset: &InfraAsset) -> Result<String, String> {
    let host = asset.host.trim();
    if host.is_empty() {
        return Err("Este item não possui Host/IP configurado para SSH.".into());
    }
    if host.starts_with('-') || host.chars().any(char::is_whitespace) {
        return Err("Host/IP contém formato inválido para SSH.".into());
    }

    let mut parts = vec!["ssh".to_string()];
    if !asset.ssh_key_path.trim().is_empty() {
        let expanded = expand_tilde(asset.ssh_key_path.trim());
        parts.push("-i".to_string());
        parts.push(posix_quote(&expanded.to_string_lossy()));
    }
    if asset.ssh_port > 0 && asset.ssh_port != 22 {
        parts.push("-p".to_string());
        parts.push(asset.ssh_port.to_string());
    }
    let target = if asset.ssh_user.trim().is_empty() {
        host.to_string()
    } else {
        format!("{}@{host}", asset.ssh_user.trim())
    };
    parts.push(posix_quote(&target));
    Ok(parts.join(" "))
}

pub fn open_ssh_in_terminal(asset: &InfraAsset, preferred_terminal: &str) -> Result<String, String> {
    let cmd = build_safe_ssh_shell_command(asset)?;
    #[cfg(target_os = "macos")]
    {
        let escaped_for_applescript = cmd.replace('\\', "\\\\").replace('"', "\\\"");
        let script = if preferred_terminal.eq_ignore_ascii_case("iTerm") {
            format!(
                "tell application \"iTerm\"\nactivate\nif (count of windows) = 0 then\ncreate window with default profile\nend if\ntell current window\ncreate tab with default profile\ntell current session\nwrite text \"{escaped_for_applescript}\"\nend tell\nend tell\nend tell"
            )
        } else {
            format!(
                "tell application \"Terminal\"\nactivate\ndo script \"{escaped_for_applescript}\"\nend tell"
            )
        };
        let status = Command::new("osascript")
            .args(["-e", &script])
            .status()
            .map_err(|e| format!("Falha ao abrir Terminal no macOS: {e}"))?;
        if !status.success() {
            return Err("Não foi possível iniciar sessão SSH no aplicativo de Terminal.".into());
        }
    }
    #[cfg(target_os = "linux")]
    {
        let _ = preferred_terminal;
        let shell_payload = format!("{cmd}; exec ${{SHELL:-bash}}");
        let candidates: &[(&str, &[&str])] = &[
            ("x-terminal-emulator", &["-e", "sh", "-c"]),
            ("gnome-terminal", &["--", "sh", "-c"]),
            ("konsole", &["-e", "sh", "-c"]),
            ("xfce4-terminal", &["-x", "sh", "-c"]),
            ("alacritty", &["-e", "sh", "-c"]),
            ("kitty", &["sh", "-c"]),
            ("xterm", &["-e", "sh", "-c"]),
        ];
        let mut launched = false;
        for (bin, prefix) in candidates {
            let mut c = Command::new(bin);
            c.args(*prefix).arg(&shell_payload);
            if c.spawn().is_ok() {
                launched = true;
                break;
            }
        }
        if !launched {
            return Err("Nenhum emulador de terminal compatível encontrado no Linux.".into());
        }
    }
    #[cfg(target_os = "windows")]
    {
        let _ = preferred_terminal;
        let host = asset.host.trim();
        let mut win_args = Vec::new();
        if !asset.ssh_key_path.trim().is_empty() {
            win_args.push("-i".to_string());
            win_args.push(expand_tilde(asset.ssh_key_path.trim()).to_string_lossy().to_string());
        }
        if asset.ssh_port > 0 && asset.ssh_port != 22 {
            win_args.push("-p".to_string());
            win_args.push(asset.ssh_port.to_string());
        }
        let target = if asset.ssh_user.trim().is_empty() {
            host.to_string()
        } else {
            format!("{}@{host}", asset.ssh_user.trim())
        };
        win_args.push(target);

        // Prefer Windows Terminal (wt.exe), fallback to cmd start ssh
        let wt_launched = Command::new("wt.exe")
            .arg("ssh")
            .args(&win_args)
            .spawn()
            .is_ok();
        if !wt_launched {
            Command::new("cmd")
                .args(["/C", "start", "ssh"])
                .args(&win_args)
                .spawn()
                .map_err(|e| format!("Falha ao abrir SSH no Windows: {e}"))?;
        }
    }
    Ok(cmd)
}

pub fn fix_ssh_key_permissions(private_path_raw: &str) -> Result<(), String> {
    let target = expand_tilde(private_path_raw);
    let ssh_folder = ssh_dir();
    let canon_dir = fs::canonicalize(&ssh_folder).unwrap_or(ssh_folder);
    let canon_target = fs::canonicalize(&target)
        .map_err(|_| "Arquivo de chave não encontrado.".to_string())?;
    if !canon_target.starts_with(&canon_dir) {
        return Err("Por segurança, só é permitido ajustar chaves dentro de ~/.ssh.".into());
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&canon_target, fs::Permissions::from_mode(0o600))
            .map_err(|e| format!("Não foi possível ajustar a permissão da chave: {e}"))?;
    }
    Ok(())
}

pub fn open_external_url(url: &str) -> Result<(), String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
        return Err("Apenas URLs http:// ou https:// são permitidas.".into());
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(trimmed)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "linux")]
    {
        Command::new("xdg-open")
            .arg(trimmed)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "windows")]
    {
        Command::new("cmd")
            .args(["/C", "start", "", trimmed])
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_ssh_config_and_tunnels_accurately() {
        let cfg = r#"
            Host *
              AddKeysToAgent yes

            Host hetzner-prod
              HostName 203.0.113.55
              User deploy
              Port 2222
              IdentityFile ~/.ssh/id_ed25519

            Host db-staging
              HostName 198.51.100.12
              User ubuntu
        "#;
        let hosts = parse_ssh_config_text(cfg, &[]);
        assert_eq!(hosts.len(), 2);
        assert_eq!(hosts[0].alias, "hetzner-prod");
        assert_eq!(hosts[0].host_name, "203.0.113.55");
        assert_eq!(hosts[0].port, 2222);
        assert_eq!(hosts[1].alias, "db-staging");
        assert_eq!(hosts[1].port, 22);

        let (target, tunnels, kind) =
            parse_ssh_command_details("ssh -N -L 5433:127.0.0.1:5432 -p 2222 deploy@203.0.113.55");
        assert_eq!(target, "deploy@203.0.113.55");
        assert_eq!(tunnels, vec!["-L 5433:127.0.0.1:5432"]);
        assert_eq!(kind, "tunnel");
    }
}

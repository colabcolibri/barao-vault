<p align="center">
  <img src="docs/barao-vault-cover.jpg" alt="Barão Vault — Your servers, system passwords, SSH keys, and tech costs in one place" width="100%" />
</p>

<p align="center">
  <img src="public/barao-vault-logo.png" alt="Barão Vault Logo" width="88" />
</p>

<p align="center">
  🇧🇷 <a href="README.md">Português</a> | 🇺🇸 English
</p>

<h1 align="center">Barão Vault</h1>

<p align="center">
  <strong>A native vault and command center to monitor your VPS servers, store system credentials, organize SSH keys, and track tech costs — on macOS, Windows, and Linux.</strong><br />
  Lightweight (~12 MB, zero Chromium), 100% local-first, and AI-ready via MCP with hermetically sealed secrets.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Tauri-v2-FFC131?style=flat-square&logo=tauri&logoColor=black" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Rust-Native-000000?style=flat-square&logo=rust&logoColor=white" alt="Rust" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/Crypto-AES--256--GCM-f59e0b?style=flat-square" alt="AES-256-GCM" />
  <img src="https://img.shields.io/badge/macOS_%7C_Windows_%7C_Linux-Cross--Platform-10b981?style=flat-square" alt="macOS | Windows | Linux" />
  <img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="MIT License" />
</p>

<p align="center">
  <a href="https://github.com/colabcolibri/barao-vault/releases">
    <img src="https://img.shields.io/badge/Download-GitHub%20Releases-059669?style=for-the-badge&logo=github&logoColor=white" alt="Download on GitHub Releases" />
  </a>
</p>

---

## The Scenario (and the Pain)

Builders, indie hackers, and engineers running their own apps quickly accumulate scattered infrastructure pieces:

- **VPS servers and cloud services spread across providers** (Hetzner, Hostinger, DigitalOcean, Cloudflare, Railway...), each with different IPs, SSH ports, users, and dashboards.
- **Technical credentials that don't belong in browser autofill:** `root` passwords, database URIs, API tokens, and `.env` bundles ending up buried in scattered notes.
- **Cryptic SSH keys inside `~/.ssh`:** dozens of `id_ed25519_*` files with no clear view of which key unlocks which server, whether file permissions are safe, or which SSH tunnels are still open in the background.
- **Multi-currency subscriptions:** SaaS tools in `USD`, VPS servers in `EUR`, and domains in `BRL` renewing without a unified view of monthly spend.

---

## What Barão Vault Does

- **Live Server & SSH Diagnostics:** check real TCP latency, read SSH banners, verify passwordless SSH key authentication in 1 click, and launch Terminal sessions (or web dashboards) directly from any card.
- **Encrypted Personal Vault (`AES-256-GCM`):** lock everyday system logins, database credentials, and `.env` blocks locally using `PBKDF2-HMAC-SHA256` (600,000 iterations), automatic memory wiping (`zeroize`), and 25-second auto-clearing clipboard copies.
- **1-Click Native OS Unlock:** integrates natively with **Apple Keychain** (macOS), **DPAPI** (Windows), and **Secret Service / libsecret** (Linux) — zero cloud dependency.
- **Human-Friendly SSH Keys & Live Connections:** scans `~/.ssh` safely in read-only mode (private keys never leave disk), humanizes key names, imports `~/.ssh/config` hosts in 1 click, fixes loose permissions (`chmod 0600`), and lists live SSH sessions/tunnels.
- **Multi-Currency Tech Spend & Renewals:** normalizes `BRL`, `USD`, and `EUR` costs into consolidated monthly/annual totals by project or provider and highlights upcoming renewals.
- **AI-Ready MCP Server with Zero Secret Exposure:** lets AI assistants (Antigravity, Cursor, Claude Desktop) inspect infrastructure health, update server metadata, and calculate costs — while **passwords and private keys remain hermetically blocked at the Rust layer**.
- **Instant Spotlight (`⌘K` / `Ctrl+K`) & Built-in GitHub Updater:** jump to any server, credential, key, or action instantly, and download new releases straight from the top bar.
- **Bilingual UI:** built-in **PT-BR / EN-US** toggle with 100% dictionary parity.

---

## Download & Installation

Download the native installer for your OS on **[GitHub Releases](https://github.com/colabcolibri/barao-vault/releases)**:

- **macOS (`.dmg`)**
- **Windows (`.exe` / `.msi`)**
- **Linux (`.AppImage` / `.deb`)**

> **Unsigned binary notice (macOS & Windows):**  
> As a free open-source project without paid code-signing certificates yet, your OS may show a security prompt on first launch:
> - **macOS:** right-click the app → **Open** (or *System Settings → Privacy & Security → Open Anyway*). On Apple Silicon/Sequoia, you can also clear quarantine via `xattr -cr "/Applications/Barao Vault.app"`.
> - **Windows:** on the *Windows SmartScreen* prompt, click **More info → Run anyway**.
> - **Linux:** no code-signing required; for `.AppImage`, make it executable (`chmod +x *.AppImage`) before launching.

---

## Local MCP Server & 6-Layer AI Governance (`127.0.0.1:47334`)

While Barão Vault is running (or started in the background with `--headless`), it exposes a local **Streamable HTTP MCP** endpoint at **`http://127.0.0.1:47334/api/mcp`**:

```json
{
  "mcpServers": {
    "barao-vault": {
      "url": "http://127.0.0.1:47334/api/mcp"
    }
  }
}
```

- **Hermetically sealed secrets:** no MCP tool or route can ever read, decrypt, or overwrite `secret` / `extraSecret` fields or private SSH keys. Partial metadata updates preserve encrypted payloads untouched.
- **6-layer `deny-by-default` policy engine:** global kill-switch, optional `bv_at_*` SHA-256 client tokens, roles (`viewer`, `operator`, `admin`), `domain × action` matrix, origin ceilings, and per-tool toggles.
- **Safe mutations & Zero-PII audit:** universal `dry_run: true` simulation, required `reason` trail, `confirm: true` on destructive tools, and local `mcp_audit.jsonl` logging.
- **Classic & Compact Catalog modes:** switch between full tool listing or 4 compact meta-tools (`bv_discover`, `bv_describe`, `bv_action`, `bv_execute`) to save ~80% of LLM context tokens.
- **Headless daemon mode:**
  ```bash
  "/Applications/Barao Vault.app/Contents/MacOS/barao-vault" --headless
  ```

---

## For Developers (Build from Source)

- **Node.js** `>= 20` + **pnpm**
- **Rust** (`rustc` + `cargo`)
- **Linux deps:** `libwebkit2gtk-4.1-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `patchelf`

```bash
pnpm install
pnpm test && cargo test --manifest-path src-tauri/Cargo.toml
pnpm tauri:dev     # development mode
pnpm tauri:build   # production installer
```

---

## License

**MIT** — see [LICENSE](LICENSE).

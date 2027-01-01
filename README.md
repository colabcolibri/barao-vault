<p align="center">
  <img src="docs/barao-vault-cover.jpg" alt="Barão Vault — Seus servidores, senhas de sistemas, chaves SSH e custos em um só lugar" width="100%" />
</p>

<p align="center">
  <img src="public/barao-vault-logo.png" alt="Logo Barão Vault" width="88" />
</p>

<p align="center">
  🇧🇷 Português | 🇺🇸 <a href="README.en.md">English</a>
</p>

<h1 align="center">Barão Vault</h1>

<p align="center">
  <strong>O cofre e painel nativo para acompanhar seus servidores VPS, guardar senhas de sistemas, organizar chaves SSH e controlar seus gastos de tecnologia — no macOS, Windows e Linux.</strong><br />
  Leve (~12 MB, zero Chromium), 100% local e integrado a agentes de IA via MCP com bloqueio hermético de senhas.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Tauri-v2-FFC131?style=flat-square&logo=tauri&logoColor=black" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Rust-Nativo-000000?style=flat-square&logo=rust&logoColor=white" alt="Rust" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/Crypto-AES--256--GCM-f59e0b?style=flat-square" alt="AES-256-GCM" />
  <img src="https://img.shields.io/badge/macOS_%7C_Windows_%7C_Linux-Cross--Platform-10b981?style=flat-square" alt="macOS | Windows | Linux" />
  <img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="MIT License" />
</p>

<p align="center">
  <a href="https://github.com/colabcolibri/barao-vault/releases">
    <img src="https://img.shields.io/badge/Download-GitHub%20Releases-059669?style=for-the-badge&logo=github&logoColor=white" alt="Download no GitHub Releases" />
  </a>
</p>

---

## O Cenário Real (e a Dor)

Quem constrói produtos, roda automações ou mantém infraestrutura própria acaba acumulando dezenas de pontas soltas de tecnologia:

- **VPS e servidores espalhados** entre diferentes provedores (Hetzner, Hostinger, DigitalOcean, Cloudflare, Railway...), cada um com um IP, porta, usuário e painel diferente.
- **Senhas técnicas que não moram no navegador:** acessos `root`, senhas de banco de dados, tokens de API e blocos `.env` que acabam perdidos em notas soltas ou chats antigos.
- **Chaves SSH confusas na pasta `~/.ssh`:** vários arquivos `id_ed25519_*` sem ficar claro qual chave abre qual servidor, se as permissões estão seguras ou se há túneis esquecidos abertos em segundo plano.
- **Assinaturas cobradas em várias moedas:** ferramentas em Dólar (`USD`), servidores em Euro (`EUR`) e domínios em Real (`BRL`) renovando sem visão consolidada de quanto sua estrutura realmente custa por mês.

---

## O Valor do Barão Vault

O **Barão Vault** reúne visibilidade operacional, segurança local e praticidade em um único aplicativo nativo:

- **Servidores & Diagnóstico de Conexão ao vivo:** veja quais servidores estão online com latência real em milissegundos, valide o login SSH sem senha com 1 clique e abra o Terminal (ou painel web) direto do card.
- **Cofre Pessoal Criptografado (`AES-256-GCM`):** guarde senhas de sistemas, acessos root, bancos e blocos `.env` trancados localmente com `PBKDF2-HMAC-SHA256` (600.000 iterações) e limpeza automática de memória (`zeroize`) + área de transferência temporária (25s).
- **Desbloqueio em 1 clique pelo Sistema Operacional:** integração nativa com **Apple Keychain** (macOS), **DPAPI** (Windows) e **Secret Service / libsecret** (Linux) — sem depender de nuvem externa.
- **Chaves SSH & Conexões traduzidas para humanos:** lê sua pasta `~/.ssh` em modo seguro (sem jamais copiar chaves privadas), traduz nomes técnicos, importa servidores do `~/.ssh/config` em 1 clique, corrige permissões abertas (`chmod 0600`) e mostra sessões/túneis ativos na máquina.
- **Custos & Renovações Multi-Moeda:** converte automaticamente gastos mensais e anuais em `BRL`, `USD` e `EUR`, agrupa por projeto ou provedor e avisa antes do vencimento.
- **Acesso por IA com Blindagem de Segredos (MCP):** permite que assistentes como Antigravity, Cursor ou Claude Desktop consultem status, cadastrem servidores e organizem custos — enquanto **senhas e chaves privadas permanecem hermeticamente inacessíveis para a IA**.
- **Busca Instantânea (`⌘K` / `Ctrl+K`) e Verificador de Atualizações:** encontre qualquer servidor, senha, chave ou ação em segundos e baixe novas versões direto do GitHub Releases em 1 clique.
- **Bilíngue (PT-BR / EN-US):** interface amigável e documentação completa em português e inglês.

---

## Download e Instalação

Baixe o instalador para o seu sistema operacional diretamente na aba **[Releases do GitHub](https://github.com/colabcolibri/barao-vault/releases)**:

- **macOS (`.dmg`)**
- **Windows (`.exe` / `.msi`)**
- **Linux (`.AppImage` / `.deb`)**

> **Aviso sobre assinatura digital (macOS e Windows):**  
> Como este é um projeto open source gratuito e ainda sem certificado pago de assinatura de código (Apple Developer ID / Windows Authenticode), o sistema pode exibir um aviso na primeira execução:
> - **macOS:** clique com o botão direito no app → **Abrir** (ou vá em *Ajustes do Sistema → Privacidade e Segurança → Abrir Mesmo Assim*). Em Macs com Apple Silicon/Sequoia, você também pode remover a flag de quarentena com `xattr -cr "/Applications/Barao Vault.app"`.
> - **Windows:** na tela do *Windows SmartScreen*, clique em **Mais informações → Executar assim mesmo**.
> - **Linux:** não exige assinatura de código; no `.AppImage`, apenas marque como executável (`chmod +x *.AppImage`) antes de abrir.

---

## Para Desenvolvedores (Arquitetura Técnica)

Construído com **Tauri v2 (Rust)** no backend nativo e **React 19 + Tailwind CSS v4** na interface (tipografia mínima garantida `>= 13px` e zero Chromium embutido):

```text
barao-vault/
├── .github/workflows/release.yml   # Build multiplataforma automático (macOS, Windows e Linux)
├── docs/barao-vault-cover.jpg      # Arte oficial de capa do Barão Guardião
├── public/barao-vault-logo.png     # Mascote oficial Barão Guardião
├── src/
│   ├── components/                 # Master-Detail, BentoOverview, VaultView, SshMacView, CostsView, McpGovernanceView, Spotlight (⌘K)
│   ├── hooks/useVaultData.js       # Ponte reativa com comandos Tauri e notificações Sonner
│   ├── i18n/                       # Dicionários completos com paridade verificada (pt-BR e en-US)
│   ├── utils/vaultFilters.js       # Filtros, conversão cambial, postura de segurança, humanização SSH e semver updater
│   └── App.jsx                     # Orquestrador principal + checagem de releases no GitHub
├── test/vaultFilters.test.js       # Testes automatizados (filtros, câmbio, paridade i18n, piso >=13px, sincronia de versão e updater)
└── src-tauri/
    ├── capabilities/               # Permissões nativas Tauri v2
    ├── icons/                      # Ícones multiplataforma (.icns squircle Apple HIG, .ico, tray-icon e PNGs)
    ├── tauri.conf.json             # Empacotamento e janela principal
    └── src/
        ├── models.rs               # Modelos tipados (InfraAsset, VaultRecord, VaultItemMeta, CostsSummary, SshSnapshot)
        ├── storage.rs              # Persistência atômica (0700 / 0600) em ~/.barao-vault/
        ├── crypto_vault.rs         # AES-256-GCM (ring) + PBKDF2 (600k) + zeroize + Keychain / DPAPI / Secret Service
        ├── ssh_ops.rs              # Scanner read-only de ~/.ssh, teste TCP + SSH BatchMode e lançador de terminal multiplataforma
        ├── domain_service.rs       # Regras de negócio compartilhadas entre GUI e MCP (com patch parcial sem tocar em segredos)
        ├── lib.rs                  # Comandos Tauri, Menu Bar Tray, modo --headless e monitoramento periódico
        └── mcp/
            ├── policy.rs           # Motor de governança em 6 camadas deny-by-default + tokens bv_at_* (SHA-256)
            ├── registry.rs         # Catálogo de ferramentas com suporte universal a dry_run, confirm e reason
            ├── pipeline.rs         # Pipeline de execução, rate limit, modo compacto (~80% menos contexto) e auditoria zero-PII
            └── http.rs             # Servidor HTTP / Streamable HTTP MCP em 127.0.0.1:47334
```

- **Armazenamento local seguro:** todos os dados ficam exclusivamente na máquina do usuário em `~/.barao-vault/` (`inventory.json`, `vault.enc`, `mcp_policy.json` e `mcp_audit.jsonl`) com permissões restritas (`0700`/`0600`) e escrita atômica.

---

## Servidor MCP Local & Governança para Agentes de IA

Enquanto o Barão Vault estiver aberto (ou rodando em segundo plano com `--headless`), ele expõe um servidor **Streamable HTTP MCP** local em **`http://127.0.0.1:47334/api/mcp`**:

```json
{
  "mcpServers": {
    "barao-vault": {
      "url": "http://127.0.0.1:47334/api/mcp"
    }
  }
}
```

### Blindagem de 6 Camadas & Proteção de Segredos

1. **Segredos hermeticamente isolados:** não existe nenhuma rota ou ferramenta MCP capaz de ler, descriptografar ou sobrescrever os campos `secret` / `extraSecret` do cofre ou chaves privadas SSH. A IA pode organizar títulos, URLs, usuários, vínculos de servidores e notas sem risco de vazamento.
2. **Governança em 6 camadas (`deny-by-default`):** valida interruptor global, cliente/token `bv_at_*`, papel (`viewer`, `operator`, `admin`), matriz `domínio × ação`, teto por origem e interruptor individual por ferramenta.
3. **Travas para mutações:** suporte universal a simulação (`dry_run: true`) em ferramentas de escrita, justificativa auditada (`reason`) e confirmação explícita (`confirm: true`) para exclusões.
4. **Modo Clássico ou Compacto:** alterne entre expor todas as ferramentas individualmente (`list_assets`, `upsert_asset`, `verify_asset_connection`, `list_ssh_keys`, `get_costs_summary`, `list_vault_metadata`, `upsert_vault_metadata`...) ou apenas 4 meta-ferramentas (`bv_discover`, `bv_describe`, `bv_action`, `bv_execute`) para economizar até **80% da janela de contexto**.
5. **Modo Headless (sem janela):** rode apenas o motor Rust + MCP em segundo plano com:
   ```bash
   "/Applications/Barao Vault.app/Contents/MacOS/barao-vault" --headless
   ```

---

## Requisitos & Build

- **Node.js** `>= 20` + **pnpm**
- **Rust** (`rustc` + `cargo`)
- **macOS** (Xcode Command Line Tools), **Windows** (MSVC Build Tools + WebView2) ou **Linux** (`libwebkit2gtk-4.1-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `patchelf`)

```bash
# Instalar dependências
pnpm install

# Rodar suíte de testes (Frontend + Rust)
pnpm test && cargo test --manifest-path src-tauri/Cargo.toml

# Rodar em desenvolvimento
pnpm tauri:dev

# Gerar instalador nativo (.dmg no macOS, .exe/.msi no Windows, .deb/.AppImage no Linux)
pnpm tauri:build
```

---

## Licença

Distribuído sob a licença **MIT**. Veja [LICENSE](LICENSE).

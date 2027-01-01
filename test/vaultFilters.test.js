import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeTags,
  filterAssets,
  groupAssets,
  computeAssetMonthlyBrl,
  buildSshCommandPreview,
  computeSecurityPosture,
  getProjectSummaries,
  findLinkedSshKey,
  findCredentialsForAsset,
  getOrganizationSummaries,
  getProviderSummaries,
  cleanRedundantGroup,
  humanizeKeyName,
  compareSemver,
  pickReleaseDownloadUrl,
  clampPaneWidth,
  SIDEBAR_WIDTH_BOUNDS,
  MASTER_LIST_WIDTH_BOUNDS
} from '../src/utils/vaultFilters.js';
import { vault as ptBR } from '../src/i18n/pt-BR/vault.js';
import { vault as enUS } from '../src/i18n/en-US/vault.js';

test('normalizeTags deduplicates case-insensitively and strips leading #', () => {
  const tags = normalizeTags(' #Prod, prod, Docker,  , #SSH ');
  assert.deepEqual(tags, ['Prod', 'Docker', 'SSH']);
});

test('filterAssets and groupAssets filter by kind, env, tag and search', () => {
  const sample = [
    {
      id: 'vps-1',
      name: 'VPS Hetzner',
      kind: 'vps',
      environment: 'prod',
      provider: 'Hetzner',
      group: 'Barão',
      host: '203.0.113.10',
      tags: ['docker', 'postgres']
    },
    {
      id: 'dom-1',
      name: 'Dominio Principal',
      kind: 'domain',
      environment: 'prod',
      provider: 'Cloudflare',
      group: 'Barão',
      host: '',
      tags: ['dns']
    }
  ];

  const onlyVps = filterAssets(sample, { kind: 'vps', selectedTag: 'docker' });
  assert.equal(onlyVps.length, 1);
  assert.equal(onlyVps[0].id, 'vps-1');

  const grouped = groupAssets(sample, 'kind');
  assert.equal(grouped.length, 2);
});

test('computeAssetMonthlyBrl normalizes yearly and foreign currencies', () => {
  const settings = { usdToBrl: 5.5, eurToBrl: 6.0 };
  const eurMonthly = computeAssetMonthlyBrl(
    { costAmount: 10, costCurrency: 'EUR', billingCycle: 'monthly' },
    settings
  );
  const usdYearly = computeAssetMonthlyBrl(
    { costAmount: 12, costCurrency: 'USD', billingCycle: 'yearly' },
    settings
  );
  assert.equal(eurMonthly, 60);
  assert.equal(usdYearly, 5.5);
});

test('buildSshCommandPreview formats key, custom port and user@host cleanly', () => {
  const cmd = buildSshCommandPreview({
    host: '203.0.113.10',
    sshUser: 'deploy',
    sshPort: 2222,
    sshKeyPath: '~/.ssh/id_ed25519'
  });
  assert.equal(cmd, 'ssh -i ~/.ssh/id_ed25519 -p 2222 deploy@203.0.113.10');
});

test('i18n dictionaries pt-BR and en-US have matching top-level and nested keys', () => {
  function collectKeys(obj, prefix = '') {
    return Object.entries(obj).flatMap(([k, v]) => {
      const next = prefix ? `${prefix}.${k}` : k;
      return v && typeof v === 'object' && !Array.isArray(v) ? collectKeys(v, next) : [next];
    });
  }
  assert.deepEqual(collectKeys(ptBR).sort(), collectKeys(enUS).sort());
});

test('computeSecurityPosture, getProjectSummaries and findLinkedSshKey link context cleanly', () => {
  const posture = computeSecurityPosture({
    vault: { initialized: true },
    ssh: { keys: [{ name: 'id_ed25519', privatePath: '~/.ssh/id_ed25519', permissionsSecure: false }] },
    costs: { upcomingRenewals: [] }
  });
  assert.equal(posture.looseKeysCount, 1);
  assert.equal(posture.score, 75);
  assert.equal(posture.completedCount, 3);
  assert.equal(posture.pendingCount, 1);

  const fullPosture = computeSecurityPosture({
    vault: { initialized: true },
    ssh: { keys: [{ name: 'id_ed25519', permissionsSecure: true }] },
    costs: { upcomingRenewals: [] }
  });
  assert.equal(fullPosture.score, 100);
  assert.equal(fullPosture.pendingCount, 0);

  const projects = getProjectSummaries(
    [
      { name: 'VPS', organization: 'Colibri', group: 'Empatika', costAmount: 10, costCurrency: 'EUR', billingCycle: 'monthly' },
      { name: 'Miro', organization: 'Colibri', group: 'Colibri', costAmount: 20, costCurrency: 'USD', billingCycle: 'monthly' }
    ],
    [{ title: 'DB', organization: 'Colibri', group: 'Empatika' }],
    { eurToBrl: 6 }
  );
  assert.equal(projects.length, 1);
  assert.equal(projects[0].name, 'Empatika');
  assert.equal(projects[0].monthlyBrl, 60);

  const key = findLinkedSshKey(
    { sshKeyPath: '~/.ssh/id_ed25519' },
    [{ name: 'id_ed25519', privatePath: '~/.ssh/id_ed25519' }]
  );
  assert.equal(key?.name, 'id_ed25519');
});

import fs from 'node:fs';
import path from 'node:path';

test('typography guard: zero font size classes smaller than 13px exist in src/', () => {
  function walk(dir) {
    let out = [];
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) out = out.concat(walk(full));
      else if (/\.(jsx|js|css)$/.test(ent.name)) out.push(full);
    }
    return out;
  }
  const srcDir = new URL('../src', import.meta.url).pathname;
  for (const file of walk(srcDir)) {
    const content = fs.readFileSync(file, 'utf8');
    const bad = content.match(/text-\[(8|9|10|11|12)px\]/);
    assert.equal(bad, null, `Found sub-13px class in ${file}: ${bad?.[0]}`);
  }
});

test('version guard: package.json, Cargo.toml, tauri.conf.json and App.jsx versions are in sync', () => {
  const root = new URL('..', import.meta.url).pathname;
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const tauriConf = JSON.parse(
    fs.readFileSync(path.join(root, 'src-tauri/tauri.conf.json'), 'utf8')
  );
  const cargo = fs.readFileSync(path.join(root, 'src-tauri/Cargo.toml'), 'utf8');
  const cargoVer = cargo.match(/^version\s*=\s*"([^"]+)"/m)?.[1];
  const appJsx = fs.readFileSync(path.join(root, 'src/App.jsx'), 'utf8');
  const fallbackVer = appJsx.match(/useState\('(\d+\.\d+\.\d+)'\)/)?.[1];

  assert.equal(pkg.version, tauriConf.version);
  assert.equal(pkg.version, cargoVer);
  assert.equal(pkg.version, fallbackVer);
});

test('humanizeKeyName translates cryptic ~/.ssh filenames into friendly display names', () => {
  assert.equal(humanizeKeyName('id_ed25519_comunidade_gsa'), 'Comunidade GSA');
  assert.equal(humanizeKeyName('github_rsa'), 'GitHub');
  assert.equal(humanizeKeyName('coolify_colibri'), 'Coolify Colibri');
  assert.equal(humanizeKeyName('id_ed25519', 'dev@example.com'), 'Chave Principal deste Mac');
});

test('compareSemver and pickReleaseDownloadUrl resolve OS-native installers cleanly', () => {
  assert.equal(compareSemver('v0.4.1', '0.4.0'), 1);
  assert.equal(compareSemver('v0.4.0', '0.4.0'), 0);
  assert.equal(compareSemver('0.3.9', '0.4.0'), -1);

  const sampleRelease = {
    html_url: 'https://github.com/colabcolibri/barao-vault/releases/tag/v0.4.1',
    assets: [
      {
        name: 'Barao.Vault_0.4.1_aarch64.dmg',
        browser_download_url: 'https://github.com/colabcolibri/barao-vault/releases/download/v0.4.1/Barao.Vault_0.4.1_aarch64.dmg'
      },
      {
        name: 'Barao.Vault_0.4.1_x64-setup.exe',
        browser_download_url: 'https://github.com/colabcolibri/barao-vault/releases/download/v0.4.1/Barao.Vault_0.4.1_x64-setup.exe'
      },
      {
        name: 'Barao.Vault_0.4.1_amd64.AppImage',
        browser_download_url: 'https://github.com/colabcolibri/barao-vault/releases/download/v0.4.1/Barao.Vault_0.4.1_amd64.AppImage'
      }
    ]
  };

  const macPick = pickReleaseDownloadUrl(sampleRelease, 'Mozilla/5.0 (Macintosh; ARM64 Mac OS X 14_0)');
  assert.equal(macPick.assetName, 'Barao.Vault_0.4.1_aarch64.dmg');

  const winPick = pickReleaseDownloadUrl(sampleRelease, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)');
  assert.equal(winPick.assetName, 'Barao.Vault_0.4.1_x64-setup.exe');

  const linuxPick = pickReleaseDownloadUrl(sampleRelease, 'Mozilla/5.0 (X11; Linux x86_64)');
  assert.equal(linuxPick.assetName, 'Barao.Vault_0.4.1_amd64.AppImage');
});

test('findCredentialsForAsset shares 1 provider login across all assets of the same Organization while isolating other Orgs', () => {
  const vaultItems = [
    {
      id: 'hostinger-colibri-account',
      title: 'Conta Hostinger (Colibri)',
      organization: 'Colibri',
      systemName: 'Hostinger',
      linkedAssetId: null,
      hasSecret: true
    },
    {
      id: 'vps-gsa-root',
      title: 'Senha Root SSH GSA',
      organization: 'Colibri',
      systemName: 'Hostinger',
      linkedAssetId: 'comunidade-gsa',
      hasSecret: true
    }
  ];

  const colibriVps1 = { id: 'hostinger-colibri', organization: 'Colibri', provider: 'Hostinger' };
  const colibriVps2 = { id: 'comunidade-gsa', organization: 'Colibri', provider: 'Hostinger' };
  const colibriDom = { id: 'dom-heyiris', organization: 'Colibri', provider: 'Hostinger Mail' };
  const phomentaVps = { id: 'phomenta-vps', organization: 'Phomenta', provider: 'Hostinger' };

  assert.equal(findCredentialsForAsset(colibriVps1, vaultItems).all.length, 1);
  assert.equal(findCredentialsForAsset(colibriVps2, vaultItems).all.length, 2);
  assert.equal(findCredentialsForAsset(colibriDom, vaultItems).all.length, 1);
  // Phomenta VPS must NOT inherit Colibri's Hostinger password!
  assert.equal(findCredentialsForAsset(phomentaVps, vaultItems).all.length, 0);

  const orgs = getOrganizationSummaries([colibriVps1, phomentaVps], vaultItems);
  assert.equal(orgs.find((o) => o.key === 'colibri')?.assetsCount, 1);
  assert.equal(orgs.find((o) => o.key === 'phomenta')?.assetsCount, 1);
});

test('clampPaneWidth enforces wider readable defaults and min/max bounds for resizable columns', () => {
  assert.equal(SIDEBAR_WIDTH_BOUNDS.defaultWidth, 304);
  assert.equal(clampPaneWidth(undefined, SIDEBAR_WIDTH_BOUNDS), 304);
  assert.equal(clampPaneWidth(NaN, SIDEBAR_WIDTH_BOUNDS), 304);
  assert.equal(clampPaneWidth(120, SIDEBAR_WIDTH_BOUNDS), 248);
  assert.equal(clampPaneWidth(340, SIDEBAR_WIDTH_BOUNDS), 340);
  assert.equal(clampPaneWidth(900, SIDEBAR_WIDTH_BOUNDS), 480);
  assert.equal(clampPaneWidth(null, MASTER_LIST_WIDTH_BOUNDS), 384);
});

test('cleanRedundantGroup strips repeated organization or vendor names and supports custom organizations', () => {
  assert.equal(cleanRedundantGroup('Colibri', 'Colibri', 'Hostinger'), '');
  assert.equal(cleanRedundantGroup('Hostinger', 'Colibri', 'Hostinger'), '');
  assert.equal(cleanRedundantGroup('Pessoal', 'Colibri', 'Google'), '');
  assert.equal(cleanRedundantGroup('IA & Dev Colibri', 'Colibri', 'OpenAI'), 'IA & Dev');
  assert.equal(cleanRedundantGroup('Empatika', 'Colibri', 'Stripe'), 'Empatika');

  const customOrgs = getOrganizationSummaries(
    [{ name: 'VPS', organization: 'Consultoria', provider: 'Hetzner' }],
    [],
    { organizations: ['Colibri', 'Phomenta', 'Pessoal', 'Consultoria'] }
  );
  assert.equal(customOrgs.length, 4);
  assert.equal(customOrgs.find((o) => o.key === 'consultoria')?.assetsCount, 1);

  const provs = getProviderSummaries(
    [{ name: 'VPS', organization: 'Colibri', provider: 'Hostinger' }],
    [],
    { providers: ['Cloudflare'] }
  );
  assert.equal(provs.length, 2);
});

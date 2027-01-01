export const UNTAGGED_KEY = '__untagged__';

const TAG_PALETTES = [
  {
    dot: 'bg-amber-400',
    badge: 'border-amber-500/25 bg-amber-500/10 text-amber-300',
    activeFilter: 'border-amber-400/60 bg-amber-500/20 text-amber-200'
  },
  {
    dot: 'bg-emerald-400',
    badge: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300',
    activeFilter: 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
  },
  {
    dot: 'bg-sky-400',
    badge: 'border-sky-500/25 bg-sky-500/10 text-sky-300',
    activeFilter: 'border-sky-400/60 bg-sky-500/20 text-sky-200'
  },
  {
    dot: 'bg-violet-400',
    badge: 'border-violet-500/25 bg-violet-500/10 text-violet-300',
    activeFilter: 'border-violet-400/60 bg-violet-500/20 text-violet-200'
  },
  {
    dot: 'bg-rose-400',
    badge: 'border-rose-500/25 bg-rose-500/10 text-rose-300',
    activeFilter: 'border-rose-400/60 bg-rose-500/20 text-rose-200'
  },
  {
    dot: 'bg-cyan-400',
    badge: 'border-cyan-500/25 bg-cyan-500/10 text-cyan-300',
    activeFilter: 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
  }
];

export function getTagPalette(tag = '') {
  if (tag === UNTAGGED_KEY) {
    return {
      dot: 'bg-zinc-400',
      badge: 'border-zinc-700 bg-zinc-800/80 text-zinc-300',
      activeFilter: 'border-zinc-500 bg-zinc-800 text-zinc-100'
    };
  }
  const clean = String(tag).trim().toLowerCase();
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  return TAG_PALETTES[hash % TAG_PALETTES.length];
}

export function normalizeTags(raw) {
  const arr = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
    ? raw.split(',')
    : [];
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    const cleaned = String(item || '')
      .trim()
      .replace(/^#+/, '')
      .trim();
    if (!cleaned) continue;
    const lower = cleaned.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      out.push(cleaned);
    }
  }
  return out;
}

export function normalizeProviderKey(raw = '') {
  const clean = String(raw || '')
    .trim()
    .toLowerCase();
  if (!clean) return '';
  if (clean.startsWith('hostinger')) return 'hostinger';
  if (clean.startsWith('google')) return 'google';
  if (clean.startsWith('supabase')) return 'supabase';
  if (clean.startsWith('railway')) return 'railway';
  if (clean.startsWith('vercel')) return 'vercel';
  if (clean.startsWith('aws') || clean.startsWith('amazon web')) return 'aws';
  return clean;
}

export function normalizeOrgName(raw = '') {
  const clean = String(raw || '').trim();
  return clean || 'Colibri';
}

export function cleanRedundantGroup(group = '', organization = '', provider = '') {
  const g = String(group || '').trim();
  if (!g) return '';
  const org = String(organization || '').trim();
  const prov = String(provider || '').trim();
  const gLow = g.toLowerCase();
  if (
    (org && gLow === org.toLowerCase()) ||
    (prov && gLow === prov.toLowerCase()) ||
    gLow === 'colibri' ||
    gLow === 'phomenta' ||
    gLow === 'pessoal'
  ) {
    return '';
  }
  if (org && g.length > org.length + 1) {
    const suffix = ` ${org.toLowerCase()}`;
    if (gLow.endsWith(suffix)) {
      const stripped = g.slice(0, g.length - suffix.length).trim();
      if (stripped) return stripped;
    }
  }
  return g;
}

export function filterAssets(
  assets,
  {
    search = '',
    kind = 'all',
    environment = 'all',
    selectedTag = '',
    project = '',
    organization = ''
  } = {}
) {
  const q = String(search || '').trim().toLowerCase();
  const tagNeedle = String(selectedTag || '').trim().toLowerCase();
  const projNeedle = String(project || '').trim().toLowerCase();
  const orgNeedle = String(organization || '').trim().toLowerCase();

  return (assets || []).filter((a) => {
    if (orgNeedle) {
      const aOrg = normalizeOrgName(a.organization).toLowerCase();
      if (aOrg !== orgNeedle) return false;
    }
    if (kind && kind !== 'all' && a.kind !== kind) return false;
    if (environment && environment !== 'all' && a.environment !== environment) return false;
    if (projNeedle) {
      const grp = String(a.group || '').trim().toLowerCase();
      if (projNeedle === '__ungrouped__') {
        if (grp) return false;
      } else if (grp !== projNeedle) {
        return false;
      }
    }
    if (tagNeedle) {
      const tags = normalizeTags(a.tags).map((t) => t.toLowerCase());
      if (tagNeedle === UNTAGGED_KEY) {
        if (tags.length > 0) return false;
      } else if (!tags.includes(tagNeedle)) {
        return false;
      }
    }
    if (!q) return true;
    const hay = [
      a.name,
      a.organization,
      a.provider,
      a.host,
      a.group,
      a.region,
      a.specs,
      a.sshUser,
      a.notes,
      ...(a.tags || [])
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });
}

export function groupAssets(assets, groupBy = 'project', untitledLabel = 'Sem Projeto') {
  if (groupBy === 'none') {
    return [{ key: 'all', title: '', items: assets || [] }];
  }
  const map = new Map();
  for (const item of assets || []) {
    const rawKey =
      groupBy === 'kind'
        ? item.kind || 'other'
        : groupBy === 'provider'
        ? (item.provider || '').trim() || 'Outro'
        : (item.group || '').trim() || untitledLabel;
    if (!map.has(rawKey)) {
      map.set(rawKey, []);
    }
    map.get(rawKey).push(item);
  }
  return Array.from(map.entries()).map(([title, items]) => ({
    key: `${groupBy}:${title}`,
    title,
    items
  }));
}

export function computeAssetMonthlyBrl(asset, settings = { usdToBrl: 5.8, eurToBrl: 6.25 }) {
  const amount = Number(asset?.costAmount) || 0;
  if (amount <= 0 || asset?.billingCycle === 'free' || asset?.billingCycle === 'one_time') {
    return 0;
  }
  const cur = String(asset?.costCurrency || 'BRL').toUpperCase();
  const rate =
    cur === 'USD'
      ? Number(settings?.usdToBrl) || 5.8
      : cur === 'EUR'
      ? Number(settings?.eurToBrl) || 6.25
      : 1;
  const inBrl = amount * rate;
  return asset?.billingCycle === 'yearly' ? inBrl / 12 : inBrl;
}

export function formatCurrency(amount, currency = 'BRL', locale = 'pt-BR') {
  const num = Number(amount) || 0;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currency.toUpperCase(),
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(num);
  } catch {
    return `${currency} ${num.toFixed(2)}`;
  }
}

export function buildSshCommandPreview(asset) {
  const host = String(asset?.host || '').trim();
  if (!host) return '';
  const parts = ['ssh'];
  if (asset?.sshKeyPath && String(asset.sshKeyPath).trim()) {
    parts.push('-i', String(asset.sshKeyPath).trim());
  }
  const port = Number(asset?.sshPort) || 22;
  if (port > 0 && port !== 22) {
    parts.push('-p', String(port));
  }
  const user = String(asset?.sshUser || '').trim();
  parts.push(user ? `${user}@${host}` : host);
  return parts.join(' ');
}

export function getOrganizationSummaries(assets = [], vaultItems = [], settings = {}) {
  const configured =
    Array.isArray(settings?.organizations) && settings.organizations.length > 0
      ? settings.organizations.map((s) => String(s || '').trim()).filter(Boolean)
      : ['Colibri', 'Phomenta', 'Pessoal'];

  const configuredKeys = new Set(configured.map((d) => d.toLowerCase()));
  const byKey = new Map();
  for (const d of configured) {
    const key = d.toLowerCase();
    if (!byKey.has(key)) {
      byKey.set(key, {
        key,
        name: d,
        assetsCount: 0,
        vaultCount: 0,
        monthlyBrl: 0
      });
    }
  }

  for (const a of assets) {
    const name = normalizeOrgName(a.organization);
    const key = name.toLowerCase();
    if (!byKey.has(key)) {
      byKey.set(key, { key, name, assetsCount: 0, vaultCount: 0, monthlyBrl: 0 });
    }
    const entry = byKey.get(key);
    entry.assetsCount += 1;
    entry.monthlyBrl += computeAssetMonthlyBrl(a, settings);
  }
  for (const v of vaultItems) {
    const name = normalizeOrgName(v.organization);
    const key = name.toLowerCase();
    if (!byKey.has(key)) {
      byKey.set(key, { key, name, assetsCount: 0, vaultCount: 0, monthlyBrl: 0 });
    }
    byKey.get(key).vaultCount += 1;
  }

  return Array.from(byKey.values()).filter(
    (o) => configuredKeys.has(o.key) || o.assetsCount + o.vaultCount > 0
  );
}

export function getProviderSummaries(
  assets = [],
  vaultItems = [],
  settings = {},
  organization = ''
) {
  const orgNeedle = String(organization || '').trim().toLowerCase();
  const byKey = new Map();

  if (Array.isArray(settings?.providers)) {
    for (const raw of settings.providers) {
      const name = String(raw || '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (!byKey.has(key)) {
        byKey.set(key, { key, name, assetsCount: 0, vaultCount: 0, monthlyBrl: 0, inSelectedOrg: 0 });
      }
    }
  }

  for (const a of assets || []) {
    const name = String(a.provider || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (!byKey.has(key)) {
      byKey.set(key, { key, name, assetsCount: 0, vaultCount: 0, monthlyBrl: 0, inSelectedOrg: 0 });
    }
    const entry = byKey.get(key);
    entry.assetsCount += 1;
    entry.monthlyBrl += computeAssetMonthlyBrl(a, settings);
    if (!orgNeedle || normalizeOrgName(a.organization).toLowerCase() === orgNeedle) {
      entry.inSelectedOrg += 1;
    }
  }

  for (const v of vaultItems || []) {
    const name = String(v.systemName || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (!byKey.has(key)) {
      byKey.set(key, { key, name, assetsCount: 0, vaultCount: 0, monthlyBrl: 0, inSelectedOrg: 0 });
    }
    const entry = byKey.get(key);
    entry.vaultCount += 1;
    if (!orgNeedle || normalizeOrgName(v.organization).toLowerCase() === orgNeedle) {
      entry.inSelectedOrg += 1;
    }
  }

  return Array.from(byKey.values()).sort(
    (a, b) =>
      b.inSelectedOrg - a.inSelectedOrg ||
      b.assetsCount + b.vaultCount - (a.assetsCount + a.vaultCount) ||
      a.name.localeCompare(b.name)
  );
}

export function findCredentialsForAsset(asset, vaultItems = []) {
  if (!asset) return { direct: [], sharedAccount: [], all: [] };
  const assetOrg = normalizeOrgName(asset.organization).toLowerCase();
  const assetProv = normalizeProviderKey(asset.provider);

  const direct = [];
  const sharedAccount = [];

  for (const item of vaultItems || []) {
    if (item.linkedAssetId && item.linkedAssetId === asset.id) {
      direct.push({ ...item, linkScope: 'direct' });
      continue;
    }
    if (!item.linkedAssetId && assetProv) {
      const credOrg = normalizeOrgName(item.organization).toLowerCase();
      const credProv = normalizeProviderKey(item.systemName);
      if (credOrg === assetOrg && credProv === assetProv) {
        sharedAccount.push({ ...item, linkScope: 'shared_account' });
      }
    }
  }

  return {
    direct,
    sharedAccount,
    all: [...sharedAccount, ...direct]
  };
}

export function getProjectSummaries(
  assets = [],
  vaultItems = [],
  settings = {},
  organization = ''
) {
  const orgNeedle = String(organization || '').trim().toLowerCase();
  const byKey = new Map();
  for (const a of assets) {
    if (orgNeedle && normalizeOrgName(a.organization).toLowerCase() !== orgNeedle) continue;
    const name = cleanRedundantGroup(a.group, a.organization, a.provider);
    if (!name) continue;
    const key = name.toLowerCase();
    if (!byKey.has(key)) {
      byKey.set(key, { key, name, assetsCount: 0, vaultCount: 0, monthlyBrl: 0 });
    }
    const entry = byKey.get(key);
    entry.assetsCount += 1;
    entry.monthlyBrl += computeAssetMonthlyBrl(a, settings);
  }
  for (const v of vaultItems) {
    if (orgNeedle && normalizeOrgName(v.organization).toLowerCase() !== orgNeedle) continue;
    const name = cleanRedundantGroup(v.group, v.organization, v.systemName);
    if (!name) continue;
    const key = name.toLowerCase();
    if (!byKey.has(key)) {
      byKey.set(key, { key, name, assetsCount: 0, vaultCount: 0, monthlyBrl: 0 });
    }
    byKey.get(key).vaultCount += 1;
  }
  return Array.from(byKey.values()).sort(
    (a, b) => b.monthlyBrl - a.monthlyBrl || b.assetsCount - a.assetsCount || a.name.localeCompare(b.name)
  );
}

export function findLinkedSshKey(asset, sshKeys = []) {
  const keyPath = String(asset?.sshKeyPath || '').trim();
  if (!keyPath) return null;
  const normalized = keyPath.replace(/^~\//, '');
  return (
    sshKeys.find(
      (k) =>
        k.privatePath === keyPath ||
        k.privatePath.endsWith(normalized) ||
        k.name === keyPath
    ) || null
  );
}

export function findActiveConnectionsForAsset(asset, connections = []) {
  if (!asset) return [];
  const host = String(asset.host || '').trim().toLowerCase();
  return connections.filter((c) => {
    if (c.matchedAssetId && c.matchedAssetId === asset.id) return true;
    if (!host) return false;
    return (
      String(c.targetHost || '').toLowerCase().includes(host) ||
      String(c.remoteEndpoint || '').toLowerCase().includes(host)
    );
  });
}

export function computeSecurityPosture(snapshot = {}, mcpAdmin = null) {
  const warnings = [];
  const vault = snapshot?.vault || {};
  const keys = snapshot?.ssh?.keys || [];
  const looseKeys = keys.filter((k) => !k.permissionsSecure);
  const renewals = snapshot?.costs?.upcomingRenewals || [];
  const overdue = renewals.filter((r) => r.urgency === 'overdue');

  const policy = mcpAdmin?.policy;
  const adminInfra = policy?.byRole?.admin?.infra || [];
  const adminVault = policy?.byRole?.admin?.vault || [];
  const mcpDeleteEnabled =
    Boolean(policy?.enabled) &&
    (adminInfra.includes('delete') || adminVault.includes('delete'));

  const vaultOk = Boolean(vault.initialized);
  const sshOk = looseKeys.length === 0;
  const renewalsOk = overdue.length === 0;
  const mcpOk = !mcpDeleteEnabled;

  if (!vaultOk) warnings.push('vault_uninit');
  if (!sshOk) warnings.push('ssh_loose_perms');
  if (!renewalsOk) warnings.push('overdue_renewals');
  if (!mcpOk) warnings.push('mcp_delete_enabled');

  const checks = [
    {
      id: 'vault',
      weight: 25,
      ok: vaultOk,
      targetView: 'vault'
    },
    {
      id: 'ssh_keys',
      weight: 25,
      ok: sshOk,
      count: looseKeys.length,
      loosePaths: looseKeys.map((k) => k.privatePath),
      targetView: 'ssh_keys'
    },
    {
      id: 'renewals',
      weight: 25,
      ok: renewalsOk,
      count: overdue.length,
      targetView: 'costs'
    },
    {
      id: 'mcp_guard',
      weight: 25,
      ok: mcpOk,
      targetView: 'mcp'
    }
  ];

  const score = checks.reduce((acc, item) => acc + (item.ok ? item.weight : 0), 0);
  const completedCount = checks.filter((c) => c.ok).length;
  const pendingCount = checks.length - completedCount;

  return {
    score,
    totalChecks: checks.length,
    completedCount,
    pendingCount,
    checks,
    looseKeysCount: looseKeys.length,
    overdueCount: overdue.length,
    warnings
  };
}

const ACRONYMS = new Set(['vps', 'ssh', 'api', 'db', 'dns', 'gsa', 'aws', 'gcp', 'pj', 'pf', 'ai', 'ia']);

export function humanizeKeyName(rawName = '', comment = '') {
  const clean = String(rawName || '').trim();
  if (!clean) return 'Chave SSH';
  if (/^id_(ed25519|rsa|ecdsa|dsa)$/i.test(clean)) {
    return comment && !comment.includes('@') ? comment : 'Chave Principal deste Mac';
  }
  const stripped = clean
    .replace(/^id_(ed25519|rsa|ecdsa|dsa)[_-]?/i, '')
    .replace(/[_-]?(ed25519|rsa|ecdsa|key|pem)$/i, '')
    .trim();

  const source = stripped || clean;
  if (source.toLowerCase() === 'github') return 'GitHub';

  return source
    .split(/[_-]+/)
    .filter(Boolean)
    .map((word) => {
      const lower = word.toLowerCase();
      if (lower === 'github') return 'GitHub';
      if (ACRONYMS.has(lower)) return lower.toUpperCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

export function compareSemver(a = '', b = '') {
  const parse = (v) =>
    String(v || '')
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => Number.parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const na = pa[i] || 0;
    const nb = pb[i] || 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

export function pickReleaseDownloadUrl(
  releaseData = {},
  userAgent = '',
  fallbackUrl = 'https://github.com/colabcolibri/barao-vault/releases'
) {
  const pageUrl = releaseData?.html_url || fallbackUrl;
  const assets = Array.isArray(releaseData?.assets) ? releaseData.assets : [];
  const ua = String(userAgent || '').toLowerCase();

  const findAsset = (predicates) => {
    for (const pred of predicates) {
      const hit = assets.find(
        (a) => a?.browser_download_url && pred(String(a.name || '').toLowerCase())
      );
      if (hit) return hit;
    }
    return null;
  };

  let matched = null;
  if (ua.includes('mac')) {
    const isIntel = ua.includes('intel') && !ua.includes('arm') && !ua.includes('aarch64');
    matched = findAsset(
      isIntel
        ? [(n) => n.endsWith('.dmg') && (n.includes('x64') || n.includes('x86_64')), (n) => n.endsWith('.dmg')]
        : [(n) => n.endsWith('.dmg') && (n.includes('aarch64') || n.includes('arm64')), (n) => n.endsWith('.dmg')]
    );
  } else if (ua.includes('win')) {
    matched = findAsset([
      (n) => n.endsWith('-setup.exe') || n.endsWith('_x64-setup.exe'),
      (n) => n.endsWith('.exe'),
      (n) => n.endsWith('.msi')
    ]);
  } else if (ua.includes('linux')) {
    matched = findAsset([(n) => n.endsWith('.appimage'), (n) => n.endsWith('.deb')]);
  }

  return {
    pageUrl,
    directAssetUrl: matched?.browser_download_url || null,
    assetName: matched?.name || null
  };
}

export const SIDEBAR_WIDTH_BOUNDS = {
  defaultWidth: 304,
  minWidth: 248,
  maxWidth: 480
};

export const MASTER_LIST_WIDTH_BOUNDS = {
  defaultWidth: 384,
  minWidth: 300,
  maxWidth: 580
};

export function clampPaneWidth(
  value,
  { defaultWidth = 304, minWidth = 248, maxWidth = 480 } = {}
) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return defaultWidth;
  return Math.min(maxWidth, Math.max(minWidth, Math.round(num)));
}

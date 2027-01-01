import React, { useEffect, useMemo, useState } from 'react';
import {
  Server,
  Globe,
  Database,
  Cloud,
  Cpu,
  Boxes,
  Terminal,
  Copy,
  Activity,
  ExternalLink,
  Pencil,
  Trash2,
  Plus,
  Search,
  X,
  Download,
  KeyRound,
  ShieldCheck,
  AlertTriangle,
  Cable,
  Lock,
  Eye,
  EyeOff,
  CalendarClock,
  CheckCircle2,
  LogIn
} from 'lucide-react';
import { toast } from 'sonner';
import {
  buildSshCommandPreview,
  cleanRedundantGroup,
  computeAssetMonthlyBrl,
  filterAssets,
  findActiveConnectionsForAsset,
  findCredentialsForAsset,
  findLinkedSshKey,
  formatCurrency,
  getTagPalette,
  humanizeKeyName,
  MASTER_LIST_WIDTH_BOUNDS,
  normalizeOrgName,
  normalizeProviderKey,
  normalizeTags
} from '../utils/vaultFilters';
import { PaneResizeHandle, useResizablePane } from './PaneResizeHandle';

const KIND_ICONS = {
  vps: Server,
  domain: Globe,
  database: Database,
  cloud: Cloud,
  saas: Boxes,
  api: Cpu,
  other: Boxes
};

const ENV_BADGES = {
  prod: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300',
  staging: 'border-amber-500/35 bg-amber-500/12 text-amber-300',
  dev: 'border-sky-500/35 bg-sky-500/12 text-sky-300',
  personal: 'border-violet-500/35 bg-violet-500/12 text-violet-300'
};

export function InfraMasterDetail({
  stationMode = 'systems',
  snapshot,
  vaultItems,
  selectedOrg,
  selectedProject,
  selectedAssetId,
  onSelectAssetId,
  locale,
  probingAll,
  probingId,
  onProbeAll,
  onProbeOne,
  onOpenSsh,
  onImportSsh,
  onOpenExternal,
  onNewAsset,
  onEditAsset,
  onDeleteAsset,
  onRevealVaultItem,
  onUnlockKeychain,
  onQuickAddCredentialForAsset,
  onOpenEntityManager,
  onGoToVault,
  t,
  messages
}) {
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState('all');
  const [billingFilter, setBillingFilter] = useState('all'); // 'all' | 'paid' | 'access'
  const [groupMode, setGroupMode] = useState('provider'); // 'provider' | 'project'
  const [revealedSecrets, setRevealedSecrets] = useState({});
  const listPane = useResizablePane('bv_master_list_width', MASTER_LIST_WIDTH_BOUNDS);

  useEffect(() => {
    setSearch('');
    setKindFilter('all');
    setBillingFilter('all');
  }, [stationMode]);

  const assets = snapshot.assets || [];
  const pings = snapshot.pings || {};
  const settings = snapshot.settings || {};
  const ssh = snapshot.ssh || {};
  const vault = snapshot.vault || {};
  const ins = messages.inspector;

  const stationAssets = useMemo(() => {
    if (stationMode === 'vps') return assets.filter((a) => a.kind === 'vps');
    if (stationMode === 'domains') return assets.filter((a) => a.kind === 'domain');
    if (stationMode === 'systems') {
      return assets.filter((a) => a.kind !== 'vps' && a.kind !== 'domain');
    }
    return assets;
  }, [assets, stationMode]);

  const isPaidItem = (item) =>
    Number(item.costAmount) > 0 ||
    item.billingCycle === 'monthly' ||
    item.billingCycle === 'yearly';

  const unimportedCount = useMemo(
    () => (ssh.configHosts || []).filter((h) => !h.alreadyImported).length,
    [ssh.configHosts]
  );

  const preBillingFiltered = useMemo(
    () =>
      filterAssets(stationAssets, {
        search,
        kind: stationMode === 'systems' ? kindFilter : 'all',
        organization: selectedOrg,
        project: selectedProject
      }),
    [stationAssets, search, kindFilter, selectedOrg, selectedProject, stationMode]
  );

  const paidCount = useMemo(
    () => preBillingFiltered.filter(isPaidItem).length,
    [preBillingFiltered]
  );
  const accessOnlyCount = preBillingFiltered.length - paidCount;

  const filtered = useMemo(() => {
    if (billingFilter === 'paid') return preBillingFiltered.filter(isPaidItem);
    if (billingFilter === 'access') return preBillingFiltered.filter((a) => !isPaidItem(a));
    return preBillingFiltered;
  }, [preBillingFiltered, billingFilter]);

  const groupedSections = useMemo(() => {
    const map = new Map();
    const effectiveMode = stationMode === 'vps' ? 'org' : groupMode;

    for (const item of filtered) {
      const org = normalizeOrgName(item.organization);
      const prov =
        String(item.provider || '').trim() ||
        (item.kind === 'saas' || item.kind === 'api' || item.kind === 'cloud'
          ? item.name
          : messages.kinds[item.kind] || 'Geral');
      const proj = cleanRedundantGroup(item.group, org, item.provider) || org;

      let key;
      let title;
      if (effectiveMode === 'provider') {
        const provKey = normalizeProviderKey(prov) || prov.toLowerCase();
        key = `${org.toLowerCase()}::${provKey}`;
        title = selectedOrg ? prov : `${prov} • ${org}`;
      } else if (effectiveMode === 'org') {
        key = org.toLowerCase();
        title = org;
      } else {
        key = `${org.toLowerCase()}::${proj.toLowerCase()}`;
        title = selectedOrg ? proj : `${proj} (${org})`;
      }

      if (!map.has(key)) {
        map.set(key, {
          key,
          title,
          org,
          provider: prov,
          items: [],
          hasSharedCred: false
        });
      }
      map.get(key).items.push(item);
    }

    for (const sec of map.values()) {
      if (effectiveMode === 'provider') {
        const secOrg = sec.org.toLowerCase();
        const secProv = normalizeProviderKey(sec.provider);
        sec.hasSharedCred = (vaultItems || []).some(
          (v) =>
            !v.linkedAssetId &&
            normalizeOrgName(v.organization).toLowerCase() === secOrg &&
            normalizeProviderKey(v.systemName) === secProv
        );
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => b.items.length - a.items.length || a.title.localeCompare(b.title)
    );
  }, [filtered, groupMode, stationMode, selectedOrg, vaultItems, messages.kinds]);

  useEffect(() => {
    if (filtered.length === 0) return;
    const stillVisible = filtered.some((a) => a.id === selectedAssetId);
    if (!stillVisible) {
      onSelectAssetId(filtered[0].id);
    }
  }, [filtered, selectedAssetId, onSelectAssetId]);

  useEffect(() => {
    setRevealedSecrets({});
  }, [selectedAssetId]);

  const activeAsset = useMemo(
    () => filtered.find((a) => a.id === selectedAssetId) || null,
    [filtered, selectedAssetId]
  );

  const activePing = activeAsset ? pings[activeAsset.id] : null;

  const linkedKey = useMemo(
    () => findLinkedSshKey(activeAsset, ssh.keys || []),
    [activeAsset, ssh.keys]
  );

  const activeTunnels = useMemo(
    () => findActiveConnectionsForAsset(activeAsset, ssh.activeConnections || []),
    [activeAsset, ssh.activeConnections]
  );

  const credentialBundle = useMemo(
    () => findCredentialsForAsset(activeAsset, vaultItems || []),
    [activeAsset, vaultItems]
  );
  const linkedCredentials = credentialBundle.all;

  const primarySshSecretCred = useMemo(
    () =>
      linkedCredentials.find((c) => c.hasSecret && c.category === 'vps_ssh') ||
      linkedCredentials.find((c) => c.hasSecret) ||
      null,
    [linkedCredentials]
  );

  async function copyText(val, autoClearMs = 0) {
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      if (autoClearMs > 0) {
        setTimeout(() => {
          navigator.clipboard.readText().then((cur) => {
            if (cur === val) navigator.clipboard.writeText('').catch(() => {});
          }).catch(() => {});
        }, autoClearMs);
      } else {
        toast.success(messages.common.copied);
      }
    } catch {
      // ignore
    }
  }

  async function handleCopyLinkedSecret(credId) {
    try {
      const full = revealedSecrets[credId] || (await onRevealVaultItem(credId));
      if (full?.secret) {
        await copyText(full.secret, 25000);
        toast.success(messages.common.copied);
      }
    } catch (err) {
      toast.error(String(err));
    }
  }

  async function handleDirectSshWithSecret() {
    if (!activeAsset || !primarySshSecretCred) return;
    try {
      const full =
        revealedSecrets[primarySshSecretCred.id] ||
        (await onRevealVaultItem(primarySshSecretCred.id));
      if (full?.secret) {
        await copyText(full.secret, 25000);
        toast.success(ins.copiedAndOpening);
      }
      await onOpenSsh(activeAsset.id);
    } catch (err) {
      toast.error(String(err));
    }
  }

  async function handleDirectWebLogin(cred, fallbackUrl) {
    const targetUrl = cred.url || fallbackUrl;
    if (!targetUrl) return;
    try {
      if (cred.hasSecret) {
        const full = revealedSecrets[cred.id] || (await onRevealVaultItem(cred.id));
        if (full?.secret) {
          await copyText(full.secret, 25000);
          toast.success(ins.copiedAndOpening);
        }
      }
      await onOpenExternal(targetUrl);
    } catch (err) {
      toast.error(String(err));
    }
  }

  async function handleToggleRevealLinked(credId) {
    if (revealedSecrets[credId]) {
      setRevealedSecrets((prev) => {
        const next = { ...prev };
        delete next[credId];
        return next;
      });
      return;
    }
    try {
      const full = await onRevealVaultItem(credId);
      setRevealedSecrets((prev) => ({ ...prev, [credId]: full }));
    } catch (err) {
      toast.error(String(err));
    }
  }

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      {/* COLUMN 2: Master List (Drag-Resizable) */}
      <section
        style={{ width: `${listPane.width}px` }}
        className="relative flex shrink-0 flex-col border-r border-zinc-800/80 bg-[#0d0d12]"
      >
        <PaneResizeHandle pane={listPane} title={messages.sidebar?.resizeHint} />
        <div className="space-y-2.5 border-b border-zinc-800/80 p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                stationMode === 'vps'
                  ? messages.infra.searchVpsPlaceholder
                  : stationMode === 'domains'
                  ? messages.infra.searchDomainsPlaceholder
                  : messages.infra.searchSystemsPlaceholder
              }
              className="w-full rounded-xl border border-zinc-800 bg-[#14141c] py-2 pl-8 pr-7 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-amber-500/50"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 cursor-pointer"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          {/* Paid vs Access-Only Segmented Filter (Systems & Domains) */}
          {stationMode !== 'vps' && (
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-zinc-800/90 bg-[#121218] p-1 text-xs">
              {[
                { id: 'all', label: t('infra.tabAll', { count: preBillingFiltered.length }) },
                { id: 'paid', label: t('infra.tabPaid', { count: paidCount }) },
                { id: 'access', label: t('infra.tabAccessOnly', { count: accessOnlyCount }) }
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setBillingFilter(tab.id)}
                  className={`truncate rounded-lg px-2 py-1 font-medium transition-colors cursor-pointer ${
                    billingFilter === tab.id
                      ? 'bg-amber-500 text-zinc-950 font-semibold'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between gap-1.5">
            {stationMode !== 'vps' && (
              <div className="inline-flex rounded-lg border border-zinc-800 bg-[#121218] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setGroupMode('provider')}
                  className={`rounded-md px-2 py-1 font-medium cursor-pointer ${
                    groupMode === 'provider'
                      ? 'bg-zinc-800 text-amber-300'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {messages.infra.groupByProvider}
                </button>
                <button
                  type="button"
                  onClick={() => setGroupMode('project')}
                  className={`rounded-md px-2 py-1 font-medium cursor-pointer ${
                    groupMode === 'project'
                      ? 'bg-zinc-800 text-amber-300'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {messages.infra.groupByProject}
                </button>
              </div>
            )}

            {stationMode === 'systems' ? (
              <select
                value={kindFilter}
                onChange={(e) => setKindFilter(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-zinc-800 bg-[#14141c] px-2.5 py-1.5 text-xs text-zinc-300 outline-none cursor-pointer"
              >
                {Object.entries(messages.kinds)
                  .filter(([k]) => k !== 'vps' && k !== 'domain')
                  .map(([k, label]) => (
                    <option key={k} value={k} className="bg-zinc-900">
                      {label}
                    </option>
                  ))}
              </select>
            ) : (
              <span className="text-xs font-medium text-zinc-400">
                {filtered.length}{' '}
                {stationMode === 'vps'
                  ? messages.nav.vps.toLowerCase()
                  : messages.nav.domains.toLowerCase()}
              </span>
            )}

            {stationAssets.some((a) => a.host || a.panelUrl) && (
              <button
                type="button"
                disabled={probingAll}
                onClick={() => onProbeAll(false)}
                title={messages.infra.probeAll}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-zinc-800 bg-[#14141c] px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
              >
                <Activity className="size-3.5 text-emerald-400" />
              </button>
            )}

            {stationMode === 'vps' && unimportedCount > 0 && (
              <button
                type="button"
                onClick={() => onImportSsh(null)}
                title={t('infra.importSsh', { count: unimportedCount })}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/20 cursor-pointer"
              >
                <Download className="size-3.5" />
                <span className="font-mono">{unimportedCount}</span>
              </button>
            )}
          </div>
        </div>

        {/* Master Rows Grouped Cleanly by Project */}
        <div className="flex-1 space-y-4 overflow-y-auto p-2.5">
          {filtered.length === 0 ? (
            <div className="space-y-3 rounded-xl border border-dashed border-zinc-800/80 p-6 text-center">
              <p className="text-xs text-zinc-400">
                {stationAssets.length === 0
                  ? messages.infra.emptyAll
                  : messages.infra.emptyFiltered}
              </p>
              <button
                type="button"
                onClick={onNewAsset}
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 cursor-pointer"
              >
                <Plus className="size-3.5" /> {messages.infra.newAsset}
              </button>
            </div>
          ) : (
            groupedSections.map((sec) => (
              <div key={sec.key} className="space-y-1.5">
                <div className="sticky top-0 z-10 flex items-center justify-between gap-2 rounded-lg bg-[#0d0d12]/95 px-2 py-1.5 text-xs backdrop-blur">
                  <span className="flex min-w-0 items-center gap-1.5 truncate font-bold uppercase tracking-wider text-amber-400/95">
                    <span className="truncate">{sec.title}</span>
                    <span className="shrink-0 font-mono font-normal text-zinc-500">
                      ({sec.items.length})
                    </span>
                    {onOpenEntityManager && stationMode !== 'vps' && groupMode === 'provider' && (
                      <button
                        type="button"
                        onClick={() => onOpenEntityManager('providers')}
                        title={messages.common.edit}
                        className="shrink-0 rounded p-0.5 text-zinc-500 hover:bg-zinc-800 hover:text-amber-300 cursor-pointer"
                      >
                        <Pencil className="size-3" />
                      </button>
                    )}
                  </span>

                  {stationMode !== 'vps' && groupMode === 'provider' && (
                    sec.hasSharedCred ? (
                      <span className="shrink-0 rounded-md bg-emerald-500/12 px-1.5 py-0.5 text-xs font-medium text-emerald-300">
                        🔑 {messages.infra.accountLoginSaved}
                      </span>
                    ) : vault.unlocked ? (
                      <button
                        type="button"
                        onClick={() =>
                          onQuickAddCredentialForAsset({
                            ...sec.items[0],
                            shareEntireAccount: true
                          })
                        }
                        className="shrink-0 rounded-md border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-xs font-medium text-amber-300 hover:bg-amber-500/20 cursor-pointer"
                      >
                        {messages.infra.saveAccountLogin}
                      </button>
                    ) : null
                  )}
                </div>

                {sec.items.map((item) => {
                  const Icon = KIND_ICONS[item.kind] || Boxes;
                  const isSelected = activeAsset?.id === item.id;
                  const ping = pings[item.id];
                  const hasAmount = Number(item.costAmount) > 0;

                  let billingPill = (
                    <span className="shrink-0 rounded-md border border-zinc-800 bg-zinc-900/90 px-2 py-0.5 text-xs text-zinc-400">
                      {messages.infra.badgeAccessOnly}
                    </span>
                  );

                  if (hasAmount && item.billingCycle === 'monthly') {
                    billingPill = (
                      <span className="shrink-0 rounded-md border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 font-mono text-xs font-semibold text-amber-300 tabular-nums">
                        {formatCurrency(item.costAmount, item.costCurrency, locale)}
                        {messages.infra.perMonthShort}
                      </span>
                    );
                  } else if (hasAmount && item.billingCycle === 'yearly') {
                    billingPill = (
                      <span className="shrink-0 rounded-md border border-sky-500/35 bg-sky-500/12 px-2 py-0.5 font-mono text-xs font-semibold text-sky-300 tabular-nums">
                        {formatCurrency(item.costAmount, item.costCurrency, locale)}
                        {messages.infra.perYearShort}
                      </span>
                    );
                  } else if (hasAmount && item.billingCycle === 'one_time') {
                    billingPill = (
                      <span className="shrink-0 rounded-md border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 text-xs text-violet-300 tabular-nums">
                        {t('infra.badgeOneTime', {
                          val: formatCurrency(item.costAmount, item.costCurrency, locale)
                        })}
                      </span>
                    );
                  } else if (!hasAmount && item.billingCycle === 'monthly') {
                    billingPill = (
                      <span className="shrink-0 rounded-md border border-dashed border-amber-500/35 bg-amber-500/8 px-2 py-0.5 text-xs text-amber-300/90">
                        {messages.infra.badgeMonthlyNoVal}
                      </span>
                    );
                  } else if (!hasAmount && item.billingCycle === 'yearly' && item.kind !== 'domain') {
                    billingPill = (
                      <span className="shrink-0 rounded-md border border-dashed border-sky-500/35 bg-sky-500/8 px-2 py-0.5 text-xs text-sky-300/90">
                        {messages.infra.badgeYearlyNoVal}
                      </span>
                    );
                  }

                  return (
                    <div
                      key={item.id}
                      onClick={() => onSelectAssetId(item.id)}
                      className={`rounded-xl border p-3 transition-all cursor-pointer ${
                        isSelected
                          ? 'border-amber-500/45 bg-amber-500/10 shadow-xs'
                          : 'border-zinc-800/70 bg-[#121218] hover:border-zinc-700 hover:bg-[#16161e]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <Icon
                            className={`size-4 shrink-0 ${
                              isSelected ? 'text-amber-400' : 'text-zinc-500'
                            }`}
                          />
                          <span className="truncate text-sm font-semibold text-zinc-100">
                            {item.name}
                          </span>
                        </div>

                        {ping && (
                          <span
                            className={`shrink-0 font-mono text-xs tabular-nums ${
                              ping.online ? 'text-emerald-400' : 'text-red-400'
                            }`}
                          >
                            ● {ping.online ? `${ping.latencyMs ?? 1}ms` : 'off'}
                          </span>
                        )}
                      </div>

                      {item.host && (
                        <div className="mt-1 truncate font-mono text-xs text-zinc-400">
                          {item.sshUser ? `${item.sshUser}@` : ''}
                          {item.host}
                          {item.sshPort && item.sshPort !== 22 ? `:${item.sshPort}` : ''}
                        </div>
                      )}

                      <div className="mt-2 flex items-center justify-between gap-2 text-xs text-zinc-400">
                        <span className="truncate">
                          {cleanRedundantGroup(item.group, item.organization, item.provider) ||
                            (item.provider &&
                            item.provider.toLowerCase() !== item.name.toLowerCase()
                              ? item.provider
                              : messages.kinds[item.kind])}
                        </span>
                        {billingPill}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </section>

      {/* COLUMN 3: Contextual 360° Inspector */}
      <main className="flex-1 overflow-y-auto bg-[#09090c] p-5">
        {!activeAsset ? (
          <div className="flex h-full items-center justify-center text-center text-xs text-zinc-500">
            <p className="max-w-sm">{ins.emptySelect}</p>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-5 pb-8">
            {/* Inspector Header & Direct Login Bar */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-800/80 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold tracking-tight text-zinc-50">
                    {activeAsset.name}
                  </h2>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-xs font-bold uppercase ${
                      ENV_BADGES[activeAsset.environment] || ENV_BADGES.prod
                    }`}
                  >
                    {activeAsset.environment}
                  </span>
                  <span className="rounded-md bg-zinc-800 px-2 py-0.5 text-xs font-semibold text-zinc-100">
                    {normalizeOrgName(activeAsset.organization)}
                  </span>
                  {activeAsset.provider &&
                    activeAsset.provider.toLowerCase() !== activeAsset.name.toLowerCase() && (
                      <span className="rounded-md bg-zinc-800/90 px-2 py-0.5 text-xs text-zinc-300">
                        {activeAsset.provider}
                      </span>
                    )}
                  {cleanRedundantGroup(
                    activeAsset.group,
                    activeAsset.organization,
                    activeAsset.provider
                  ) && (
                    <span className="rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-300">
                      {cleanRedundantGroup(
                        activeAsset.group,
                        activeAsset.organization,
                        activeAsset.provider
                      )}
                    </span>
                  )}
                </div>

                {(activeAsset.specs || activeAsset.region) && (
                  <p className="mt-1 text-xs text-zinc-400">
                    {[activeAsset.region, activeAsset.specs].filter(Boolean).join(' • ')}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {activeAsset.host && (
                  <button
                    type="button"
                    onClick={() => onOpenSsh(activeAsset.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 transition-colors cursor-pointer"
                  >
                    <Terminal className="size-3.5 stroke-[2.5]" />
                    {messages.infra.openTerminal}
                  </button>
                )}

                {activeAsset.host && vault.unlocked && primarySshSecretCred && (
                  <button
                    type="button"
                    onClick={handleDirectSshWithSecret}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 transition-colors cursor-pointer"
                  >
                    <LogIn className="size-3.5" />
                    {ins.directLoginSshSecret}
                  </button>
                )}

                {activeAsset.panelUrl && (
                  <button
                    type="button"
                    onClick={() => onOpenExternal(activeAsset.panelUrl)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-[#14141c] px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                  >
                    <ExternalLink className="size-3.5" />
                    <span>{messages.infra.openPanel}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onEditAsset(activeAsset)}
                  className="rounded-xl border border-zinc-800 bg-[#14141c] p-2 text-zinc-300 hover:bg-zinc-800 cursor-pointer"
                >
                  <Pencil className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteAsset(activeAsset)}
                  className="rounded-xl border border-zinc-800 bg-[#14141c] p-2 text-zinc-400 hover:border-red-500/40 hover:text-red-400 cursor-pointer"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </div>

            {/* LIVE CONNECTION HEALTH & SSH AUTH DIAGNOSTICS */}
            {(activeAsset.host || activeAsset.panelUrl) && (
              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  {ins.sectionHealth}
                </h3>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-[#111117] p-3.5 text-xs">
                  <div className="space-y-1">
                    {!activePing ? (
                      <div className="flex items-center gap-2 text-zinc-400">
                        <span className="size-2.5 rounded-full bg-zinc-600 animate-pulse" />
                        <span>{ins.healthUntested}</span>
                      </div>
                    ) : activePing.online ? (
                      <>
                        <div className="flex flex-wrap items-center gap-2 font-medium text-emerald-400">
                          <span className="size-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]" />
                          <span>
                            {activePing.authStatus === 'web_ok'
                              ? t('inspector.healthWebOk', { ms: activePing.latencyMs ?? 1 })
                              : t('inspector.healthTcpOk', {
                                  port: activePing.port,
                                  ms: activePing.latencyMs ?? 1
                                })}
                          </span>
                          {activePing.sshBanner && (
                            <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-xs text-zinc-300">
                              {activePing.sshBanner}
                            </span>
                          )}
                        </div>
                        {activePing.authStatus === 'ssh_auth_ok' && (
                          <div className="flex items-center gap-1.5 text-emerald-300">
                            <CheckCircle2 className="size-3.5" />
                            <span>
                              {t('inspector.authOkBadge', {
                                info: activePing.remoteInfo || 'SSH OK'
                              })}
                            </span>
                          </div>
                        )}
                        {activePing.authStatus === 'ssh_auth_failed' && (
                          <div className="flex items-center gap-1.5 text-amber-300">
                            <AlertTriangle className="size-3.5" />
                            <span>{ins.authFailedBadge}</span>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="flex items-center gap-2 text-red-400">
                        <span className="size-2.5 rounded-full bg-red-400" />
                        <span>
                          {t('inspector.healthOffline', {
                            error: activePing.error || 'timeout'
                          })}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={probingId === activeAsset.id}
                      onClick={() => onProbeOne(activeAsset.id, Boolean(activeAsset.host))}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
                    >
                      <Activity className="size-3.5 text-emerald-400" />
                      {probingId === activeAsset.id
                        ? ins.testingAuth
                        : activeAsset.host
                        ? ins.testSshAuthBtn
                        : messages.infra.probeOne}
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* Section 1: SSH Command & Endpoint */}
            {activeAsset.host && (
              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  {ins.sectionConnection}
                </h3>
                <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-[#111117] px-3.5 py-2.5 font-mono text-xs">
                  <span className="truncate text-emerald-300">
                    {buildSshCommandPreview(activeAsset)}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText(buildSshCommandPreview(activeAsset))}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-zinc-800 px-2.5 py-1 font-sans text-xs font-medium text-zinc-200 hover:bg-zinc-700 cursor-pointer"
                  >
                    <Copy className="size-3" /> {messages.common.copy}
                  </button>
                </div>
              </section>
            )}

            {/* Section 2: Linked ~/.ssh Key + Active Mac Tunnels for this Host */}
            {activeAsset.host && (
              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  {ins.sectionKeyAndTunnels}
                </h3>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="rounded-xl border border-zinc-800/90 bg-[#111117] p-3.5 text-xs">
                    {linkedKey ? (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 font-semibold text-zinc-100">
                            <KeyRound className="size-3.5 text-amber-400" />
                            {humanizeKeyName(linkedKey.name, linkedKey.comment)}
                          </span>
                          <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-xs text-amber-300">
                            {linkedKey.algorithm}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          {linkedKey.permissionsSecure ? (
                            <span className="inline-flex items-center gap-1 text-emerald-400">
                              <ShieldCheck className="size-3.5" /> {linkedKey.permissionsOctal} ✓
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-400">
                              <AlertTriangle className="size-3.5" /> {linkedKey.permissionsOctal}
                            </span>
                          )}
                          <span className="text-zinc-500">•</span>
                          <span className="text-zinc-400">
                            {linkedKey.loadedInAgent
                              ? messages.ssh.inAgent
                              : messages.ssh.notInAgent}
                          </span>
                        </div>
                        {linkedKey.publicKey && (
                          <button
                            type="button"
                            onClick={() => copyText(linkedKey.publicKey)}
                            className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-amber-400 hover:underline cursor-pointer"
                          >
                            <Copy className="size-3" /> {messages.ssh.copyPub}
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="text-zinc-500">
                        {activeAsset.sshKeyPath ? (
                          <span className="font-mono text-zinc-300">{activeAsset.sshKeyPath}</span>
                        ) : (
                          ins.noLinkedKey
                        )}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-zinc-800/90 bg-[#111117] p-3.5 text-xs">
                    {activeTunnels.length > 0 ? (
                      <div className="space-y-1.5">
                        {activeTunnels.map((tun) => (
                          <div key={tun.pid} className="space-y-0.5">
                            <div className="flex items-center gap-1.5 font-medium text-sky-300">
                              <Cable className="size-3.5" />
                              <span>PID {tun.pid}</span>
                            </div>
                            <div className="font-mono text-xs text-zinc-300">
                              {tun.tunnels?.length ? tun.tunnels.join(', ') : tun.commandLine}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-zinc-500">{ins.noActiveTunnelHere}</p>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* Section 3: Linked Vault Credentials (BOTH Shared Provider Account & Specific Item!) */}
            <section className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  {t('inspector.sectionLinkedVault', { count: linkedCredentials.length })}
                </h3>
                {vault.unlocked && (
                  <div className="flex flex-wrap items-center gap-2">
                    {activeAsset.provider && (
                      <button
                        type="button"
                        onClick={() =>
                          onQuickAddCredentialForAsset({
                            ...activeAsset,
                            shareEntireAccount: true
                          })
                        }
                        className="rounded-lg border border-amber-500/35 bg-amber-500/12 px-2.5 py-1 text-xs font-semibold text-amber-300 hover:bg-amber-500/25 cursor-pointer"
                      >
                        {t('inspector.addProviderCredBtn', {
                          provider: activeAsset.provider,
                          org: normalizeOrgName(activeAsset.organization)
                        })}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onQuickAddCredentialForAsset({
                          ...activeAsset,
                          shareEntireAccount: false
                        })
                      }
                      className="text-xs font-medium text-zinc-300 hover:text-amber-300 cursor-pointer"
                    >
                      {ins.addCredForAsset}
                    </button>
                  </div>
                )}
              </div>

              {!vault.unlocked ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-amber-500/8 p-3.5 text-xs">
                  <span className="flex items-center gap-2 text-amber-200/90">
                    <Lock className="size-4 shrink-0 text-amber-400" />
                    {ins.vaultLockedInline}
                  </span>
                  {vault.keychainSaved ? (
                    <button
                      type="button"
                      onClick={onUnlockKeychain}
                      className="rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-zinc-950 hover:bg-amber-400 cursor-pointer"
                    >
                      {messages.sidebar.quickUnlockKeychain}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onGoToVault}
                      className="rounded-lg border border-amber-500/40 px-3 py-1.5 font-medium text-amber-300 hover:bg-amber-500/15 cursor-pointer"
                    >
                      {messages.vaultView.unlockBtn}
                    </button>
                  )}
                </div>
              ) : linkedCredentials.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-800/80 bg-[#101015] p-4 text-xs text-zinc-400">
                  {t('inspector.noLinkedVault', {
                    provider: activeAsset.provider || activeAsset.name,
                    org: normalizeOrgName(activeAsset.organization)
                  })}
                </div>
              ) : (
                <div className="space-y-2">
                  {linkedCredentials.map((cred) => {
                    const rev = revealedSecrets[cred.id];
                    const loginUrl = cred.url || activeAsset.panelUrl;
                    const isShared = cred.linkScope === 'shared_account';
                    return (
                      <div
                        key={cred.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800/90 bg-[#121218] px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-zinc-100">{cred.title}</span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-xs font-medium ${
                                isShared
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-zinc-800 text-amber-300'
                              }`}
                            >
                              {isShared
                                ? t('inspector.sharedAccountBadge', {
                                    provider: activeAsset.provider || cred.systemName,
                                    org: normalizeOrgName(cred.organization)
                                  })
                                : ins.specificAssetBadge}
                            </span>
                          </div>
                          <div className="mt-0.5 font-mono text-xs text-zinc-400">
                            {cred.username ? `${cred.username} • ` : ''}
                            {rev ? (
                              <span className="text-emerald-300">{rev.secret}</span>
                            ) : (
                              '••••••••••••••'
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {cred.username && (
                            <button
                              type="button"
                              onClick={() => copyText(cred.username)}
                              className="rounded-lg border border-zinc-700/80 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-800 cursor-pointer"
                            >
                              User
                            </button>
                          )}
                          {cred.hasSecret && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleToggleRevealLinked(cred.id)}
                                className="rounded-lg border border-zinc-700/80 bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800 cursor-pointer"
                              >
                                {rev ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCopyLinkedSecret(cred.id)}
                                className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1 font-semibold text-amber-300 ring-1 ring-amber-500/30 hover:bg-amber-500 hover:text-zinc-950 transition-colors cursor-pointer"
                              >
                                <Copy className="size-3" />
                                {messages.vaultView.copySecret}
                              </button>
                            </>
                          )}
                          {loginUrl && cred.hasSecret && (
                            <button
                              type="button"
                              onClick={() => handleDirectWebLogin(cred, activeAsset.panelUrl)}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-1 font-semibold text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
                            >
                              <LogIn className="size-3" />
                              Login ↗
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Section 4: Cost, Renewal & Notes */}
            <section className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                {ins.sectionBillingNotes}
              </h3>

              <div className="space-y-3 rounded-xl border border-zinc-800/90 bg-[#111117] p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono text-zinc-200 tabular-nums">
                    {activeAsset.costAmount > 0 && activeAsset.billingCycle !== 'free' ? (
                      <>
                        <span className="text-sm font-bold text-amber-300">
                          {formatCurrency(
                            activeAsset.costAmount,
                            activeAsset.costCurrency,
                            locale
                          )}
                        </span>
                        <span className="text-zinc-500">
                          {' '}
                          • {messages.cycles[activeAsset.billingCycle] || activeAsset.billingCycle}
                        </span>
                        {activeAsset.costCurrency !== 'BRL' && (
                          <span className="ml-2 text-emerald-400">
                            (≈{' '}
                            {formatCurrency(
                              computeAssetMonthlyBrl(activeAsset, settings),
                              'BRL',
                              locale
                            )}
                            /mês)
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-zinc-500">{messages.cycles.free}</span>
                    )}
                  </div>

                  {activeAsset.nextRenewal && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-xs text-amber-300">
                      <CalendarClock className="size-3" />
                      {activeAsset.nextRenewal}
                    </span>
                  )}
                </div>

                {activeAsset.notes && (
                  <p className="whitespace-pre-wrap border-t border-zinc-800/80 pt-3 leading-relaxed text-zinc-300">
                    {activeAsset.notes}
                  </p>
                )}

                {normalizeTags(activeAsset.tags).length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {normalizeTags(activeAsset.tags).map((tg) => (
                      <span
                        key={tg}
                        className={`rounded-md border px-2 py-0.5 text-xs ${getTagPalette(tg).badge}`}
                      >
                        #{tg}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}

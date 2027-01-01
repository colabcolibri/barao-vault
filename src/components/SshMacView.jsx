import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyRound,
  Copy,
  ShieldCheck,
  AlertTriangle,
  Download,
  Square,
  CheckCircle2,
  Search,
  ChevronDown,
  ChevronRight,
  Laptop,
  Server,
  ArrowRight,
  Info,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import { humanizeKeyName } from '../utils/vaultFilters';

export function SshMacView({
  ssh,
  assets,
  onImportHosts,
  onKillConnection,
  onFixKeyPerms,
  onInspectAsset,
  t,
  messages
}) {
  const s = messages.ssh;
  const connections = ssh?.activeConnections || [];
  const keys = ssh?.keys || [];
  const configHosts = ssh?.configHosts || [];
  const unimported = configHosts.filter((h) => !h.alreadyImported);

  const [subTab, setSubTab] = useState('keys'); // 'keys' | 'active' | 'discovery'
  const [keySearch, setKeySearch] = useState('');
  const [selectedKeyPath, setSelectedKeyPath] = useState(null);
  const [showTechDetails, setShowTechDetails] = useState(false);

  const filteredKeys = useMemo(() => {
    const q = keySearch.trim().toLowerCase();
    return keys.filter((k) => {
      if (!q) return true;
      const friendly = humanizeKeyName(k.name, k.comment).toLowerCase();
      const used = [...(k.usedByAssets || []), ...(k.usedByConfigHosts || [])]
        .join(' ')
        .toLowerCase();
      return (
        friendly.includes(q) ||
        k.name.toLowerCase().includes(q) ||
        (k.comment || '').toLowerCase().includes(q) ||
        used.includes(q)
      );
    });
  }, [keys, keySearch]);

  useEffect(() => {
    if (filteredKeys.length === 0) return;
    if (!filteredKeys.some((k) => k.privatePath === selectedKeyPath)) {
      setSelectedKeyPath(filteredKeys[0].privatePath);
    }
  }, [filteredKeys, selectedKeyPath]);

  useEffect(() => {
    setShowTechDetails(false);
  }, [selectedKeyPath]);

  const activeKey = useMemo(
    () => filteredKeys.find((k) => k.privatePath === selectedKeyPath) || null,
    [filteredKeys, selectedKeyPath]
  );

  const assetsByNameLower = useMemo(() => {
    const map = {};
    for (const a of assets || []) {
      map[a.name.toLowerCase()] = a;
    }
    return map;
  }, [assets]);

  async function copyText(val) {
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      toast.success(messages.common.copied);
    } catch {
      // ignore
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#09090c]">
      {/* Top Page Header + Simple Friendly Sub-Tabs */}
      <div className="shrink-0 space-y-3 border-b border-zinc-800/80 bg-[#0c0c11] px-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-zinc-100">{s.pageTitle}</h2>
            <p className="text-xs text-zinc-400">{s.pageSubtitle}</p>
          </div>

          {unimported.length > 0 && subTab !== 'discovery' && (
            <button
              type="button"
              onClick={() => setSubTab('discovery')}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/12 px-3.5 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 transition-colors cursor-pointer"
            >
              <Download className="size-4" />
              <span>{t('ssh.configBannerTitle', { count: unimported.length })}</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubTab('keys')}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
              subTab === 'keys'
                ? 'bg-amber-500 text-zinc-950 shadow-xs'
                : 'border border-zinc-800 bg-[#14141b] text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            {t('ssh.tabKeys', { count: keys.length })}
          </button>

          <button
            type="button"
            onClick={() => setSubTab('active')}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
              subTab === 'active'
                ? 'bg-amber-500 text-zinc-950 shadow-xs'
                : 'border border-zinc-800 bg-[#14141b] text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            <span>{t('ssh.tabActive', { count: connections.length })}</span>
            {connections.length > 0 && (
              <span
                className={`size-2 rounded-full ${
                  subTab === 'active' ? 'bg-zinc-950' : 'bg-sky-400 animate-pulse'
                }`}
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => setSubTab('discovery')}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
              subTab === 'discovery'
                ? 'bg-amber-500 text-zinc-950 shadow-xs'
                : 'border border-zinc-800 bg-[#14141b] text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            <span>{t('ssh.tabDiscovery', { count: configHosts.length })}</span>
            {unimported.length > 0 && subTab !== 'discovery' && (
              <span className="rounded-full bg-amber-500/25 px-2 py-0.5 text-xs text-amber-300">
                +{unimported.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* TAB 1: MINHAS CHAVES (Clean Master-Detail, Human-Friendly!) */}
      {subTab === 'keys' && (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Left Master List */}
          <section className="flex w-84 shrink-0 flex-col border-r border-zinc-800/80 bg-[#0d0d12] xl:w-96">
            <div className="border-b border-zinc-800/80 p-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-500" />
                <input
                  value={keySearch}
                  onChange={(e) => setKeySearch(e.target.value)}
                  placeholder={s.searchKeysPlaceholder}
                  className="w-full rounded-xl border border-zinc-800 bg-[#14141c] py-2 pl-9 pr-8 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-amber-500/50"
                />
                {keySearch && (
                  <button
                    type="button"
                    onClick={() => setKeySearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 cursor-pointer"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
              {filteredKeys.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-400">
                  {s.noKeys}
                </div>
              ) : (
                filteredKeys.map((k) => {
                  const isSelected = activeKey?.privatePath === k.privatePath;
                  const friendlyTitle = humanizeKeyName(k.name, k.comment);
                  const usedServers = Array.from(
                    new Set([...(k.usedByAssets || []), ...(k.usedByConfigHosts || [])])
                  );

                  return (
                    <div
                      key={k.privatePath}
                      onClick={() => setSelectedKeyPath(k.privatePath)}
                      className={`rounded-xl border p-3.5 transition-all cursor-pointer ${
                        isSelected
                          ? 'border-amber-500/45 bg-amber-500/12 shadow-xs'
                          : 'border-zinc-800/70 bg-[#121218] hover:border-zinc-700 hover:bg-[#171720]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <KeyRound
                            className={`size-4 shrink-0 ${
                              isSelected ? 'text-amber-400' : 'text-zinc-500'
                            }`}
                          />
                          <span className="truncate text-sm font-semibold text-zinc-100">
                            {friendlyTitle}
                          </span>
                        </div>

                        {k.permissionsSecure ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-xs font-medium text-emerald-300">
                            <ShieldCheck className="size-3" />
                            {s.badgeSecure}
                          </span>
                        ) : (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-300">
                            <AlertTriangle className="size-3" />
                            {s.badgeNeedsFix}
                          </span>
                        )}
                      </div>

                      <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-zinc-400">
                        <span className="truncate font-mono text-zinc-500">{k.name}</span>
                        {usedServers.length > 0 ? (
                          <span className="shrink-0 rounded-md bg-zinc-900 px-2 py-0.5 text-xs text-amber-300">
                            {t('ssh.badgeUsedCount', { count: usedServers.length })}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Right Friendly Key Detail */}
          <main className="flex-1 overflow-y-auto p-6">
            {!activeKey ? null : (
              <div className="mx-auto max-w-2xl space-y-5 pb-8">
                {/* Key Header Card */}
                <div className="bv-surface rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/12 text-amber-400">
                        <KeyRound className="size-5" />
                      </div>
                      <div>
                        <h3 className="text-lg font-bold text-zinc-50">
                          {humanizeKeyName(activeKey.name, activeKey.comment)}
                        </h3>
                        <p className="font-mono text-xs text-zinc-400">
                          {activeKey.name}
                          {activeKey.comment && activeKey.comment !== activeKey.name
                            ? ` • ${activeKey.comment}`
                            : ''}
                        </p>
                      </div>
                    </div>

                    {!activeKey.permissionsSecure && (
                      <button
                        type="button"
                        onClick={() => onFixKeyPerms(activeKey.privatePath)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 cursor-pointer"
                      >
                        <ShieldCheck className="size-4" />
                        {s.fixPermBtn}
                      </button>
                    )}
                  </div>

                  {/* Friendly Plain-Language Helper */}
                  <div className="flex items-start gap-2.5 rounded-xl border border-zinc-800/90 bg-[#0c0c10] p-3.5 text-xs leading-relaxed text-zinc-300">
                    <Info className="mt-0.5 size-4 shrink-0 text-amber-400" />
                    <p>{s.keyExplainBox}</p>
                  </div>

                  {/* Primary Action: Copy Public Key */}
                  {activeKey.publicKey ? (
                    <div className="space-y-2.5">
                      <button
                        type="button"
                        onClick={() => copyText(activeKey.publicKey)}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 text-sm font-bold text-zinc-950 shadow-sm hover:bg-amber-400 transition-colors cursor-pointer"
                      >
                        <Copy className="size-4" />
                        {s.copyPubPrimary}
                      </button>
                      <div className="truncate rounded-xl border border-zinc-800 bg-[#0a0a0e] px-3.5 py-2 font-mono text-xs text-zinc-400">
                        {activeKey.publicKey}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-zinc-800 p-3 text-xs text-zinc-500">
                      {s.noPubAvailable}
                    </div>
                  )}
                </div>

                {/* Card 2: Where this key is used */}
                <div className="bv-surface rounded-2xl p-5 space-y-3">
                  <h4 className="text-sm font-semibold text-zinc-100">{s.whereUsedTitle}</h4>
                  {(() => {
                    const linkedNames = Array.from(
                      new Set([
                        ...(activeKey.usedByAssets || []),
                        ...(activeKey.usedByConfigHosts || [])
                      ])
                    );
                    if (linkedNames.length === 0) {
                      return <p className="text-xs text-zinc-400">{s.whereUsedEmpty}</p>;
                    }
                    return (
                      <div className="space-y-2">
                        {linkedNames.map((srvName) => {
                          const existingAsset = assetsByNameLower[srvName.toLowerCase()];
                          const unimportedCfg = configHosts.find(
                            (h) =>
                              !h.alreadyImported &&
                              h.alias.toLowerCase() === srvName.toLowerCase()
                          );

                          return (
                            <div
                              key={srvName}
                              className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-[#0c0c10] px-3.5 py-2.5 text-xs"
                            >
                              <div className="flex items-center gap-2.5">
                                <Server className="size-4 text-emerald-400" />
                                <div>
                                  <div className="font-semibold text-zinc-100">{srvName}</div>
                                  {unimportedCfg && (
                                    <div className="font-mono text-xs text-zinc-400">
                                      {unimportedCfg.hostName}
                                    </div>
                                  )}
                                </div>
                              </div>

                              {existingAsset ? (
                                <button
                                  type="button"
                                  onClick={() => onInspectAsset(existingAsset.id)}
                                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 font-medium text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                                >
                                  Abrir servidor →
                                </button>
                              ) : unimportedCfg ? (
                                <button
                                  type="button"
                                  onClick={() => onImportHosts([unimportedCfg.alias])}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/15 px-3 py-1.5 font-semibold text-amber-300 ring-1 ring-amber-500/30 hover:bg-amber-500 hover:text-zinc-950 transition-colors cursor-pointer"
                                >
                                  <Download className="size-3.5" />
                                  {s.importOne}
                                </button>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>

                {/* Card 3: Progressive Disclosure — Technical Details */}
                <div className="rounded-2xl border border-zinc-800/80 bg-[#101015]">
                  <button
                    type="button"
                    onClick={() => setShowTechDetails((v) => !v)}
                    className="flex w-full items-center justify-between px-5 py-3.5 text-left text-xs font-medium text-zinc-400 hover:text-zinc-200 cursor-pointer"
                  >
                    <span>{s.techDetailsToggle}</span>
                    {showTechDetails ? (
                      <ChevronDown className="size-4" />
                    ) : (
                      <ChevronRight className="size-4" />
                    )}
                  </button>

                  {showTechDetails && (
                    <div className="space-y-2.5 border-t border-zinc-800/80 px-5 py-4 text-xs text-zinc-300">
                      <div className="flex justify-between gap-2">
                        <span className="text-zinc-500">Tipo / Criptografia:</span>
                        <span className="font-mono">
                          {activeKey.algorithm}
                          {activeKey.bits ? ` (${activeKey.bits} bits)` : ''}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-zinc-500">Arquivo no Mac:</span>
                        <span className="font-mono">{activeKey.privatePath}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-zinc-500">Proteção do arquivo:</span>
                        <span>
                          {activeKey.permissionsSecure
                            ? t('ssh.permSecure', { octal: activeKey.permissionsOctal })
                            : t('ssh.permLoose', { octal: activeKey.permissionsOctal })}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-zinc-500">Memória do Mac:</span>
                        <span>{activeKey.loadedInAgent ? s.inAgent : s.notInAgent}</span>
                      </div>
                      {activeKey.fingerprint && (
                        <div className="space-y-1 pt-1">
                          <div className="flex items-center justify-between">
                            <span className="text-zinc-500">Impressão digital (Fingerprint):</span>
                            <button
                              type="button"
                              onClick={() => copyText(activeKey.fingerprint)}
                              className="text-amber-400 hover:underline cursor-pointer"
                            >
                              {s.copyFp}
                            </button>
                          </div>
                          <div className="rounded-lg bg-[#09090c] p-2.5 font-mono text-xs text-zinc-400 break-all">
                            {activeKey.fingerprint}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </main>
        </div>
      )}

      {/* TAB 2: CONEXÕES ABERTAS AGORA (Friendly Visual Flow Cards!) */}
      {subTab === 'active' && (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="mx-auto max-w-4xl space-y-4">
            <div>
              <h3 className="text-base font-bold text-zinc-100">{s.connectionsTitle}</h3>
              <p className="text-xs text-zinc-400">{s.connectionsDesc}</p>
            </div>

            {connections.length === 0 ? (
              <div className="bv-surface flex flex-col items-center justify-center rounded-2xl p-10 text-center">
                <Laptop className="mb-3 size-8 text-emerald-400" />
                <div className="text-sm font-semibold text-zinc-100">{s.noConnectionsTitle}</div>
                <p className="mt-1 max-w-md text-xs text-zinc-400">{s.noConnections}</p>
              </div>
            ) : (
              <div className="space-y-3">
                {connections.map((conn) => (
                  <div
                    key={conn.pid}
                    className="bv-surface flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2.5 text-sm font-semibold text-zinc-100">
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-800 px-2.5 py-1 text-xs text-zinc-300">
                          <Laptop className="size-3.5 text-amber-400" />
                          {s.yourMac}
                        </span>
                        <ArrowRight className="size-4 text-emerald-400" />
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-300">
                          <Server className="size-3.5" />
                          {conn.matchedAssetName || conn.targetHost || conn.remoteEndpoint}
                        </span>
                        <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 text-xs font-medium text-sky-300">
                          {conn.kind === 'tunnel'
                            ? s.kindTunnel
                            : conn.kind === 'sftp_scp'
                            ? s.kindSftp
                            : s.kindInteractive}
                        </span>
                      </div>

                      {conn.tunnels && conn.tunnels.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {conn.tunnels.map((tun) => (
                            <span
                              key={tun}
                              className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 font-mono text-xs text-sky-300"
                            >
                              {tun}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="font-mono text-xs text-zinc-500">
                        {conn.commandLine} (PID {conn.pid})
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onKillConnection(conn)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/35 bg-red-500/12 px-3.5 py-2 text-xs font-semibold text-red-300 hover:bg-red-600 hover:text-white transition-colors cursor-pointer"
                    >
                      <Square className="size-3.5" />
                      {s.killSession}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SERVIDORES ENCONTRADOS NO MAC (~/.ssh/config) */}
      {subTab === 'discovery' && (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="mx-auto max-w-4xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-zinc-100">
                  {t('ssh.configBannerTitle', { count: configHosts.length })}
                </h3>
                <p className="text-xs text-zinc-400">{s.configBannerDesc}</p>
              </div>

              {unimported.length > 0 && (
                <button
                  type="button"
                  onClick={() => onImportHosts(null)}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-zinc-950 hover:bg-amber-400 cursor-pointer"
                >
                  <Download className="size-4" />
                  {t('ssh.importAllNew', { count: unimported.length })}
                </button>
              )}
            </div>

            {configHosts.length === 0 ? (
              <div className="bv-surface rounded-2xl p-8 text-center text-xs text-zinc-400">
                {s.noConfigHosts}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {configHosts.map((h) => (
                  <div
                    key={h.alias}
                    className="bv-surface flex items-center justify-between gap-3 rounded-2xl p-4"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="truncate text-sm font-bold text-zinc-100">{h.alias}</div>
                      <div className="truncate font-mono text-xs text-zinc-400">
                        {h.user ? `${h.user}@` : ''}
                        {h.hostName}
                        {h.port !== 22 ? `:${h.port}` : ''}
                      </div>
                      {h.identityFile && (
                        <div className="truncate text-xs text-amber-300/85">
                          Chave: {humanizeKeyName(h.identityFile.split('/').pop() || '')}
                        </div>
                      )}
                    </div>

                    {h.alreadyImported ? (
                      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500/12 px-3 py-1.5 text-xs font-medium text-emerald-300">
                        <CheckCircle2 className="size-3.5" />
                        {s.alreadyImported}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onImportHosts([h.alias])}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-300 ring-1 ring-amber-500/30 hover:bg-amber-500 hover:text-zinc-950 transition-colors cursor-pointer"
                      >
                        <Download className="size-3.5" />
                        {s.importOne}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

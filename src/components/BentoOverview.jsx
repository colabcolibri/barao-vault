import React from 'react';
import {
  Server,
  Terminal,
  Activity,
  ShieldCheck,
  AlertTriangle,
  Sparkles,
  Laptop,
  Coins,
  CalendarClock,
  Plus,
  Download,
  Lock
} from 'lucide-react';
import { formatCurrency } from '../utils/vaultFilters';

export function BentoOverview({
  snapshot,
  mcpAdmin,
  security,
  locale,
  probingAll,
  onProbeAll,
  onOpenSsh,
  onImportSsh,
  onInspectAsset,
  onGoToView,
  onNewAsset,
  t,
  messages
}) {
  const ov = messages.overview;
  const assets = snapshot.assets || [];
  const hosts = assets.filter((a) => a.host);
  const pings = snapshot.pings || {};
  const costs = snapshot.costs || {};
  const ssh = snapshot.ssh || {};
  const vault = snapshot.vault || {};
  const tunnels = ssh.activeConnections || [];
  const keys = ssh.keys || [];
  const unimported = (ssh.configHosts || []).filter((h) => !h.alreadyImported);

  const probedList = Object.values(pings);
  const onlineCount = probedList.filter((p) => p.online).length;
  const nextRenewal = (costs.upcomingRenewals || [])[0] || null;
  const byCurrency = Object.entries(costs.byCurrencyMonthly || {});

  const showOnboarding = unimported.length > 0 || !vault.initialized;
  const previewAliases = unimported
    .slice(0, 3)
    .map((h) => h.alias)
    .join(', ');

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="mx-auto w-full max-w-6xl space-y-6 pb-8">
        {/* Friendly Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-zinc-100">{ov.greeting}</h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              {t('overview.subtitle', {
                assets: assets.length,
                keys: keys.length
              })}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {assets.length > 0 && (
              <button
                type="button"
                disabled={probingAll}
                onClick={() => onProbeAll(false)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-[#14141b] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800/80 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Activity className="size-4 text-emerald-400" />
                {probingAll ? messages.infra.probing : messages.infra.probeAll}
              </button>
            )}
            <button
              type="button"
              onClick={onNewAsset}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-400 transition-colors cursor-pointer"
            >
              <Plus className="size-4 stroke-[2.5]" />
              {messages.infra.newAsset}
            </button>
          </div>
        </div>

        {/* Guided 1-Click Onboarding Cards (Only shown when helpful!) */}
        {showOnboarding && (
          <section className="space-y-2.5">
            <div className="text-xs font-semibold text-amber-400">{ov.onboardingTitle}</div>
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              {unimported.length > 0 && (
                <div className="bv-surface-gold flex flex-col justify-between gap-3 rounded-2xl p-5">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-sm font-bold text-zinc-50">
                      <Server className="size-4 text-amber-400" />
                      <span>{t('overview.onboardingSshTitle', { count: unimported.length })}</span>
                    </div>
                    <p className="text-xs leading-relaxed text-zinc-300">
                      {t('overview.onboardingSshDesc', {
                        preview:
                          unimported.length > 3 ? `${previewAliases}...` : previewAliases
                      })}
                    </p>
                  </div>
                  <div>
                    <button
                      type="button"
                      onClick={() => onImportSsh(null)}
                      className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-400 transition-colors cursor-pointer"
                    >
                      <Download className="size-4" />
                      {t('overview.onboardingSshBtn', { count: unimported.length })}
                    </button>
                  </div>
                </div>
              )}

              {!vault.initialized && (
                <div className="bv-surface flex flex-col justify-between gap-3 rounded-2xl p-5">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-sm font-bold text-zinc-50">
                      <Lock className="size-4 text-emerald-400" />
                      <span>{ov.onboardingVaultTitle}</span>
                    </div>
                    <p className="text-xs leading-relaxed text-zinc-400">
                      {ov.onboardingVaultDesc}
                    </p>
                  </div>
                  <div>
                    <button
                      type="button"
                      onClick={() => onGoToView('vault')}
                      className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-4 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 transition-colors cursor-pointer"
                    >
                      <ShieldCheck className="size-4" />
                      {ov.onboardingVaultBtn}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Main Bento Grid */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* HERO BENTO (7 cols): Servers & Status */}
          <section className="bv-surface flex flex-col justify-between rounded-2xl p-5 lg:col-span-7">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Server className="size-4 text-amber-400" />
                  <h3 className="text-sm font-bold text-zinc-100">{ov.fleetTitle}</h3>
                </div>
                {probedList.length > 0 ? (
                  <span className="rounded-full bg-emerald-500/12 px-3 py-0.5 text-xs font-medium text-emerald-400 tabular-nums">
                    {t('overview.fleetHealthy', {
                      online: onlineCount,
                      total: probedList.length
                    })}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onGoToView('infra')}
                    className="text-xs font-medium text-amber-400 hover:underline cursor-pointer"
                  >
                    {ov.viewAll}
                  </button>
                )}
              </div>

              {hosts.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-800/90 bg-zinc-950/50 p-6 text-center text-xs text-zinc-400">
                  {ov.fleetEmpty}
                </div>
              ) : (
                <div className="space-y-2">
                  {hosts.slice(0, 4).map((h) => {
                    const ping = pings[h.id];
                    return (
                      <div
                        key={h.id}
                        onClick={() => onInspectAsset(h.id)}
                        className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800/80 bg-[#0c0c10] px-4 py-3 hover:border-amber-500/35 transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`size-2.5 shrink-0 rounded-full ${
                                !ping
                                  ? 'bg-zinc-600'
                                  : ping.online
                                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]'
                                  : 'bg-red-400'
                              }`}
                            />
                            <span className="truncate text-sm font-semibold text-zinc-100">
                              {h.name}
                            </span>
                            {h.provider && (
                              <span className="rounded-md bg-zinc-900 px-2 py-0.5 text-xs text-zinc-400">
                                {h.provider}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 truncate pl-5 font-mono text-xs text-zinc-500">
                            {h.host}
                          </div>
                        </div>

                        <div
                          className="flex shrink-0 items-center gap-2.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {ping && (
                            <span
                              className={`text-xs font-medium tabular-nums ${
                                ping.online ? 'text-emerald-400' : 'text-red-400'
                              }`}
                            >
                              {ping.online ? `Online (${ping.latencyMs ?? 1}ms)` : 'Offline'}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenSsh(h.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 ring-1 ring-amber-500/30 hover:bg-amber-500 hover:text-zinc-950 transition-colors cursor-pointer"
                          >
                            <Terminal className="size-3.5" /> {ov.enterSsh}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {assets.length > 4 && (
              <div className="mt-3 border-t border-zinc-800/70 pt-3 text-right">
                <button
                  type="button"
                  onClick={() => onGoToView('infra')}
                  className="text-xs font-semibold text-amber-400 hover:text-amber-300 cursor-pointer"
                >
                  {ov.viewAll}
                </button>
              </div>
            )}
          </section>

          {/* MONTHLY SPEND CARD (5 cols) */}
          <section
            onClick={() => onGoToView('costs')}
            className="bv-surface-gold flex flex-col justify-between rounded-2xl p-5 cursor-pointer hover:brightness-110 transition-all lg:col-span-5"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                  {ov.finopsTag}
                </span>
                <Coins className="size-4 text-amber-400" />
              </div>

              <div className="mt-2 text-3xl font-black tracking-tight text-zinc-50 tabular-nums">
                {formatCurrency(costs.monthlyTotalBrl || 0, 'BRL', locale)}
                <span className="ml-1 text-xs font-normal text-zinc-400">/mês</span>
              </div>

              <div className="mt-1 text-xs text-zinc-300 tabular-nums">
                {t('overview.finopsAnnual', {
                  annual: formatCurrency(costs.annualTotalBrl || 0, 'BRL', locale)
                })}
              </div>

              {byCurrency.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {byCurrency.map(([cur, val]) => (
                    <span
                      key={cur}
                      className="rounded-lg border border-amber-500/20 bg-black/35 px-2.5 py-0.5 font-mono text-xs text-amber-200/90 tabular-nums"
                    >
                      {formatCurrency(val, cur, locale)}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-4 flex items-center justify-between rounded-xl border border-zinc-800/90 bg-[#0b0b0f]/90 px-3.5 py-2.5 text-xs">
              {nextRenewal ? (
                <span className="flex items-center gap-1.5 text-amber-300">
                  <CalendarClock className="size-4 shrink-0" />
                  <span className="truncate">
                    {t('overview.finopsNextRenewal', {
                      name: nextRenewal.assetName,
                      days: nextRenewal.daysRemaining
                    })}
                  </span>
                </span>
              ) : (
                <span className="text-zinc-400">{ov.finopsNoRenewal}</span>
              )}
              <span className="shrink-0 font-medium text-amber-400">{ov.viewAll}</span>
            </div>
          </section>

          {/* BOTTOM ROW 1: Active Connections */}
          <section
            onClick={() => onGoToView('ssh_keys')}
            className="bv-surface flex flex-col justify-between rounded-2xl p-5 hover:border-sky-500/30 transition-colors cursor-pointer lg:col-span-4"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-bold text-zinc-100">
                  <Laptop className="size-4 text-sky-400" />
                  {ov.tunnelsTitle}
                </span>
                <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 font-mono text-xs text-sky-300 tabular-nums">
                  {tunnels.length}
                </span>
              </div>

              {tunnels.length === 0 ? (
                <p className="text-xs leading-relaxed text-zinc-400">{ov.tunnelsEmpty}</p>
              ) : (
                <div className="space-y-1.5">
                  {tunnels.slice(0, 2).map((c) => (
                    <div
                      key={c.pid}
                      className="rounded-xl border border-zinc-800/80 bg-[#0b0b0f] px-3 py-2 text-xs text-sky-300"
                    >
                      {c.matchedAssetName || c.targetHost || c.remoteEndpoint}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* BOTTOM ROW 2: Health & Protection */}
          <section
            onClick={() => onGoToView('ssh_keys')}
            className="bv-surface flex flex-col justify-between rounded-2xl p-5 hover:border-emerald-500/30 transition-colors cursor-pointer lg:col-span-4"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-bold text-zinc-100">
                  <ShieldCheck className="size-4 text-emerald-400" />
                  {ov.postureTitle}
                </span>
                <span className="text-xs font-bold text-emerald-400 tabular-nums">
                  {security.score}%
                </span>
              </div>

              <div className="space-y-1.5 text-xs">
                {security.warnings.length === 0 ? (
                  <p className="text-emerald-300">{messages.security.healthy}</p>
                ) : (
                  <>
                    {security.warnings.includes('vault_uninit') && (
                      <div className="flex items-center gap-1.5 text-amber-300">
                        <AlertTriangle className="size-3.5 shrink-0" />
                        <span>{messages.security.warnVaultUninit}</span>
                      </div>
                    )}
                    {security.looseKeysCount > 0 && (
                      <div className="flex items-center gap-1.5 text-amber-300">
                        <AlertTriangle className="size-3.5 shrink-0" />
                        <span>
                          {t('security.warnLooseKeys', { count: security.looseKeysCount })}
                        </span>
                      </div>
                    )}
                    {security.overdueCount > 0 && (
                      <div className="flex items-center gap-1.5 text-red-400">
                        <AlertTriangle className="size-3.5 shrink-0" />
                        <span>{t('security.warnOverdue', { count: security.overdueCount })}</span>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </section>

          {/* BOTTOM ROW 3: Friendly AI Access Card */}
          <section
            onClick={() => onGoToView('mcp')}
            className="bv-surface-emerald flex flex-col justify-between rounded-2xl p-5 hover:brightness-110 transition-all cursor-pointer lg:col-span-4"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-bold text-zinc-100">
                  <Sparkles className="size-4 text-emerald-400" />
                  {ov.mcpTitle}
                </span>
                <span
                  className={`size-2.5 rounded-full ${
                    mcpAdmin?.policy?.enabled ? 'bg-emerald-400' : 'bg-red-400'
                  }`}
                />
              </div>

              <p className="text-xs leading-relaxed text-zinc-300">
                {mcpAdmin?.policy?.enabled ? ov.mcpSimpleActive : ov.mcpSimpleOff}
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

import React from 'react';
import {
  Search,
  ShieldCheck,
  ShieldAlert,
  Lock,
  Globe,
  RefreshCw,
  ArrowUpCircle,
  Plus
} from 'lucide-react';

export function TopBar({
  security,
  vaultStatus,
  locale,
  updateInfo,
  checkingUpdate,
  onCheckUpdates,
  onDownloadUpdate,
  onToggleLocale,
  onOpenSpotlight,
  onNewAsset,
  onLockVault,
  onRefresh,
  t,
  messages
}) {
  const isHealthy = (security?.score || 100) >= 85;

  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-zinc-800/80 bg-[#0c0c10]/90 px-4 backdrop-blur">
      {/* Left: Quick Create */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onNewAsset}
          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-semibold text-zinc-950 shadow-xs hover:bg-amber-400 transition-colors cursor-pointer"
        >
          <Plus className="size-3.5 stroke-[2.5]" />
          <span className="hidden sm:inline">{messages.infra.newAsset}</span>
        </button>
      </div>

      {/* Center: Spotlight ⌘K Trigger */}
      <button
        type="button"
        onClick={onOpenSpotlight}
        className="flex w-full max-w-md items-center justify-between gap-3 rounded-xl border border-zinc-800/90 bg-[#131319] px-3 py-1.5 text-xs text-zinc-400 hover:border-amber-500/35 hover:text-zinc-200 transition-colors cursor-pointer"
      >
        <span className="flex min-w-0 items-center gap-2 truncate">
          <Search className="size-3.5 shrink-0 text-amber-400" />
          <span className="truncate">{messages.nav.spotlightPlaceholder}</span>
        </span>
        <kbd className="shrink-0 rounded border border-zinc-700/80 bg-zinc-900 px-1.5 py-0.5 font-mono text-xs text-zinc-400">
          ⌘K
        </kbd>
      </button>

      {/* Right: Security Posture + Controls */}
      <div className="flex shrink-0 items-center gap-1.5">
        <div
          className={`hidden items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium md:inline-flex ${
            isHealthy
              ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
              : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
          }`}
        >
          {isHealthy ? (
            <ShieldCheck className="size-3.5" />
          ) : (
            <ShieldAlert className="size-3.5" />
          )}
          <span className="tabular-nums">
            {t('security.scoreBadge', { score: security?.score ?? 100 })}
          </span>
        </div>

        {vaultStatus?.unlocked && (
          <button
            type="button"
            onClick={onLockVault}
            title={messages.nav.lockNow}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300 hover:bg-amber-500/20 transition-colors cursor-pointer"
          >
            <Lock className="size-3.5" />
            <span className="hidden lg:inline">{messages.nav.lockNow}</span>
          </button>
        )}

        {updateInfo && (
          <button
            type="button"
            onClick={onDownloadUpdate}
            title={updateInfo.assetName || messages.nav.downloadNow}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.18)] hover:bg-emerald-500/25 transition-colors cursor-pointer"
          >
            <ArrowUpCircle className="size-3.5 text-emerald-400" />
            <span>{t('nav.updatePill', { version: `v${updateInfo.version}` })}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleLocale}
          title="PT / EN"
          className="inline-flex items-center gap-1 rounded-lg p-1.5 text-xs font-medium text-zinc-400 hover:bg-zinc-800/80 hover:text-zinc-100 transition-colors cursor-pointer"
        >
          <Globe className="size-3.5" />
          <span>{locale === 'pt-BR' ? 'PT' : 'EN'}</span>
        </button>

        <button
          type="button"
          onClick={onCheckUpdates}
          disabled={checkingUpdate}
          title={checkingUpdate ? messages.nav.checkingUpdates : messages.nav.checkUpdates}
          className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800/80 hover:text-amber-300 disabled:opacity-50 transition-colors cursor-pointer"
        >
          <ArrowUpCircle className={`size-3.5 ${checkingUpdate ? 'animate-pulse text-amber-400' : ''}`} />
        </button>

        <button
          type="button"
          onClick={onRefresh}
          title={messages.nav.refresh}
          className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800/80 hover:text-zinc-100 transition-colors cursor-pointer"
        >
          <RefreshCw className="size-3.5" />
        </button>
      </div>
    </header>
  );
}

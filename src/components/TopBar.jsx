import React, { useEffect, useRef, useState } from 'react';
import {
  Search,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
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
  onGoToView,
  onFixAllLooseKeys,
  onToggleLocale,
  onOpenSpotlight,
  onNewAsset,
  onLockVault,
  onRefresh,
  t,
  messages
}) {
  const [showSecurityPopover, setShowSecurityPopover] = useState(false);
  const popoverRef = useRef(null);

  const score = security?.score ?? 100;
  const pendingCount = security?.pendingCount ?? 0;
  const completedCount = security?.completedCount ?? 4;
  const totalChecks = security?.totalChecks ?? 4;
  const isHealthy = pendingCount === 0;
  const secMsg = messages.security;

  useEffect(() => {
    if (!showSecurityPopover) return undefined;
    function handleOutside(e) {
      if (popoverRef.current && !popoverRef.current.contains(e.target)) {
        setShowSecurityPopover(false);
      }
    }
    function handleEsc(e) {
      if (e.key === 'Escape') setShowSecurityPopover(false);
    }
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [showSecurityPopover]);

  const sortedChecks = [...(security?.checks || [])].sort(
    (a, b) => Number(a.ok) - Number(b.ok)
  );

  function renderCheckCopy(item) {
    if (item.id === 'vault') {
      return {
        title: item.ok ? secMsg.vaultOkTitle : secMsg.vaultPendingTitle,
        desc: item.ok ? null : secMsg.vaultPendingDesc,
        actionLabel: item.ok ? null : secMsg.vaultActionBtn,
        onAction: () => {
          setShowSecurityPopover(false);
          onGoToView?.('vault');
        }
      };
    }
    if (item.id === 'ssh_keys') {
      return {
        title: item.ok
          ? secMsg.sshOkTitle
          : t('security.sshPendingTitle', { count: item.count || 1 }),
        desc: item.ok ? null : secMsg.sshPendingDesc,
        actionLabel: item.ok ? null : secMsg.sshFixNowBtn,
        secondaryLabel: item.ok ? null : secMsg.sshViewBtn,
        onAction: () => {
          onFixAllLooseKeys?.(item.loosePaths || []);
        },
        onSecondary: () => {
          setShowSecurityPopover(false);
          onGoToView?.('ssh_keys');
        }
      };
    }
    if (item.id === 'renewals') {
      return {
        title: item.ok
          ? secMsg.renewalsOkTitle
          : t('security.renewalsPendingTitle', { count: item.count || 1 }),
        desc: item.ok ? null : secMsg.renewalsPendingDesc,
        actionLabel: item.ok ? null : secMsg.renewalsActionBtn,
        onAction: () => {
          setShowSecurityPopover(false);
          onGoToView?.('costs');
        }
      };
    }
    return {
      title: item.ok ? secMsg.mcpOkTitle : secMsg.mcpPendingTitle,
      desc: item.ok ? null : secMsg.mcpPendingDesc,
      actionLabel: item.ok ? null : secMsg.mcpActionBtn,
      onAction: () => {
        setShowSecurityPopover(false);
        onGoToView?.('mcp');
      }
    };
  }

  return (
    <header className="relative z-30 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-zinc-800/80 bg-[#0c0c10]/90 px-4 backdrop-blur">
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

      {/* Right: Interactive Protection Checklist + Controls */}
      <div className="flex shrink-0 items-center gap-1.5">
        <div ref={popoverRef} className="relative">
          <button
            type="button"
            onClick={() => setShowSecurityPopover((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
              isHealthy
                ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                : 'border-amber-500/35 bg-amber-500/12 text-amber-300 hover:bg-amber-500/20'
            }`}
          >
            {isHealthy ? (
              <ShieldCheck className="size-3.5" />
            ) : (
              <ShieldAlert className="size-3.5" />
            )}
            <span className="tabular-nums">
              {isHealthy
                ? t('security.scoreBadge', { score })
                : t('security.scoreBadgePending', { score, count: pendingCount })}
            </span>
            <ChevronDown
              className={`size-3.5 opacity-75 transition-transform ${
                showSecurityPopover ? 'rotate-180' : ''
              }`}
            />
          </button>

          {showSecurityPopover && (
            <div className="absolute right-0 mt-2 w-96 max-w-[calc(100vw-2rem)] rounded-2xl border border-zinc-700/90 bg-[#121218] p-4 shadow-2xl">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-zinc-100">
                  {t('security.popoverTitle', {
                    done: completedCount,
                    total: totalChecks
                  })}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                    isHealthy
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {score}%
                </span>
              </div>

              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className={`h-full rounded-full transition-all ${
                    isHealthy ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                  style={{ width: `${score}%` }}
                />
              </div>

              <p className="mt-2 text-xs text-zinc-400">
                {isHealthy ? secMsg.popoverSubHealthy : secMsg.popoverSubPending}
              </p>

              <div className="mt-3 space-y-2">
                {sortedChecks.map((item) => {
                  const copy = renderCheckCopy(item);
                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-3 ${
                        item.ok
                          ? 'border-zinc-800/80 bg-[#0c0c10]/80'
                          : 'border-amber-500/35 bg-amber-500/10'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2">
                          {item.ok ? (
                            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-400" />
                          ) : (
                            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-400" />
                          )}
                          <div>
                            <div
                              className={`text-xs font-semibold ${
                                item.ok ? 'text-zinc-300' : 'text-amber-200'
                              }`}
                            >
                              {copy.title}
                            </div>
                            {copy.desc && (
                              <p className="mt-1 text-xs leading-relaxed text-zinc-300">
                                {copy.desc}
                              </p>
                            )}
                          </div>
                        </div>

                        <span
                          className={`shrink-0 font-mono text-xs font-semibold tabular-nums ${
                            item.ok ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          {item.ok ? `${item.weight}%` : `+${item.weight}%`}
                        </span>
                      </div>

                      {!item.ok && copy.actionLabel && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 pl-6">
                          <button
                            type="button"
                            onClick={copy.onAction}
                            className="inline-flex items-center rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-amber-400 transition-colors cursor-pointer"
                          >
                            {copy.actionLabel}
                          </button>
                          {copy.secondaryLabel && (
                            <button
                              type="button"
                              onClick={copy.onSecondary}
                              className="inline-flex items-center rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
                            >
                              {copy.secondaryLabel}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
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

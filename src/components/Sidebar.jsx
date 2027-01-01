import React from 'react';
import {
  LayoutGrid,
  Server,
  Globe,
  Boxes,
  ShieldCheck,
  KeyRound,
  Coins,
  Sparkles,
  Lock,
  LockOpen,
  Building2,
  FolderGit2
} from 'lucide-react';
import { formatCurrency } from '../utils/vaultFilters';

export function Sidebar({
  appVersion,
  view,
  onViewChange,
  organizations,
  selectedOrg,
  onSelectOrg,
  vpsCount,
  domainsCount,
  systemsCount,
  tunnelsCount,
  keysCount,
  unimportedSshCount,
  looseKeysCount,
  vaultStatus,
  monthlyBrl,
  mcpEnabled,
  projects,
  selectedProject,
  onSelectProject,
  onUnlockKeychain,
  onLockVault,
  locale,
  messages
}) {
  const sb = messages.sidebar;
  const sshAttention = looseKeysCount > 0 || unimportedSshCount > 0;

  const sections = [
    {
      label: sb.secDashboard,
      items: [
        {
          id: 'overview',
          icon: LayoutGrid,
          label: messages.nav.overview
        }
      ]
    },
    {
      label: sb.secOps,
      items: [
        {
          id: 'vps',
          icon: Server,
          label: messages.nav.vps,
          badge: String(vpsCount || 0)
        },
        {
          id: 'domains',
          icon: Globe,
          label: messages.nav.domains,
          badge: String(domainsCount || 0)
        },
        {
          id: 'systems',
          icon: Boxes,
          label: messages.nav.systems,
          badge: String(systemsCount || 0)
        },
        {
          id: 'vault',
          icon: vaultStatus?.unlocked ? LockOpen : ShieldCheck,
          label: messages.nav.vault,
          badge: String(vaultStatus?.itemsCount || 0),
          badgeHighlight: vaultStatus?.unlocked ? 'emerald' : null
        },
        {
          id: 'ssh_keys',
          icon: KeyRound,
          label: messages.nav.sshKeys,
          badge: tunnelsCount > 0 ? `${keysCount} • ${tunnelsCount}` : String(keysCount),
          badgeHighlight: tunnelsCount > 0 ? 'sky' : sshAttention ? 'amber' : null
        }
      ]
    },
    {
      label: sb.secGov,
      items: [
        {
          id: 'costs',
          icon: Coins,
          label: messages.nav.costs,
          badge: monthlyBrl > 0 ? formatCurrency(monthlyBrl, 'BRL', locale) : null,
          badgeHighlight: 'gold'
        },
        {
          id: 'mcp',
          icon: Sparkles,
          label: messages.nav.mcp,
          dot: mcpEnabled ? 'emerald' : 'red'
        }
      ]
    }
  ];

  return (
    <aside className="flex w-60 shrink-0 flex-col justify-between border-r border-zinc-800/80 bg-[#0d0d11] select-none">
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3.5">
        {/* Brand Header */}
        <div className="mb-3.5 flex items-center gap-3 px-1 pt-0.5">
          <div className="relative shrink-0">
            <img
              src="/barao-vault-logo.png"
              alt={messages.brand.title}
              className="size-10 rounded-xl object-cover ring-1 ring-amber-500/40 shadow-[0_0_16px_rgba(245,158,11,0.18)]"
            />
            <span
              className={`absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-[#0d0d11] ${
                vaultStatus?.unlocked ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="truncate text-sm font-bold tracking-tight text-zinc-100">
                {messages.brand.title}
              </h1>
              <span className="font-mono text-xs text-zinc-500">v{appVersion}</span>
            </div>
            <p className="truncate text-xs text-amber-400/90">
              {vaultStatus?.unlocked ? messages.brand.vaultUnlocked : messages.brand.vaultLocked}
            </p>
          </div>
        </div>

        {/* TOP-LEVEL ORGANIZATION SWITCHER (Colibri / Phomenta / Pessoal) */}
        <div className="mb-4 rounded-xl border border-zinc-800/90 bg-[#13131a] p-2">
          <div className="mb-1.5 flex items-center gap-1.5 px-1 text-xs font-semibold text-zinc-400">
            <Building2 className="size-3.5 text-amber-400" />
            <span>{sb.orgLabel}</span>
          </div>
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => onSelectOrg('')}
              className={`truncate rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                !selectedOrg
                  ? 'bg-amber-500 text-zinc-950 shadow-xs'
                  : 'bg-[#0c0c10] text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {sb.allOrgs}
            </button>
            {(organizations || []).map((org) => {
              const active = selectedOrg === org.key;
              return (
                <button
                  key={org.key}
                  type="button"
                  onClick={() => onSelectOrg(active ? '' : org.key)}
                  className={`flex items-center justify-between gap-1 truncate rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-zinc-950 shadow-xs'
                      : 'bg-[#0c0c10] text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100'
                  }`}
                >
                  <span className="truncate">{org.name}</span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      active ? 'text-zinc-900' : 'text-zinc-500'
                    }`}
                  >
                    {org.assetsCount}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Navigation Groups */}
        <nav className="space-y-5">
          {sections.map((sec) => (
            <div key={sec.label}>
              <div className="mb-1.5 px-2 text-xs font-semibold text-zinc-500">
                {sec.label}
              </div>
              <div className="space-y-1">
                {sec.items.map((item) => {
                  const Icon = item.icon;
                  const active = view === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onViewChange(item.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-all cursor-pointer ${
                        active
                          ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30 shadow-xs'
                          : 'text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-100'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5 truncate">
                        <Icon
                          className={`size-4 shrink-0 ${
                            active ? 'text-amber-400' : 'text-zinc-500'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>

                      {item.dot && (
                        <span
                          className={`size-2 shrink-0 rounded-full ${
                            item.dot === 'emerald'
                              ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.7)]'
                              : 'bg-red-400'
                          }`}
                        />
                      )}

                      {item.badge && (
                        <span
                          className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-xs tabular-nums ${
                            item.badgeHighlight === 'sky'
                              ? 'bg-sky-500/15 text-sky-300'
                              : item.badgeHighlight === 'emerald'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : item.badgeHighlight === 'amber'
                              ? 'bg-amber-500/20 text-amber-300'
                              : item.badgeHighlight === 'gold'
                              ? 'text-amber-300/90'
                              : 'bg-zinc-900 text-zinc-400'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {/* Project Workspace Quick Filter */}
          {projects && projects.length > 0 && (
            <div>
              <div className="mb-1.5 px-2 text-xs font-semibold text-zinc-500">
                {sb.secProjects}
              </div>
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => onSelectProject('')}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-xs transition-colors cursor-pointer ${
                    !selectedProject
                      ? 'bg-zinc-800/80 font-medium text-zinc-100'
                      : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                  }`}
                >
                  <span className="truncate">{sb.allProjects}</span>
                </button>
                {projects.slice(0, 6).map((p) => {
                  const isProj = selectedProject === p.key;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => {
                        onSelectProject(isProj ? '' : p.key);
                        if (
                          view !== 'vps' &&
                          view !== 'domains' &&
                          view !== 'systems' &&
                          view !== 'costs' &&
                          view !== 'vault'
                        ) {
                          onViewChange('systems');
                        }
                      }}
                      className={`flex w-full items-center justify-between gap-1.5 rounded-lg px-3 py-1.5 text-xs transition-colors cursor-pointer ${
                        isProj
                          ? 'bg-amber-500/15 font-medium text-amber-300'
                          : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2 truncate">
                        <FolderGit2 className="size-3.5 shrink-0 text-zinc-500" />
                        <span className="truncate">{p.name}</span>
                      </span>
                      <span className="font-mono text-xs text-zinc-500 tabular-nums">
                        {p.assetsCount + p.vaultCount}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </nav>
      </div>

      {/* Vault Status Footer */}
      <div className="border-t border-zinc-800/80 p-3.5">
        <div className="rounded-xl border border-zinc-800/90 bg-[#121218] p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-zinc-300">
              {!vaultStatus?.initialized
                ? sb.vaultFooterUninit
                : vaultStatus.unlocked
                ? sb.vaultFooterUnlocked
                : sb.vaultFooterLocked}
            </span>
            {vaultStatus?.unlocked ? (
              <button
                type="button"
                onClick={onLockVault}
                className="shrink-0 text-amber-400 hover:text-amber-300 cursor-pointer"
                title={messages.nav.lockNow}
              >
                <Lock className="size-4" />
              </button>
            ) : null}
          </div>

          {vaultStatus?.initialized && !vaultStatus?.unlocked && vaultStatus?.keychainSaved && (
            <button
              type="button"
              onClick={onUnlockKeychain}
              className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 transition-colors cursor-pointer"
            >
              <KeyRound className="size-3.5" />
              {sb.quickUnlockKeychain}
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}

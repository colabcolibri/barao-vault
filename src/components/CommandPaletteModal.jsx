import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Server,
  KeyRound,
  ShieldCheck,
  Plus,
  Activity,
  Download,
  ArrowUpCircle,
  Lock,
  Terminal,
  Copy
} from 'lucide-react';
import { toast } from 'sonner';

export function CommandPaletteModal({
  open,
  onClose,
  assets,
  vaultItems,
  sshKeys,
  vaultUnlocked,
  onSelectAsset,
  onOpenSsh,
  onSelectVaultItem,
  onNewAsset,
  onNewVaultItem,
  onProbeAll,
  onImportSsh,
  onCheckUpdates,
  onLockVault,
  messages
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);
  const sp = messages.spotlight;

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = [];

    const actions = [
      {
        id: 'act:new-asset',
        section: sp.groupActions,
        icon: Plus,
        title: sp.actNewAsset,
        sub: 'VPS, DNS, DB, Cloud, SaaS',
        run: () => onNewAsset()
      },
      {
        id: 'act:new-cred',
        section: sp.groupActions,
        icon: ShieldCheck,
        title: sp.actNewCred,
        sub: 'AES-256-GCM',
        run: () => onNewVaultItem()
      },
      {
        id: 'act:probe',
        section: sp.groupActions,
        icon: Activity,
        title: sp.actProbeAll,
        sub: 'TCP Ping',
        run: () => onProbeAll()
      },
      {
        id: 'act:import-ssh',
        section: sp.groupActions,
        icon: Download,
        title: sp.actImportSsh,
        sub: '~/.ssh/config',
        run: () => onImportSsh()
      },
      {
        id: 'act:check-updates',
        section: sp.groupActions,
        icon: ArrowUpCircle,
        title: sp.actCheckUpdates,
        sub: 'GitHub Releases',
        run: () => onCheckUpdates?.()
      }
    ];

    if (vaultUnlocked) {
      actions.push({
        id: 'act:lock',
        section: sp.groupActions,
        icon: Lock,
        title: sp.actLockVault,
        sub: 'Zeroize memory',
        run: () => onLockVault()
      });
    }

    for (const act of actions) {
      if (!q || `${act.title} ${act.sub}`.toLowerCase().includes(q)) {
        list.push(act);
      }
    }

    for (const a of assets || []) {
      const hay = `${a.name} ${a.host} ${a.provider} ${a.group} ${(a.tags || []).join(' ')}`.toLowerCase();
      if (!q || hay.includes(q)) {
        list.push({
          id: `asset:${a.id}`,
          section: sp.groupAssets,
          icon: Server,
          title: a.name,
          sub: [a.host, a.provider, a.group].filter(Boolean).join(' • '),
          badge: a.host ? 'SSH' : a.kind,
          run: () => onSelectAsset(a.id),
          secondaryRun: a.host ? () => onOpenSsh(a.id) : null
        });
      }
    }

    for (const v of vaultItems || []) {
      const hay = `${v.title} ${v.systemName} ${v.username} ${v.group}`.toLowerCase();
      if (!q || hay.includes(q)) {
        list.push({
          id: `vault:${v.id}`,
          section: sp.groupVault,
          icon: ShieldCheck,
          title: v.title,
          sub: [v.systemName, v.username, v.group].filter(Boolean).join(' • '),
          badge: 'AES-256',
          run: () => onSelectVaultItem(v.id)
        });
      }
    }

    for (const k of sshKeys || []) {
      const hay = `${k.name} ${k.algorithm} ${k.comment} ${k.privatePath}`.toLowerCase();
      if (!q || hay.includes(q)) {
        list.push({
          id: `key:${k.privatePath}`,
          section: sp.groupKeys,
          icon: KeyRound,
          title: k.name,
          sub: `${k.algorithm} • ${k.privatePath}`,
          badge: k.publicKey ? '.pub' : 'SSH',
          run: async () => {
            if (k.publicKey) {
              await navigator.clipboard.writeText(k.publicKey);
              toast.success(messages.common.copied);
            }
          }
        });
      }
    }

    return list.slice(0, 24);
  }, [
    query,
    assets,
    vaultItems,
    sshKeys,
    vaultUnlocked,
    sp,
    messages.common.copied,
    onNewAsset,
    onNewVaultItem,
    onProbeAll,
    onImportSsh,
    onLockVault,
    onSelectAsset,
    onOpenSsh,
    onSelectVaultItem
  ]);

  if (!open) return null;

  function handleKeyDown(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (results.length ? (prev + 1) % results.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        results.length ? (prev - 1 + results.length) % results.length : 0
      );
    } else if (e.key === 'Enter' && results[activeIndex]) {
      e.preventDefault();
      const target = results[activeIndex];
      if ((e.metaKey || e.ctrlKey) && target.secondaryRun) {
        target.secondaryRun();
      } else {
        target.run();
      }
      onClose();
    }
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 pt-[11vh] p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-amber-500/25 bg-[#111116] shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
      >
        <div className="flex items-center gap-3 border-b border-zinc-800/90 px-4 py-3.5">
          <Search className="size-4 shrink-0 text-amber-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder={sp.inputPlaceholder}
            className="flex-1 bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 outline-none"
          />
          <kbd className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-xs text-zinc-400">
            ESC
          </kbd>
        </div>

        <div className="max-h-96 overflow-y-auto p-2">
          {results.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-500">{sp.noResults}</div>
          ) : (
            results.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === activeIndex;
              const showSection = idx === 0 || results[idx - 1].section !== item.section;

              return (
                <React.Fragment key={item.id}>
                  {showSection && (
                    <div className="px-2.5 pt-2 pb-1 text-xs font-semibold uppercase tracking-widest text-zinc-500">
                      {item.section}
                    </div>
                  )}
                  <div
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      item.run();
                      onClose();
                    }}
                    className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-xs cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-amber-500/15 text-zinc-100 ring-1 ring-amber-500/30'
                        : 'text-zinc-300 hover:bg-zinc-900/70'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Icon
                        className={`size-4 shrink-0 ${
                          isSelected ? 'text-amber-400' : 'text-zinc-500'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="truncate font-medium text-zinc-100">{item.title}</div>
                        {item.sub && (
                          <div className="truncate font-mono text-xs text-zinc-500">
                            {item.sub}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {item.secondaryRun && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            item.secondaryRun();
                            onClose();
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-xs text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                        >
                          <Terminal className="size-3" /> SSH
                        </button>
                      )}
                      {item.badge === '.pub' && (
                        <span className="inline-flex items-center gap-1 rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-xs text-amber-300">
                          <Copy className="size-2.5" /> .pub
                        </span>
                      )}
                      {item.badge && item.badge !== '.pub' && !item.secondaryRun && (
                        <span className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-xs text-zinc-400">
                          {item.badge}
                        </span>
                      )}
                    </div>
                  </div>
                </React.Fragment>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-zinc-800/80 bg-[#0c0c10] px-4 py-2 font-mono text-xs text-zinc-500">
          <div className="flex items-center gap-3">
            <span>{sp.hintNavigate}</span>
            <span>{sp.hintSelect}</span>
            <span>{sp.hintClose}</span>
          </div>
          <span className="text-amber-400/80">Barão Vault ⌘K</span>
        </div>
      </div>
    </div>
  );
}

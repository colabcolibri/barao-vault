import React, { useEffect, useState } from 'react';
import {
  Building2,
  Briefcase,
  Plus,
  Pencil,
  Trash2,
  Check,
  X
} from 'lucide-react';
import { toast } from 'sonner';

export function OrgVendorManagerModal({
  open,
  initialTab = 'orgs',
  organizations = [],
  providers = [],
  onManageOrg,
  onManageProvider,
  onClose,
  t,
  messages
}) {
  const [tab, setTab] = useState(initialTab);
  const [newName, setNewName] = useState('');
  const [editingKey, setEditingKey] = useState(null);
  const [editingValue, setEditingValue] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setTab(initialTab || 'orgs');
      setNewName('');
      setEditingKey(null);
      setEditingValue('');
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return undefined;
    function onKey(e) {
      if (e.key === 'Escape') onClose?.();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const em = messages.entityManager;

  async function handleAdd(e) {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      if (tab === 'orgs') {
        await onManageOrg({ action: 'add', name: trimmed });
      } else {
        await onManageProvider({ action: 'add', name: trimmed });
      }
      setNewName('');
    } catch (err) {
      toast.error(String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleCommitRename(oldName) {
    const trimmed = editingValue.trim();
    if (!trimmed || trimmed === oldName) {
      setEditingKey(null);
      return;
    }
    setBusy(true);
    try {
      if (tab === 'orgs') {
        await onManageOrg({ action: 'rename', name: oldName, newName: trimmed });
      } else {
        await onManageProvider({ action: 'rename', name: oldName, newName: trimmed });
      }
      setEditingKey(null);
    } catch (err) {
      toast.error(String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(name) {
    setBusy(true);
    try {
      if (tab === 'orgs') {
        await onManageOrg({ action: 'delete', name });
      } else {
        await onManageProvider({ action: 'delete', name });
      }
    } catch (err) {
      toast.error(String(err));
    } finally {
      setBusy(false);
    }
  }

  const list = tab === 'orgs' ? organizations : providers;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#111117] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-zinc-800/90 bg-gradient-to-b from-amber-500/[0.07] to-transparent px-6 py-4">
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/15 text-amber-300">
              {tab === 'orgs' ? <Building2 className="size-5" /> : <Briefcase className="size-5" />}
            </div>
            <div>
              <h3 className="text-base font-bold text-zinc-100">{em.title}</h3>
              <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">{em.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Segmented Tabs */}
        <div className="border-b border-zinc-800/80 bg-[#0d0d12] px-6 py-3">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-zinc-800 bg-[#14141c] p-1">
            <button
              type="button"
              onClick={() => {
                setTab('orgs');
                setEditingKey(null);
              }}
              className={`flex items-center justify-center gap-2 rounded-lg py-2 px-3 text-xs font-semibold transition-all cursor-pointer ${
                tab === 'orgs'
                  ? 'bg-amber-500 text-zinc-950 shadow-xs'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Building2 className="size-3.5" />
              <span>{t('entityManager.tabOrgs', { count: organizations.length })}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('providers');
                setEditingKey(null);
              }}
              className={`flex items-center justify-center gap-2 rounded-lg py-2 px-3 text-xs font-semibold transition-all cursor-pointer ${
                tab === 'providers'
                  ? 'bg-amber-500 text-zinc-950 shadow-xs'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Briefcase className="size-3.5" />
              <span>{t('entityManager.tabProviders', { count: providers.length })}</span>
            </button>
          </div>

          {/* Quick Add Row */}
          <form onSubmit={handleAdd} className="mt-3 flex items-center gap-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={tab === 'orgs' ? em.newOrgPlaceholder : em.newProviderPlaceholder}
              className="min-w-0 flex-1 rounded-xl border border-zinc-700/90 bg-[#09090c] px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-amber-500"
            />
            <button
              type="submit"
              disabled={busy || !newName.trim()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-400 disabled:opacity-45 transition-colors cursor-pointer"
            >
              <Plus className="size-3.5 stroke-[2.5]" />
              <span>{em.addBtn}</span>
            </button>
          </form>
        </div>

        {/* Entity Rows */}
        <div className="flex-1 space-y-2 overflow-y-auto p-5">
          {list.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
              {em.emptyProviders}
            </div>
          ) : (
            list.map((item) => {
              const isEditing = editingKey === item.key;
              const canDelete = tab === 'providers' || organizations.length > 1;
              return (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800/80 bg-[#15151d] px-3.5 py-2.5 transition-colors hover:border-zinc-700"
                >
                  {isEditing ? (
                    <div className="flex flex-1 items-center gap-2">
                      <input
                        autoFocus
                        value={editingValue}
                        onChange={(e) => setEditingValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleCommitRename(item.name);
                          } else if (e.key === 'Escape') {
                            e.stopPropagation();
                            setEditingKey(null);
                          }
                        }}
                        className="min-w-0 flex-1 rounded-lg border border-amber-500/70 bg-[#09090c] px-3 py-1.5 text-xs font-semibold text-zinc-100 outline-none"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleCommitRename(item.name)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400 cursor-pointer"
                      >
                        <Check className="size-3.5" />
                        <span>{em.renameSaveBtn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingKey(null)}
                        className="rounded-lg border border-zinc-700 p-1.5 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-zinc-100">{item.name}</div>
                        <div className="text-xs text-zinc-400">
                          {t('entityManager.itemsLinked', {
                            assets: item.assetsCount || 0,
                            vault: item.vaultCount || 0
                          })}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingKey(item.key);
                            setEditingValue(item.name);
                          }}
                          title={messages.common.edit}
                          className="rounded-lg border border-zinc-800 bg-[#0e0e14] p-2 text-zinc-300 hover:border-amber-500/40 hover:text-amber-300 transition-colors cursor-pointer"
                        >
                          <Pencil className="size-3.5" />
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDelete(item.name)}
                            title={tab === 'orgs' ? em.deleteOrgHint : em.deleteProviderHint}
                            className="rounded-lg border border-zinc-800 bg-[#0e0e14] p-2 text-zinc-400 hover:border-rose-500/40 hover:text-rose-300 transition-colors cursor-pointer"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-zinc-800/90 bg-[#0d0d12] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-zinc-800 px-5 py-2 text-xs font-semibold text-zinc-100 hover:bg-zinc-700 transition-colors cursor-pointer"
          >
            {em.closeBtn}
          </button>
        </div>
      </div>
    </div>
  );
}

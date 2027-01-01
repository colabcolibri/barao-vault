import React, { useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  Lock,
  KeyRound,
  Plus,
  Search,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  Pencil,
  Trash2,
  X,
  Wand2,
  Server,
  LogIn
} from 'lucide-react';
import { toast } from 'sonner';
import { getTagPalette, MASTER_LIST_WIDTH_BOUNDS, normalizeTags } from '../utils/vaultFilters';
import { PaneResizeHandle, useResizablePane } from './PaneResizeHandle';

const EMPTY_VAULT_FORM = {
  id: '',
  title: '',
  category: 'system_login',
  organization: 'Colibri',
  systemName: '',
  username: '',
  url: '',
  group: '',
  linkedAssetId: '',
  secret: '',
  extraSecret: '',
  notesLabel: '',
  tagsInput: ''
};

const ORG_PRESETS = ['Colibri', 'Phomenta', 'Pessoal'];

function generateStrongSecret(len = 24) {
  const alphabet =
    'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%^&*_-+=';
  const bytes = new Uint32Array(len);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

export function VaultView({
  vaultStatus,
  items,
  assets,
  selectedOrg,
  selectedProject,
  selectedVaultId,
  onSelectVaultId,
  pendingDraftAsset,
  onConsumePendingDraft,
  onInspectAsset,
  onInitVault,
  onUnlockVault,
  onUnlockKeychain,
  onClearKeychain,
  onLockVault,
  onRevealItem,
  onSaveItem,
  onDeleteItem,
  onOpenExternal,
  t,
  messages
}) {
  const v = messages.vaultView;
  const vf = messages.vaultForm;

  const [pass1, setPass1] = useState('');
  const [pass2, setPass2] = useState('');
  const [saveKeychain, setSaveKeychain] = useState(true);
  const [busyAuth, setBusyAuth] = useState(false);

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [revealedRecord, setRevealedRecord] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState(EMPTY_VAULT_FORM);
  const listPane = useResizablePane('bv_master_list_width', MASTER_LIST_WIDTH_BOUNDS);

  // Open modal automatically when user clicked "+ Link Credential" or "+ Shared Account Login"
  useEffect(() => {
    if (pendingDraftAsset && vaultStatus?.unlocked) {
      const org = pendingDraftAsset.organization || 'Colibri';
      const prov = pendingDraftAsset.provider || pendingDraftAsset.name || '';
      const isShared = Boolean(pendingDraftAsset.shareEntireAccount);
      setForm({
        ...EMPTY_VAULT_FORM,
        title: isShared && prov ? `Conta ${prov} (${org})` : pendingDraftAsset.name ? `Acesso ${pendingDraftAsset.name}` : '',
        organization: org,
        linkedAssetId: isShared ? '' : pendingDraftAsset.id || '',
        group: isShared ? '' : pendingDraftAsset.group || '',
        systemName: prov,
        url: pendingDraftAsset.panelUrl || '',
        category: !isShared && pendingDraftAsset.host ? 'vps_ssh' : 'system_login'
      });
      setShowModal(true);
      onConsumePendingDraft?.();
    }
  }, [pendingDraftAsset, vaultStatus?.unlocked, onConsumePendingDraft]);

  const assetsById = useMemo(() => {
    const m = {};
    for (const a of assets || []) m[a.id] = a;
    return m;
  }, [assets]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const orgNeedle = String(selectedOrg || '').trim().toLowerCase();
    const proj = String(selectedProject || '').trim().toLowerCase();
    return (items || []).filter((item) => {
      if (catFilter !== 'all' && item.category !== catFilter) return false;
      if (orgNeedle && String(item.organization || 'Colibri').trim().toLowerCase() !== orgNeedle) {
        return false;
      }
      if (proj && String(item.group || '').trim().toLowerCase() !== proj) return false;
      if (!q) return true;
      const hay = [
        item.title,
        item.organization,
        item.systemName,
        item.username,
        item.url,
        item.group,
        item.notesLabel,
        ...(item.tags || [])
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [items, search, catFilter, selectedOrg, selectedProject]);

  useEffect(() => {
    if (filteredItems.length === 0) return;
    if (!filteredItems.some((i) => i.id === selectedVaultId)) {
      onSelectVaultId(filteredItems[0].id);
    }
  }, [filteredItems, selectedVaultId, onSelectVaultId]);

  // Clear revealed secret on selection change or after 20 seconds
  useEffect(() => {
    setRevealedRecord(null);
  }, [selectedVaultId]);

  useEffect(() => {
    if (!revealedRecord) return undefined;
    const timer = setTimeout(() => setRevealedRecord(null), 20000);
    return () => clearTimeout(timer);
  }, [revealedRecord]);

  const activeItem = useMemo(
    () => filteredItems.find((i) => i.id === selectedVaultId) || null,
    [filteredItems, selectedVaultId]
  );

  async function handleSetupSubmit(e) {
    e.preventDefault();
    if (pass1 !== pass2) {
      toast.error(messages.toasts.passwordMismatch);
      return;
    }
    setBusyAuth(true);
    try {
      await onInitVault(pass1, saveKeychain);
      setPass1('');
      setPass2('');
    } catch (err) {
      toast.error(String(err));
    } finally {
      setBusyAuth(false);
    }
  }

  async function handleUnlockSubmit(e) {
    e.preventDefault();
    setBusyAuth(true);
    try {
      await onUnlockVault(pass1, saveKeychain);
      setPass1('');
      setRevealedRecord(null);
    } catch (err) {
      toast.error(String(err));
    } finally {
      setBusyAuth(false);
    }
  }

  async function handleKeychainUnlock() {
    setBusyAuth(true);
    try {
      await onUnlockKeychain();
      setRevealedRecord(null);
    } catch (err) {
      toast.error(String(err));
    } finally {
      setBusyAuth(false);
    }
  }

  async function copyText(val) {
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      toast.success(messages.common.copied);
    } catch {
      // ignore
    }
  }

  async function handleCopySecretDirect(id, field = 'secret') {
    try {
      const full =
        revealedRecord?.id === id ? revealedRecord : await onRevealItem(id);
      const val = field === 'extra' ? full.extraSecret : full.secret;
      if (val) {
        await copyText(val);
        setTimeout(() => {
          navigator.clipboard
            .readText()
            .then((cur) => {
              if (cur === val) navigator.clipboard.writeText('').catch(() => {});
            })
            .catch(() => {});
        }, 25000);
      }
    } catch (err) {
      toast.error(String(err));
    }
  }

  async function handleCopySecretAndOpenUrl(item) {
    if (!item?.url) return;
    try {
      if (item.hasSecret) {
        const full =
          revealedRecord?.id === item.id ? revealedRecord : await onRevealItem(item.id);
        if (full?.secret) {
          await navigator.clipboard.writeText(full.secret);
          toast.success(messages.inspector.copiedAndOpening);
          const sec = full.secret;
          setTimeout(() => {
            navigator.clipboard
              .readText()
              .then((cur) => {
                if (cur === sec) navigator.clipboard.writeText('').catch(() => {});
              })
              .catch(() => {});
          }, 25000);
        }
      }
      await onOpenExternal(item.url);
    } catch (err) {
      toast.error(String(err));
    }
  }

  async function handleToggleReveal(id) {
    if (revealedRecord?.id === id) {
      setRevealedRecord(null);
      return;
    }
    try {
      const full = await onRevealItem(id);
      setRevealedRecord(full);
    } catch (err) {
      toast.error(String(err));
    }
  }

  async function handleEditClick(meta) {
    try {
      const full = await onRevealItem(meta.id);
      setForm({
        id: full.id,
        title: full.title || '',
        category: full.category || 'system_login',
        organization: full.organization || 'Colibri',
        systemName: full.systemName || '',
        username: full.username || '',
        url: full.url || '',
        group: full.group || '',
        linkedAssetId: full.linkedAssetId || '',
        secret: full.secret || '',
        extraSecret: full.extraSecret || '',
        notesLabel: full.notesLabel || '',
        tagsInput: (full.tags || []).join(', ')
      });
      setShowModal(true);
    } catch (err) {
      toast.error(String(err));
    }
  }

  async function handleSaveForm(e) {
    e.preventDefault();
    try {
      const saved = await onSaveItem({
        id: form.id || '',
        title: form.title,
        category: form.category,
        organization: form.organization || 'Colibri',
        systemName: form.systemName,
        username: form.username,
        url: form.url,
        group: form.group,
        tags: normalizeTags(form.tagsInput),
        linkedAssetId: form.linkedAssetId || null,
        secret: form.secret,
        extraSecret: form.extraSecret,
        notesLabel: form.notesLabel,
        createdAt: '',
        updatedAt: ''
      });
      setShowModal(false);
      setRevealedRecord(null);
      setForm(EMPTY_VAULT_FORM);
      if (saved?.id) onSelectVaultId(saved.id);
    } catch (err) {
      toast.error(String(err));
    }
  }

  // 1. Uninitialized State
  if (!vaultStatus?.initialized) {
    return (
      <div className="flex flex-1 items-center justify-center overflow-y-auto p-6">
        <form
          onSubmit={handleSetupSubmit}
          className="bv-surface-gold w-full max-w-lg space-y-4 rounded-2xl p-6 shadow-2xl"
        >
          <div className="flex items-center gap-3">
            <img
              src="/barao-vault-logo.png"
              alt="Barão Vault"
              className="size-12 rounded-xl object-cover ring-1 ring-amber-500/40"
            />
            <div>
              <h2 className="text-base font-bold text-zinc-50">{v.setupTitle}</h2>
              <span className="text-xs text-amber-400">{messages.brand.subtitle}</span>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-zinc-400">{v.setupDesc}</p>

          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">
                {v.masterPassLabel}
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={pass1}
                onChange={(e) => setPass1(e.target.value)}
                className="w-full rounded-xl border border-zinc-700/80 bg-[#09090c] px-3 py-2 text-xs text-zinc-100 outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">
                {v.masterPassConfirmLabel}
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={pass2}
                onChange={(e) => setPass2(e.target.value)}
                className="w-full rounded-xl border border-zinc-700/80 bg-[#09090c] px-3 py-2 text-xs text-zinc-100 outline-none focus:border-amber-500"
              />
            </div>

            {vaultStatus?.keychainAvailable && (
              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveKeychain}
                  onChange={(e) => setSaveKeychain(e.target.checked)}
                  className="accent-amber-500"
                />
                <span>{v.saveKeychainLabel}</span>
              </label>
            )}
          </div>

          <button
            type="submit"
            disabled={busyAuth}
            className="w-full rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-zinc-950 hover:bg-amber-400 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {v.createBtn}
          </button>
        </form>
      </div>
    );
  }

  // 2. Locked State
  if (!vaultStatus?.unlocked) {
    return (
      <div className="flex flex-1 items-center justify-center overflow-y-auto p-6">
        <div className="bv-surface-gold w-full max-w-md space-y-4 rounded-2xl p-6 shadow-2xl">
          <div className="flex items-center gap-3">
            <img
              src="/barao-vault-logo.png"
              alt="Barão Vault"
              className="size-11 rounded-xl object-cover ring-1 ring-amber-500/40"
            />
            <div>
              <h2 className="text-base font-bold text-zinc-50">{v.unlockTitle}</h2>
              <p className="text-xs text-zinc-400">
                {t('vaultView.unlockDesc', { count: vaultStatus.itemsCount || 0 })}
              </p>
            </div>
          </div>

          {vaultStatus.keychainSaved && (
            <div className="space-y-2">
              <button
                type="button"
                disabled={busyAuth}
                onClick={handleKeychainUnlock}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-zinc-950 hover:bg-amber-400 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <KeyRound className="size-4" />
                {v.unlockWithKeychainBtn}
              </button>
              <button
                type="button"
                onClick={onClearKeychain}
                className="w-full text-center text-xs text-zinc-500 hover:text-zinc-300 cursor-pointer"
              >
                {v.removeKeychainBtn}
              </button>
              <div className="border-t border-zinc-800 pt-2" />
            </div>
          )}

          <form onSubmit={handleUnlockSubmit} className="space-y-3">
            <input
              type="password"
              required
              value={pass1}
              onChange={(e) => setPass1(e.target.value)}
              placeholder={v.unlockPassPlaceholder}
              className="w-full rounded-xl border border-zinc-700/80 bg-[#09090c] px-3 py-2 text-xs text-zinc-100 outline-none focus:border-amber-500"
            />
            {vaultStatus.keychainAvailable && !vaultStatus.keychainSaved && (
              <label className="flex items-center gap-2 text-xs text-zinc-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveKeychain}
                  onChange={(e) => setSaveKeychain(e.target.checked)}
                  className="accent-amber-500"
                />
                <span>{v.saveKeychainLabel}</span>
              </label>
            )}
            <button
              type="submit"
              disabled={busyAuth}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-800/90 py-2 text-xs font-semibold text-zinc-100 hover:bg-zinc-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {v.unlockBtn}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const linkedAsset = activeItem?.linkedAssetId ? assetsById[activeItem.linkedAssetId] : null;
  const isRevealed = activeItem && revealedRecord?.id === activeItem.id;

  // 3. Unlocked Master-Detail Vault
  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      {/* Middle Column: Master List (Drag-Resizable) */}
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
              placeholder={v.searchPlaceholder}
              className="w-full rounded-xl border border-zinc-800 bg-[#14141c] py-1.5 pl-8 pr-7 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-amber-500/50"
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

          <div className="flex items-center gap-1.5">
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-zinc-800 bg-[#14141c] px-2 py-1 text-xs text-zinc-300 outline-none cursor-pointer"
            >
              {Object.entries(messages.vaultCategories).map(([k, label]) => (
                <option key={k} value={k} className="bg-zinc-900">
                  {label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                setForm(EMPTY_VAULT_FORM);
                setShowModal(true);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-semibold text-zinc-950 hover:bg-amber-400 cursor-pointer"
            >
              <Plus className="size-3.5 stroke-[2.5]" />
              <span>{v.newCredential}</span>
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
          {filteredItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-800/80 p-6 text-center text-xs text-zinc-500">
              {v.emptyVault}
            </div>
          ) : (
            filteredItems.map((item) => {
              const isSelected = activeItem?.id === item.id;
              return (
                <div
                  key={item.id}
                  onClick={() => onSelectVaultId(item.id)}
                  className={`rounded-xl border p-3 transition-all cursor-pointer ${
                    isSelected
                      ? 'border-amber-500/45 bg-amber-500/10 shadow-xs'
                      : 'border-zinc-800/70 bg-[#121218] hover:border-zinc-700 hover:bg-[#16161e]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-zinc-100">
                      {item.title}
                    </span>
                    <span className="shrink-0 rounded bg-zinc-900 px-1.5 py-0.5 text-xs text-amber-300">
                      {messages.vaultCategories[item.category] || item.category}
                    </span>
                  </div>
                  <div className="mt-1 truncate font-mono text-xs text-zinc-400">
                    {item.username || item.systemName || '••••••••'}
                  </div>
                  {item.group && (
                    <div className="mt-1 text-xs text-zinc-500">{item.group}</div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Right Column: Credential Detail Inspector */}
      <main className="flex-1 overflow-y-auto bg-[#09090c] p-5">
        <div className="mx-auto max-w-2xl space-y-5 pb-8">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/8 px-3.5 py-2 text-xs text-emerald-300">
            <span className="flex items-center gap-2">
              <ShieldCheck className="size-4 shrink-0" />
              {v.mcpShieldNote}
            </span>
            <button
              type="button"
              onClick={() => {
                setRevealedRecord(null);
                onLockVault();
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800 cursor-pointer"
            >
              <Lock className="size-3" /> {v.lockBtn}
            </button>
          </div>

          {!activeItem ? (
            <div className="py-20 text-center text-xs text-zinc-500">{v.selectItemHint}</div>
          ) : (
            <div className="space-y-4 rounded-2xl border border-zinc-800/90 bg-[#111117] p-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-800/80 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold text-zinc-50">{activeItem.title}</h2>
                    <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-300">
                      {messages.vaultCategories[activeItem.category] || activeItem.category}
                    </span>
                    {activeItem.systemName && (
                      <span className="rounded-md bg-zinc-800 px-2 py-0.5 text-xs text-zinc-300">
                        {activeItem.systemName}
                      </span>
                    )}
                  </div>
                  {activeItem.group && (
                    <div className="mt-1 text-xs text-zinc-400">{activeItem.group}</div>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {activeItem.url && activeItem.hasSecret && (
                    <button
                      type="button"
                      onClick={() => handleCopySecretAndOpenUrl(activeItem)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
                    >
                      <LogIn className="size-3.5" />
                      {messages.inspector.directLoginWebSecret}
                    </button>
                  )}
                  {activeItem.url && (
                    <button
                      type="button"
                      onClick={() => onOpenExternal(activeItem.url)}
                      className="rounded-xl border border-zinc-800 bg-zinc-900 p-2 text-zinc-300 hover:bg-zinc-800 cursor-pointer"
                    >
                      <ExternalLink className="size-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleEditClick(activeItem)}
                    className="rounded-xl border border-zinc-800 bg-zinc-900 p-2 text-zinc-300 hover:bg-zinc-800 cursor-pointer"
                  >
                    <Pencil className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteItem(activeItem)}
                    className="rounded-xl border border-zinc-800 bg-zinc-900 p-2 text-zinc-400 hover:border-red-500/40 hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>

              {/* Linked VPS Jump Chip */}
              {linkedAsset && (
                <button
                  type="button"
                  onClick={() => onInspectAsset(linkedAsset.id)}
                  className="inline-flex items-center gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/20 cursor-pointer"
                >
                  <Server className="size-3.5" />
                  <span>
                    {linkedAsset.name} {linkedAsset.host ? `(${linkedAsset.host})` : ''}
                  </span>
                </button>
              )}

              {/* Username Row */}
              {activeItem.username && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800/90 bg-[#0b0b0f] px-3.5 py-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="text-xs uppercase tracking-wider text-zinc-500">
                      {vf.usernameLabel}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-zinc-200">
                      {activeItem.username}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(activeItem.username)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-zinc-800 px-2.5 py-1.5 font-medium text-zinc-200 hover:bg-zinc-700 cursor-pointer"
                  >
                    <Copy className="size-3" /> {v.copyUser}
                  </button>
                </div>
              )}

              {/* Secret Row */}
              {(activeItem.hasSecret || isRevealed) && (
                <div className="space-y-2 rounded-xl border border-amber-500/25 bg-[#0b0b0f] p-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs uppercase tracking-wider text-amber-400">
                      {vf.secretLabel}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleReveal(activeItem.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-zinc-300 hover:bg-zinc-800 cursor-pointer"
                      >
                        {isRevealed ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
                        {isRevealed ? v.hide : v.reveal}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopySecretDirect(activeItem.id, 'secret')}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1 font-semibold text-zinc-950 hover:bg-amber-400 cursor-pointer"
                      >
                        <Copy className="size-3" /> {v.copySecret}
                      </button>
                    </div>
                  </div>
                  <div className="font-mono text-sm text-emerald-300 break-all">
                    {isRevealed ? revealedRecord.secret || '—' : '••••••••••••••••••••••••'}
                  </div>
                </div>
              )}

              {/* Extra .env / Recovery Notes */}
              {activeItem.hasExtraSecret && (
                <div className="space-y-2 rounded-xl border border-zinc-800 bg-[#0b0b0f] p-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs uppercase tracking-wider text-zinc-500">
                      {vf.extraSecretLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopySecretDirect(activeItem.id, 'extra')}
                      className="inline-flex items-center gap-1 rounded-lg bg-zinc-800 px-2.5 py-1 text-sky-300 hover:bg-zinc-700 cursor-pointer"
                    >
                      <Copy className="size-3" /> {v.copyExtra}
                    </button>
                  </div>
                  {isRevealed && revealedRecord.extraSecret ? (
                    <pre className="max-h-48 overflow-y-auto font-mono text-xs text-sky-300 whitespace-pre-wrap">
                      {revealedRecord.extraSecret}
                    </pre>
                  ) : (
                    <div className="font-mono text-zinc-500">•••••••• (.env / secret block)</div>
                  )}
                </div>
              )}

              {activeItem.notesLabel && (
                <p className="text-xs text-zinc-400">{activeItem.notesLabel}</p>
              )}

              {normalizeTags(activeItem.tags).length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {normalizeTags(activeItem.tags).map((tg) => (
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
          )}
        </div>
      </main>

      {/* Create / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveForm}
            className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-2xl border border-zinc-800 bg-[#121217] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-zinc-100">
                {form.id ? vf.editTitle : vf.createTitle}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3.5 overflow-y-auto p-5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  {vf.orgLabel}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {ORG_PRESETS.map((orgName) => {
                    const active = (form.organization || 'Colibri') === orgName;
                    return (
                      <button
                        key={orgName}
                        type="button"
                        onClick={() => setForm({ ...form, organization: orgName })}
                        className={`rounded-lg border py-1.5 px-3 text-xs font-bold transition-all cursor-pointer ${
                          active
                            ? 'border-amber-500/60 bg-amber-500 text-zinc-950'
                            : 'border-zinc-800 bg-[#09090c] text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        {orgName}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  {vf.titleLabel}
                </label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder={vf.titlePlaceholder}
                  className="w-full rounded-lg border border-zinc-700 bg-[#09090c] px-3 py-2 text-xs text-zinc-100 outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  {vf.categoryLabel}
                </label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="w-full rounded-lg border border-zinc-700 bg-[#09090c] px-3 py-2 text-xs text-zinc-100 outline-none focus:border-amber-500"
                >
                  {Object.entries(messages.vaultCategories)
                    .filter(([k]) => k !== 'all')
                    .map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  {vf.systemLabel}
                </label>
                <input
                  value={form.systemName}
                  onChange={(e) => setForm({ ...form, systemName: e.target.value })}
                  placeholder={vf.systemPlaceholder}
                  className="w-full rounded-lg border border-zinc-700 bg-[#09090c] px-3 py-2 text-xs text-zinc-100 outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  {vf.groupLabel}
                </label>
                <input
                  value={form.group}
                  onChange={(e) => setForm({ ...form, group: e.target.value })}
                  placeholder={vf.groupPlaceholder}
                  className="w-full rounded-lg border border-zinc-700 bg-[#09090c] px-3 py-2 text-xs text-zinc-100 outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  {vf.linkedAssetLabel}
                </label>
                <select
                  value={form.linkedAssetId}
                  onChange={(e) => setForm({ ...form, linkedAssetId: e.target.value })}
                  className="w-full rounded-lg border border-zinc-700 bg-[#09090c] px-3 py-2 text-xs text-zinc-100 outline-none focus:border-amber-500"
                >
                  <option value="">{vf.noLinkedAsset}</option>
                  {(assets || [])
                    .filter(
                      (a) =>
                        !form.organization ||
                        (a.organization || 'Colibri').toLowerCase() ===
                          form.organization.toLowerCase()
                    )
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} {a.host ? `(${a.host})` : ''}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  {vf.usernameLabel}
                </label>
                <input
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  placeholder={vf.usernamePlaceholder}
                  className="w-full rounded-lg border border-zinc-700 bg-[#09090c] px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  {vf.urlLabel}
                </label>
                <input
                  value={form.url}
                  onChange={(e) => setForm({ ...form, url: e.target.value })}
                  placeholder={vf.urlPlaceholder}
                  className="w-full rounded-lg border border-zinc-700 bg-[#09090c] px-3 py-2 text-xs text-zinc-100 outline-none focus:border-amber-500"
                />
              </div>

              <div className="sm:col-span-2">
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-zinc-300">{vf.secretLabel}</label>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, secret: generateStrongSecret(24) })}
                    className="inline-flex items-center gap-1 text-xs text-amber-400 hover:text-amber-300 cursor-pointer"
                  >
                    <Wand2 className="size-3" />
                    {vf.generatePass}
                  </button>
                </div>
                <input
                  type="text"
                  value={form.secret}
                  onChange={(e) => setForm({ ...form, secret: e.target.value })}
                  placeholder={vf.secretPlaceholder}
                  className="w-full rounded-lg border border-zinc-700 bg-[#09090c] px-3 py-2 font-mono text-xs text-emerald-300 outline-none focus:border-amber-500"
                />
                {form.id && <p className="mt-1 text-xs text-zinc-500">{vf.secretKeepHint}</p>}
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  {vf.extraSecretLabel}
                </label>
                <textarea
                  rows={3}
                  value={form.extraSecret}
                  onChange={(e) => setForm({ ...form, extraSecret: e.target.value })}
                  placeholder={vf.extraSecretPlaceholder}
                  className="w-full rounded-lg border border-zinc-700 bg-[#09090c] px-3 py-2 font-mono text-xs text-zinc-200 outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  {vf.notesLabel}
                </label>
                <input
                  value={form.notesLabel}
                  onChange={(e) => setForm({ ...form, notesLabel: e.target.value })}
                  placeholder={vf.notesPlaceholder}
                  className="w-full rounded-lg border border-zinc-700 bg-[#09090c] px-3 py-2 text-xs text-zinc-100 outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  {vf.tagsLabel}
                </label>
                <input
                  value={form.tagsInput}
                  onChange={(e) => setForm({ ...form, tagsInput: e.target.value })}
                  placeholder="prod, cloud, admin"
                  className="w-full rounded-lg border border-zinc-700 bg-[#09090c] px-3 py-2 text-xs text-zinc-100 outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-zinc-800 px-5 py-3.5">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg border border-zinc-700 px-3.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800 cursor-pointer"
              >
                {vf.cancel}
              </button>
              <button
                type="submit"
                className="rounded-lg bg-amber-500 px-4 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400 cursor-pointer"
              >
                {vf.save}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

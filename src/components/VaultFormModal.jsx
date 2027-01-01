import React, { useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  Building2,
  Briefcase,
  Server,
  User,
  Link2,
  KeyRound,
  Eye,
  EyeOff,
  Wand2,
  ChevronDown,
  ChevronRight,
  Settings2,
  Check,
  X
} from 'lucide-react';
import { cleanRedundantGroup } from '../utils/vaultFilters';

const QUICK_CATEGORIES = [
  'system_login',
  'vps_ssh',
  'database',
  'api_token',
  'env_bundle'
];

export function generateStrongSecret(len = 24) {
  const alphabet =
    'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%^&*_-+=';
  const bytes = new Uint32Array(len);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

function evaluateSecretStrength(secret = '') {
  if (!secret) return null;
  let score = 0;
  if (secret.length >= 10) score += 1;
  if (secret.length >= 16) score += 1;
  if (/[A-Z]/.test(secret) && /[a-z]/.test(secret) && /\d/.test(secret)) score += 1;
  if (/[^A-Za-z0-9]/.test(secret)) score += 1;
  if (score <= 1) return 'weak';
  if (score <= 2) return 'good';
  return 'strong';
}

export function VaultFormModal({
  open,
  form,
  organizations = [],
  providers = [],
  assets = [],
  onChange,
  onQuickCreateOrg,
  onOpenEntityManager,
  onClose,
  onSubmit,
  messages
}) {
  const [scopeMode, setScopeMode] = useState('account'); // 'account' | 'single'
  const [showSecret, setShowSecret] = useState(false);
  const [showExtras, setShowExtras] = useState(false);
  const [addingOrg, setAddingOrg] = useState(false);
  const [newOrgDraft, setNewOrgDraft] = useState('');

  useEffect(() => {
    if (!open) return;
    setScopeMode(form.linkedAssetId ? 'single' : 'account');
    setShowSecret(!form.id);
    setShowExtras(
      Boolean(
        form.category === 'env_bundle' ||
          form.extraSecret?.trim() ||
          form.notesLabel?.trim() ||
          form.tagsInput?.trim()
      )
    );
    setAddingOrg(false);
    setNewOrgDraft('');
  }, [open, form.id, form.linkedAssetId]);

  useEffect(() => {
    if (!open) return undefined;
    function onKey(e) {
      if (e.key === 'Escape') onClose?.();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const orgNames = useMemo(() => {
    const names = (organizations || []).map((o) => o.name).filter(Boolean);
    const base = names.length > 0 ? names : ['Colibri', 'Phomenta', 'Pessoal'];
    const cur = String(form.organization || '').trim();
    if (cur && !base.some((n) => n.toLowerCase() === cur.toLowerCase())) {
      return [...base, cur];
    }
    return base;
  }, [organizations, form.organization]);

  const activeOrg = form.organization || orgNames[0] || 'Colibri';

  const scopedAssets = useMemo(
    () =>
      (assets || []).filter(
        (a) =>
          (a.organization || 'Colibri').toLowerCase() === activeOrg.toLowerCase()
      ),
    [assets, activeOrg]
  );

  const suggestedProviders = useMemo(() => {
    const q = String(form.systemName || '').trim().toLowerCase();
    const all = (providers || []).map((p) => p.name).filter(Boolean);
    if (!q) return all.slice(0, 9);
    const matches = all.filter((name) => name.toLowerCase().includes(q));
    return (matches.length > 0 ? matches : all).slice(0, 9);
  }, [providers, form.systemName]);

  if (!open) return null;
  const vf = messages.vaultForm;
  const strength = evaluateSecretStrength(form.secret);

  async function handleConfirmNewOrg() {
    const trimmed = newOrgDraft.trim();
    if (!trimmed) {
      setAddingOrg(false);
      return;
    }
    if (onQuickCreateOrg) {
      await onQuickCreateOrg(trimmed);
    }
    onChange({
      ...form,
      organization: trimmed,
      linkedAssetId: ''
    });
    setNewOrgDraft('');
    setAddingOrg(false);
  }

  function handleSelectVendor(provName) {
    const currentTitle = String(form.title || '').trim();
    const isAutoTitle = !currentTitle || /^Conta\s+.+\s*\(.+\)$/i.test(currentTitle);
    onChange({
      ...form,
      systemName: provName,
      linkedAssetId: '',
      title: isAutoTitle && provName ? `Conta ${provName} (${activeOrg})` : form.title
    });
  }

  function handleSelectLinkedAsset(assetId) {
    const target = scopedAssets.find((a) => a.id === assetId);
    if (!target) {
      onChange({ ...form, linkedAssetId: '' });
      return;
    }
    const currentTitle = String(form.title || '').trim();
    const isAutoTitle =
      !currentTitle ||
      /^Acesso\s+/i.test(currentTitle) ||
      /^Conta\s+/i.test(currentTitle);
    onChange({
      ...form,
      linkedAssetId: target.id,
      systemName: target.provider || target.name || form.systemName,
      group: cleanRedundantGroup(target.group, activeOrg, target.provider),
      url: form.url || target.panelUrl || '',
      category:
        !form.id && target.kind === 'vps'
          ? 'vps_ssh'
          : !form.id && target.kind === 'database'
          ? 'database'
          : form.category,
      title: isAutoTitle ? `Acesso ${target.name}` : form.title
    });
  }

  function handleSubmit(e) {
    e.preventDefault();
    const cleaned = {
      ...form,
      organization: activeOrg,
      linkedAssetId: scopeMode === 'single' ? form.linkedAssetId : '',
      group: cleanRedundantGroup(form.group, activeOrg, form.systemName)
    };
    onChange(cleaned);
    onSubmit(e, cleaned);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-800/95 bg-[#101016] shadow-[0_28px_90px_rgba(0,0,0,0.8)]"
      >
        {/* ELEVATED SECURITY HEADER */}
        <div className="flex items-start justify-between gap-4 border-b border-zinc-800/90 bg-gradient-to-b from-emerald-500/[0.06] to-transparent px-6 py-4">
          <div className="flex items-center gap-3.5">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-emerald-500/35 bg-emerald-500/15 text-emerald-300">
              <ShieldCheck className="size-5" />
            </div>
            <div>
              <h3 className="text-base font-bold tracking-tight text-zinc-50">
                {form.id ? vf.editTitle : vf.createTitle}
              </h3>
              <p className="mt-0.5 text-xs text-emerald-300/85">{vf.headerSubtitle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 transition-colors cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* BODY */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {/* CARD 1: ORGANIZATION & LOGIN SCOPE */}
          <section className="space-y-4 rounded-2xl border border-zinc-800/90 bg-[#15151d] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-zinc-200">
                <span className="flex size-5 items-center justify-center rounded-md bg-amber-500/15 font-mono text-xs text-amber-300">
                  1
                </span>
                <span>{vf.secScopeTitle}</span>
              </div>

              {onOpenEntityManager && (
                <button
                  type="button"
                  onClick={() => onOpenEntityManager('orgs')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700/80 bg-[#0d0d13] px-2.5 py-1 text-xs font-medium text-zinc-300 hover:border-amber-500/40 hover:text-amber-300 transition-colors cursor-pointer"
                >
                  <Settings2 className="size-3.5" />
                  <span>{messages.assetForm.manageEntitiesBtn}</span>
                </button>
              )}
            </div>

            {/* Organization Pills */}
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                <Building2 className="size-3.5 text-amber-400" />
                <span>{vf.orgLabel}</span>
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {orgNames.map((orgName) => {
                  const active = activeOrg.toLowerCase() === orgName.toLowerCase();
                  return (
                    <button
                      key={orgName}
                      type="button"
                      onClick={() =>
                        onChange({
                          ...form,
                          organization: orgName,
                          linkedAssetId:
                            form.organization?.toLowerCase() === orgName.toLowerCase()
                              ? form.linkedAssetId
                              : ''
                        })
                      }
                      className={`rounded-xl border px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                        active
                          ? 'border-amber-500 bg-amber-500 text-zinc-950 shadow-xs'
                          : 'border-zinc-800 bg-[#0a0a0f] text-zinc-300 hover:border-zinc-700 hover:text-zinc-100'
                      }`}
                    >
                      {orgName}
                    </button>
                  );
                })}

                {addingOrg ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      autoFocus
                      value={newOrgDraft}
                      onChange={(e) => setNewOrgDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleConfirmNewOrg();
                        } else if (e.key === 'Escape') {
                          e.stopPropagation();
                          setAddingOrg(false);
                        }
                      }}
                      placeholder={messages.assetForm.quickNewOrgPlaceholder}
                      className="w-40 rounded-xl border border-amber-500/70 bg-[#0a0a0f] px-3 py-1.5 text-xs text-zinc-100 outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleConfirmNewOrg}
                      className="rounded-lg bg-emerald-500 p-1.5 text-zinc-950 hover:bg-emerald-400 cursor-pointer"
                    >
                      <Check className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddingOrg(false)}
                      className="rounded-lg border border-zinc-700 p-1.5 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAddingOrg(true)}
                    className="rounded-xl border border-dashed border-zinc-700 bg-[#0a0a0f]/60 px-3 py-1.5 text-xs font-medium text-zinc-400 hover:border-amber-500/50 hover:text-amber-300 cursor-pointer"
                  >
                    {messages.assetForm.quickNewOrgBtn}
                  </button>
                )}
              </div>
            </div>

            {/* 2-Card Visual Scope Selector: Entire Vendor Account vs Specific Server/Item */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  setScopeMode('account');
                  onChange({ ...form, linkedAssetId: '' });
                }}
                className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-all cursor-pointer ${
                  scopeMode === 'account'
                    ? 'border-amber-500/55 bg-amber-500/12 shadow-xs'
                    : 'border-zinc-800 bg-[#0b0b10] hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-bold text-zinc-100">
                  <Briefcase
                    className={`size-4 ${
                      scopeMode === 'account' ? 'text-amber-400' : 'text-zinc-500'
                    }`}
                  />
                  <span>{vf.scopeAccountTitle}</span>
                </div>
                <p className="text-xs leading-snug text-zinc-400">{vf.scopeAccountDesc}</p>
              </button>

              <button
                type="button"
                onClick={() => setScopeMode('single')}
                className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-all cursor-pointer ${
                  scopeMode === 'single'
                    ? 'border-sky-500/55 bg-sky-500/12 shadow-xs'
                    : 'border-zinc-800 bg-[#0b0b10] hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-bold text-zinc-100">
                  <Server
                    className={`size-4 ${
                      scopeMode === 'single' ? 'text-sky-400' : 'text-zinc-500'
                    }`}
                  />
                  <span>{vf.scopeSingleTitle}</span>
                </div>
                <p className="text-xs leading-snug text-zinc-400">{vf.scopeSingleDesc}</p>
              </button>
            </div>

            {scopeMode === 'account' ? (
              <div className="space-y-2">
                <label className="block text-xs font-medium text-zinc-300">
                  {vf.systemLabel}
                </label>
                <input
                  value={form.systemName}
                  onChange={(e) => handleSelectVendor(e.target.value)}
                  placeholder={vf.systemPlaceholder}
                  className="w-full rounded-xl border border-zinc-700/85 bg-[#0a0a0f] px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-amber-500"
                />
                {suggestedProviders.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {suggestedProviders.map((provName) => {
                      const active =
                        String(form.systemName || '').trim().toLowerCase() ===
                        provName.toLowerCase();
                      return (
                        <button
                          key={provName}
                          type="button"
                          onClick={() => handleSelectVendor(active ? '' : provName)}
                          className={`rounded-lg border px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                            active
                              ? 'border-amber-500/60 bg-amber-500/20 font-semibold text-amber-200'
                              : 'border-zinc-800 bg-[#0d0d13] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                          }`}
                        >
                          {provName}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  {vf.linkedAssetLabel}
                </label>
                <select
                  value={form.linkedAssetId}
                  onChange={(e) => handleSelectLinkedAsset(e.target.value)}
                  className="w-full rounded-xl border border-zinc-700/85 bg-[#0a0a0f] px-3.5 py-2.5 text-xs text-zinc-100 outline-none focus:border-sky-500 cursor-pointer"
                >
                  <option value="">{vf.pickAssetPlaceholder}</option>
                  {scopedAssets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                      {a.provider ? ` — ${a.provider}` : ''}
                      {a.host ? ` (${a.host})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </section>

          {/* CARD 2: CREDENTIALS HERO SECTION */}
          <section className="space-y-4 rounded-2xl border border-emerald-500/20 bg-[#14171c] p-4">
            <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-zinc-100">
              <span className="flex size-5 items-center justify-center rounded-md bg-emerald-500/20 font-mono text-xs text-emerald-300">
                2
              </span>
              <span>{vf.secCredentialsTitle}</span>
            </div>

            <div className="space-y-3.5">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  {vf.titleLabel}
                </label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => onChange({ ...form, title: e.target.value })}
                  placeholder={vf.titlePlaceholder}
                  className="w-full rounded-xl border border-zinc-700/85 bg-[#090a0e] px-3.5 py-2.5 text-sm font-medium text-zinc-50 placeholder:font-normal placeholder:text-zinc-500 outline-none focus:border-amber-500"
                />
              </div>

              {/* Credential Type Pills */}
              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  {vf.categoryLabel}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_CATEGORIES.map((catKey) => {
                    const active = form.category === catKey;
                    return (
                      <button
                        key={catKey}
                        type="button"
                        onClick={() => {
                          onChange({ ...form, category: catKey });
                          if (catKey === 'env_bundle') setShowExtras(true);
                        }}
                        className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'border-amber-500/55 bg-amber-500/18 text-amber-200'
                            : 'border-zinc-800 bg-[#090a0e] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                        }`}
                      >
                        {messages.vaultCategories[catKey]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    {vf.usernameLabel}
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-zinc-500" />
                    <input
                      value={form.username}
                      onChange={(e) => onChange({ ...form, username: e.target.value })}
                      placeholder={vf.usernamePlaceholder}
                      className="w-full rounded-xl border border-zinc-700/85 bg-[#090a0e] py-2 pl-8 pr-3 font-mono text-xs text-zinc-100 placeholder:font-sans placeholder:text-zinc-500 outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    {vf.urlLabel}
                  </label>
                  <div className="relative">
                    <Link2 className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-zinc-500" />
                    <input
                      value={form.url}
                      onChange={(e) => onChange({ ...form, url: e.target.value })}
                      placeholder={vf.urlPlaceholder}
                      className="w-full rounded-xl border border-zinc-700/85 bg-[#090a0e] py-2 pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>

              {/* Secret Field with Eye Toggle + 1-Click Strong Password Generator + Strength Bar */}
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-200">
                    <KeyRound className="size-3.5 text-emerald-400" />
                    <span>{vf.secretLabel}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSecret(true);
                      onChange({ ...form, secret: generateStrongSecret(24) });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 transition-colors cursor-pointer"
                  >
                    <Wand2 className="size-3.5" />
                    <span>{vf.generatePass}</span>
                  </button>
                </div>

                <div className="relative">
                  <input
                    type={showSecret ? 'text' : 'password'}
                    value={form.secret}
                    onChange={(e) => onChange({ ...form, secret: e.target.value })}
                    placeholder={vf.secretPlaceholder}
                    className="w-full rounded-xl border border-zinc-700/85 bg-[#090a0e] py-2.5 pl-3.5 pr-10 font-mono text-sm text-emerald-300 placeholder:font-sans placeholder:text-xs placeholder:text-zinc-500 outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                  >
                    {showSecret ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>

                {strength && (
                  <div className="mt-2 flex items-center gap-2">
                    <div className="grid flex-1 grid-cols-3 gap-1.5">
                      <div
                        className={`h-1 rounded-full ${
                          strength === 'weak'
                            ? 'bg-rose-400'
                            : strength === 'good'
                            ? 'bg-amber-400'
                            : 'bg-emerald-400'
                        }`}
                      />
                      <div
                        className={`h-1 rounded-full ${
                          strength === 'good'
                            ? 'bg-amber-400'
                            : strength === 'strong'
                            ? 'bg-emerald-400'
                            : 'bg-zinc-800'
                        }`}
                      />
                      <div
                        className={`h-1 rounded-full ${
                          strength === 'strong' ? 'bg-emerald-400' : 'bg-zinc-800'
                        }`}
                      />
                    </div>
                    <span
                      className={`text-xs font-medium ${
                        strength === 'weak'
                          ? 'text-rose-300'
                          : strength === 'good'
                          ? 'text-amber-300'
                          : 'text-emerald-300'
                      }`}
                    >
                      {strength === 'weak'
                        ? vf.strengthWeak
                        : strength === 'good'
                        ? vf.strengthGood
                        : vf.strengthStrong}
                    </span>
                  </div>
                )}

                {form.id && !form.secret && (
                  <p className="mt-1.5 text-xs text-zinc-400">{vf.secretKeepHint}</p>
                )}
              </div>
            </div>
          </section>

          {/* CARD 3: COLLAPSIBLE .ENV, 2FA BACKUP CODES, REMINDER & TAGS */}
          <section className="overflow-hidden rounded-2xl border border-zinc-800/85 bg-[#14141b]">
            <button
              type="button"
              onClick={() => setShowExtras((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-zinc-300 hover:bg-white/[0.02] cursor-pointer"
            >
              <span>{vf.secExtrasToggle}</span>
              {showExtras ? (
                <ChevronDown className="size-4 text-zinc-400" />
              ) : (
                <ChevronRight className="size-4 text-zinc-400" />
              )}
            </button>

            {showExtras && (
              <div className="space-y-3.5 border-t border-zinc-800/80 p-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-300">
                    {vf.extraSecretLabel}
                  </label>
                  <textarea
                    rows={3}
                    value={form.extraSecret}
                    onChange={(e) => onChange({ ...form, extraSecret: e.target.value })}
                    placeholder={vf.extraSecretPlaceholder}
                    className="w-full rounded-xl border border-zinc-700/85 bg-[#09090d] px-3.5 py-2 font-mono text-xs text-sky-200 placeholder:text-zinc-500 outline-none focus:border-amber-500"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-300">
                      {vf.notesLabel}
                    </label>
                    <input
                      value={form.notesLabel}
                      onChange={(e) => onChange({ ...form, notesLabel: e.target.value })}
                      placeholder={vf.notesPlaceholder}
                      className="w-full rounded-xl border border-zinc-700/85 bg-[#09090d] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-300">
                      {vf.tagsLabel}
                    </label>
                    <input
                      value={form.tagsInput}
                      onChange={(e) => onChange({ ...form, tagsInput: e.target.value })}
                      placeholder="prod, 2fa, admin"
                      className="w-full rounded-xl border border-zinc-700/85 bg-[#09090d] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* STICKY FOOTER */}
        <div className="flex items-center justify-between gap-3 border-t border-zinc-800/90 bg-[#0c0c11] px-6 py-4">
          <span className="font-mono text-xs text-zinc-500">ESC</span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-zinc-700/90 px-4 py-2 text-xs font-semibold text-zinc-300 hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              {vf.cancel}
            </button>
            <button
              type="submit"
              className="rounded-xl bg-amber-500 px-6 py-2 text-xs font-bold text-zinc-950 shadow-[0_0_20px_rgba(245,158,11,0.22)] hover:bg-amber-400 transition-all cursor-pointer"
            >
              {vf.save}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

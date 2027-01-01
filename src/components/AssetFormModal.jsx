import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Server,
  Globe,
  Database,
  Boxes,
  Cpu,
  Building2,
  Briefcase,
  FolderGit2,
  Terminal,
  Coins,
  ChevronDown,
  ChevronRight,
  Plus,
  Check,
  Settings2,
  Link2
} from 'lucide-react';
import {
  buildSshCommandPreview,
  cleanRedundantGroup,
  humanizeKeyName
} from '../utils/vaultFilters';

const TYPE_CARDS = [
  {
    id: 'vps',
    icon: Server,
    accent: 'border-amber-500/55 bg-amber-500/14 text-amber-200 shadow-[0_0_20px_rgba(245,158,11,0.12)]',
    iconColor: 'text-amber-400',
    badgeBg: 'border-amber-500/35 bg-amber-500/15 text-amber-300'
  },
  {
    id: 'domain',
    icon: Globe,
    accent: 'border-sky-500/55 bg-sky-500/14 text-sky-200 shadow-[0_0_20px_rgba(14,165,233,0.12)]',
    iconColor: 'text-sky-400',
    badgeBg: 'border-sky-500/35 bg-sky-500/15 text-sky-300'
  },
  {
    id: 'database',
    icon: Database,
    accent: 'border-emerald-500/55 bg-emerald-500/14 text-emerald-200 shadow-[0_0_20px_rgba(16,185,129,0.12)]',
    iconColor: 'text-emerald-400',
    badgeBg: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
  },
  {
    id: 'saas',
    matchKinds: ['saas', 'cloud', 'other'],
    icon: Boxes,
    accent: 'border-amber-500/55 bg-amber-500/14 text-amber-200 shadow-[0_0_20px_rgba(245,158,11,0.12)]',
    iconColor: 'text-amber-400',
    badgeBg: 'border-amber-500/35 bg-amber-500/15 text-amber-300'
  },
  {
    id: 'api',
    icon: Cpu,
    accent: 'border-violet-500/55 bg-violet-500/14 text-violet-200 shadow-[0_0_20px_rgba(139,92,246,0.12)]',
    iconColor: 'text-violet-400',
    badgeBg: 'border-violet-500/35 bg-violet-500/15 text-violet-300'
  }
];

export function AssetFormModal({
  open,
  form,
  organizations = [],
  providers = [],
  projects = [],
  sshKeys = [],
  onChange,
  onQuickCreateOrg,
  onOpenEntityManager,
  onClose,
  onSubmit,
  t,
  messages
}) {
  const [isPaidMode, setIsPaidMode] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [addingOrg, setAddingOrg] = useState(false);
  const [newOrgDraft, setNewOrgDraft] = useState('');
  const [addingProject, setAddingProject] = useState(false);
  const [customProjectDraft, setCustomProjectDraft] = useState('');

  useEffect(() => {
    if (!open) return;
    const hasCost =
      Number(form.costAmount) > 0 && form.billingCycle !== 'free';
    setIsPaidMode(hasCost);
    setShowMore(
      Boolean(
        form.notes?.trim() ||
          form.region?.trim() ||
          form.specs?.trim() ||
          form.tagsInput?.trim() ||
          (form.environment && form.environment !== 'prod')
      )
    );
    setAddingOrg(false);
    setNewOrgDraft('');
    setAddingProject(false);
    setCustomProjectDraft('');
  }, [open, form.id]);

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

  // Scoped project suggestions for the selected Organization (never repeating Org or Provider!)
  const orgProjectNames = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const p of projects || []) {
      const cleaned = cleanRedundantGroup(p.name, activeOrg, form.provider);
      if (!cleaned) continue;
      const k = cleaned.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        out.push(cleaned);
      }
    }
    const curGrp = cleanRedundantGroup(form.group, activeOrg, form.provider);
    if (curGrp && !seen.has(curGrp.toLowerCase())) {
      out.push(curGrp);
    }
    return out.slice(0, 10);
  }, [projects, activeOrg, form.provider, form.group]);

  // Quick provider chips (filtered lightly when typing, prioritized by usage)
  const suggestedProviders = useMemo(() => {
    const q = String(form.provider || '').trim().toLowerCase();
    const all = (providers || []).map((p) => p.name).filter(Boolean);
    if (!q) return all.slice(0, 9);
    const matches = all.filter((name) => name.toLowerCase().includes(q));
    return (matches.length > 0 ? matches : all).slice(0, 9);
  }, [providers, form.provider]);

  if (!open) return null;
  const f = messages.assetForm;
  const setField = (key, val) => onChange({ ...form, [key]: val });

  const activeCard =
    TYPE_CARDS.find(
      (c) => c.id === form.kind || (c.matchKinds && c.matchKinds.includes(form.kind))
    ) || TYPE_CARDS[3];
  const HeaderIcon = activeCard.icon;

  const isDomain = form.kind === 'domain';
  const needsSsh = form.kind === 'vps' || form.kind === 'database';

  const subtitleByKind = {
    vps: f.headerSubtitleVps,
    domain: f.headerSubtitleDomain,
    database: f.headerSubtitleDatabase,
    api: f.headerSubtitleApi,
    saas: f.headerSubtitleSaas,
    cloud: f.headerSubtitleSaas,
    other: f.headerSubtitleSaas
  };

  const sshPreview = needsSsh ? buildSshCommandPreview(form) : '';
  const cleanedCurrentGroup = cleanRedundantGroup(form.group, activeOrg, form.provider);

  const isDraftProjectRedundant =
    customProjectDraft.trim() !== '' &&
    cleanRedundantGroup(customProjectDraft, activeOrg, form.provider) === '';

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
      group: cleanRedundantGroup(form.group, trimmed, form.provider)
    });
    setNewOrgDraft('');
    setAddingOrg(false);
  }

  function handleConfirmCustomProject() {
    const cleaned = cleanRedundantGroup(customProjectDraft, activeOrg, form.provider);
    setField('group', cleaned);
    setCustomProjectDraft('');
    setAddingProject(false);
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    const normalizedGroup = cleanRedundantGroup(form.group, activeOrg, form.provider);
    const normalizedForm = {
      ...form,
      organization: activeOrg,
      group: normalizedGroup,
      costAmount: isPaidMode ? Number(form.costAmount) || 0 : 0,
      billingCycle: isPaidMode
        ? form.billingCycle === 'free'
          ? isDomain
            ? 'yearly'
            : 'monthly'
          : form.billingCycle
        : 'free'
    };
    onChange(normalizedForm);
    onSubmit(e, normalizedForm);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <form
        onSubmit={handleFormSubmit}
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-800/95 bg-[#101016] shadow-[0_28px_90px_rgba(0,0,0,0.8)]"
      >
        {/* ELEVATED CONTEXTUAL HEADER */}
        <div className="flex items-start justify-between gap-4 border-b border-zinc-800/90 bg-gradient-to-b from-white/[0.03] to-transparent px-6 py-4">
          <div className="flex items-center gap-3.5">
            <div
              className={`flex size-11 shrink-0 items-center justify-center rounded-xl border ${activeCard.badgeBg}`}
            >
              <HeaderIcon className="size-5" />
            </div>
            <div>
              <h3 className="text-base font-bold tracking-tight text-zinc-50">
                {form.id ? f.editTitle : f.createTitle}
              </h3>
              <p className="mt-0.5 text-xs text-zinc-400">
                {subtitleByKind[form.kind] || f.headerSubtitleSaas}
              </p>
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

        {/* SCROLLABLE FORM BODY WITH CLEAR VISUAL HIERARCHY */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {/* CATEGORY SELECTOR BAR */}
          <div>
            <div className="mb-2 text-xs font-semibold text-zinc-400">
              {f.stepTypeLabel}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {TYPE_CARDS.map((card) => {
                const Icon = card.icon;
                const active =
                  form.kind === card.id ||
                  (card.matchKinds && card.matchKinds.includes(form.kind));
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => {
                      const nextCycle =
                        card.id === 'domain' && !form.id ? 'yearly' : form.billingCycle;
                      onChange({
                        ...form,
                        kind: card.id,
                        billingCycle: nextCycle === 'free' ? 'monthly' : nextCycle
                      });
                    }}
                    className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2.5 text-center text-xs font-semibold transition-all cursor-pointer ${
                      active
                        ? card.accent
                        : 'border-zinc-800/90 bg-[#15151d] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                    }`}
                  >
                    <Icon className={`size-4 ${active ? card.iconColor : 'text-zinc-500'}`} />
                    <span className="leading-tight">{messages.kinds[card.id]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* CARD 1: PRIMARY IDENTITY */}
          <section className="space-y-3.5 rounded-2xl border border-zinc-800/90 bg-[#15151d] p-4">
            <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-zinc-200">
              <span className="flex size-5 items-center justify-center rounded-md bg-amber-500/15 font-mono text-xs text-amber-300">
                1
              </span>
              <span>{f.secIdentityTitle}</span>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
              <div className={isDomain ? 'sm:col-span-7' : 'sm:col-span-7'}>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  {isDomain ? f.nameLabelDomain : f.nameLabel}
                </label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setField('name', e.target.value)}
                  placeholder={isDomain ? f.namePlaceholderDomain : f.namePlaceholder}
                  className="w-full rounded-xl border border-zinc-700/85 bg-[#0a0a0f] px-3.5 py-2.5 text-sm font-medium text-zinc-50 placeholder:font-normal placeholder:text-zinc-500 outline-none transition-colors focus:border-amber-500"
                />
              </div>

              <div className="sm:col-span-5">
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                  {f.panelUrlLabel}
                </label>
                <div className="relative">
                  <Link2 className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-zinc-500" />
                  <input
                    value={form.panelUrl}
                    onChange={(e) => setField('panelUrl', e.target.value)}
                    placeholder={f.panelUrlPlaceholder}
                    className="w-full rounded-xl border border-zinc-700/85 bg-[#0a0a0f] py-2.5 pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none transition-colors focus:border-amber-500"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* CARD 2: ORGANIZATION, VENDOR & OPTIONAL PROJECT SCOPE (ZERO REDUNDANCY) */}
          <section className="space-y-4 rounded-2xl border border-zinc-800/90 bg-[#15151d] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-zinc-200">
                <span className="flex size-5 items-center justify-center rounded-md bg-amber-500/15 font-mono text-xs text-amber-300">
                  2
                </span>
                <span>{f.secOwnershipTitle}</span>
              </div>

              {onOpenEntityManager && (
                <button
                  type="button"
                  onClick={() => onOpenEntityManager('orgs')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700/80 bg-[#0d0d13] px-2.5 py-1 text-xs font-medium text-zinc-300 hover:border-amber-500/40 hover:text-amber-300 transition-colors cursor-pointer"
                >
                  <Settings2 className="size-3.5" />
                  <span>{f.manageEntitiesBtn}</span>
                </button>
              )}
            </div>

            {/* Dynamic Organization Pills + Quick Inline Creation */}
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                <Building2 className="size-3.5 text-amber-400" />
                <span>{f.orgLabel}</span>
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
                          group: cleanRedundantGroup(form.group, orgName, form.provider)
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
                      placeholder={f.quickNewOrgPlaceholder}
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
                    className="rounded-xl border border-dashed border-zinc-700 bg-[#0a0a0f]/60 px-3 py-1.5 text-xs font-medium text-zinc-400 hover:border-amber-500/50 hover:text-amber-300 transition-colors cursor-pointer"
                  >
                    {f.quickNewOrgBtn}
                  </button>
                )}
              </div>
            </div>

            {/* Smart Vendor / Provider Selector with 1-Click Chips */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                  <Briefcase className="size-3.5 text-zinc-400" />
                  <span>{isDomain ? f.providerLabelDomain : f.providerLabel}</span>
                </label>
                {onOpenEntityManager && providers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onOpenEntityManager('providers')}
                    className="text-xs text-amber-400/90 hover:text-amber-300 cursor-pointer"
                  >
                    {messages.common.edit}
                  </button>
                )}
              </div>

              <div className="relative">
                <input
                  value={form.provider}
                  onChange={(e) => setField('provider', e.target.value)}
                  placeholder={f.providerPlaceholder}
                  className="w-full rounded-xl border border-zinc-700/85 bg-[#0a0a0f] py-2 pl-3.5 pr-8 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none transition-colors focus:border-amber-500"
                />
                {form.provider && (
                  <button
                    type="button"
                    onClick={() => setField('provider', '')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 cursor-pointer"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>

              {suggestedProviders.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {suggestedProviders.map((provName) => {
                    const isSelected =
                      String(form.provider || '').trim().toLowerCase() ===
                      provName.toLowerCase();
                    return (
                      <button
                        key={provName}
                        type="button"
                        onClick={() => setField('provider', isSelected ? '' : provName)}
                        className={`rounded-lg border px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                          isSelected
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

              {(form.kind === 'saas' || form.kind === 'cloud' || form.kind === 'api') && (
                <p className="text-xs leading-relaxed text-zinc-500">{f.providerHintSaas}</p>
              )}
            </div>

            {/* Project Scope Chips — Defaults to "Geral de <Org>" so Organization is NEVER repeated! */}
            <div className="space-y-2 border-t border-zinc-800/70 pt-3">
              <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                <FolderGit2 className="size-3.5 text-zinc-400" />
                <span>{t('assetForm.projectScopeLabel', { org: activeOrg })}</span>
              </label>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setField('group', '');
                    setAddingProject(false);
                  }}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                    !cleanedCurrentGroup && !addingProject
                      ? 'border-emerald-500/50 bg-emerald-500/15 font-semibold text-emerald-200'
                      : 'border-zinc-800 bg-[#0a0a0f] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                  }`}
                >
                  {t('assetForm.projectScopeGeneral', { org: activeOrg })}
                </button>

                {orgProjectNames.map((projName) => {
                  const active =
                    cleanedCurrentGroup.toLowerCase() === projName.toLowerCase() &&
                    !addingProject;
                  return (
                    <button
                      key={projName}
                      type="button"
                      onClick={() => {
                        setField('group', active ? '' : projName);
                        setAddingProject(false);
                      }}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                        active
                          ? 'border-amber-500/55 bg-amber-500/18 font-semibold text-amber-200'
                          : 'border-zinc-800 bg-[#0a0a0f] text-zinc-300 hover:border-zinc-700 hover:text-zinc-100'
                      }`}
                    >
                      {projName}
                    </button>
                  );
                })}

                {addingProject ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      autoFocus
                      value={customProjectDraft}
                      onChange={(e) => setCustomProjectDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleConfirmCustomProject();
                        } else if (e.key === 'Escape') {
                          e.stopPropagation();
                          setAddingProject(false);
                        }
                      }}
                      placeholder={f.projectNewPlaceholder}
                      className="w-48 rounded-lg border border-amber-500/70 bg-[#0a0a0f] px-3 py-1 text-xs text-zinc-100 outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleConfirmCustomProject}
                      className="rounded-lg bg-emerald-500 p-1.5 text-zinc-950 hover:bg-emerald-400 cursor-pointer"
                    >
                      <Check className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddingProject(false)}
                      className="rounded-lg border border-zinc-700 p-1.5 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAddingProject(true)}
                    className="rounded-lg border border-dashed border-zinc-700 bg-[#0a0a0f]/60 px-2.5 py-1.5 text-xs text-zinc-400 hover:border-amber-500/50 hover:text-amber-300 cursor-pointer"
                  >
                    {f.projectNewChip}
                  </button>
                )}
              </div>

              {isDraftProjectRedundant && (
                <p className="text-xs text-amber-300/90">{f.projectRedundantWarn}</p>
              )}
            </div>
          </section>

          {/* CARD 3: SSH CONNECTION (ONLY FOR SERVERS & DATABASES) */}
          {needsSsh && (
            <section className="space-y-3.5 rounded-2xl border border-amber-500/25 bg-[#13141c] p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                    <Terminal className="size-4" />
                    <span>{f.sshSectionTitle}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-zinc-400">{f.sshSectionSub}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-6">
                  <label className="mb-1 block text-xs font-medium text-zinc-300">
                    {f.hostLabel}
                  </label>
                  <input
                    value={form.host}
                    onChange={(e) => setField('host', e.target.value)}
                    placeholder={f.hostPlaceholder}
                    className="w-full rounded-xl border border-zinc-700/85 bg-[#09090d] px-3 py-2 font-mono text-xs text-zinc-100 placeholder:font-sans placeholder:text-zinc-500 outline-none focus:border-amber-500"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label className="mb-1 block text-xs font-medium text-zinc-300">
                    {f.sshUserLabel}
                  </label>
                  <input
                    value={form.sshUser}
                    onChange={(e) => setField('sshUser', e.target.value)}
                    placeholder={f.sshUserPlaceholder}
                    className="w-full rounded-xl border border-zinc-700/85 bg-[#09090d] px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-amber-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-zinc-300">
                    {f.sshPortLabel}
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="65535"
                    value={form.sshPort}
                    onChange={(e) => setField('sshPort', e.target.value)}
                    className="w-full rounded-xl border border-zinc-700/85 bg-[#09090d] px-2.5 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-amber-500"
                  />
                </div>

                <div className="sm:col-span-12">
                  <label className="mb-1 block text-xs font-medium text-zinc-300">
                    {f.sshKeyLabel}
                  </label>
                  <select
                    value={form.sshKeyPath}
                    onChange={(e) => setField('sshKeyPath', e.target.value)}
                    className="w-full rounded-xl border border-zinc-700/85 bg-[#09090d] px-3 py-2 text-xs text-zinc-100 outline-none focus:border-amber-500 cursor-pointer"
                  >
                    <option value="">{f.sshKeyPlaceholder}</option>
                    {(sshKeys || []).map((k) => (
                      <option key={k.privatePath} value={k.privatePath}>
                        {humanizeKeyName(k.name, k.comment)} ({k.name})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {sshPreview && (
                <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-[#09090d] px-3 py-2 font-mono text-xs text-emerald-300">
                  <span className="text-zinc-500">$</span>
                  <span className="truncate">{sshPreview}</span>
                </div>
              )}
            </section>
          )}

          {/* CARD 4: BILLING & RENEWAL (PROGRESSIVE DISCLOSURE — ZERO NOISE FOR ACCESS-ONLY ITEMS) */}
          <section className="space-y-3.5 rounded-2xl border border-zinc-800/90 bg-[#15151d] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-zinc-200">
                <Coins className="size-4 text-amber-400" />
                <span>{f.costSectionTitle}</span>
              </div>

              <div className="inline-flex rounded-xl border border-zinc-800 bg-[#0b0b10] p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setIsPaidMode(false)}
                  className={`rounded-lg px-3 py-1 font-semibold transition-all cursor-pointer ${
                    !isPaidMode
                      ? 'bg-zinc-800 text-zinc-100 shadow-xs'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {f.billingModeFree}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsPaidMode(true);
                    if (form.billingCycle === 'free') {
                      setField('billingCycle', isDomain ? 'yearly' : 'monthly');
                    }
                  }}
                  className={`rounded-lg px-3 py-1 font-semibold transition-all cursor-pointer ${
                    isPaidMode
                      ? 'bg-amber-500 text-zinc-950 shadow-xs'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {f.billingModePaid}
                </button>
              </div>
            </div>

            {!isPaidMode ? (
              <p className="text-xs text-zinc-400">{f.billingFreeHint}</p>
            ) : (
              <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-12">
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-xs font-medium text-zinc-300">
                    {f.costCurrencyLabel}
                  </label>
                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-zinc-800 bg-[#0a0a0f] p-1">
                    {[
                      { id: 'BRL', label: 'R$' },
                      { id: 'USD', label: 'US$' },
                      { id: 'EUR', label: '€' }
                    ].map((cur) => (
                      <button
                        key={cur.id}
                        type="button"
                        onClick={() => setField('costCurrency', cur.id)}
                        className={`rounded-lg py-1.5 font-mono text-xs font-bold transition-colors cursor-pointer ${
                          form.costCurrency === cur.id
                            ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {cur.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="sm:col-span-3">
                  <label className="mb-1 block text-xs font-medium text-zinc-300">
                    {f.costAmountLabel}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.costAmount}
                    onChange={(e) => setField('costAmount', e.target.value)}
                    className="w-full rounded-xl border border-zinc-700/85 bg-[#0a0a0f] px-3 py-2 font-mono text-sm font-semibold text-zinc-100 outline-none focus:border-amber-500"
                  />
                </div>

                <div className="sm:col-span-5">
                  <label className="mb-1 block text-xs font-medium text-zinc-300">
                    {f.nextRenewalLabel}
                  </label>
                  <input
                    type="date"
                    value={form.nextRenewal}
                    onChange={(e) => setField('nextRenewal', e.target.value)}
                    className="w-full rounded-xl border border-zinc-700/85 bg-[#0a0a0f] px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-amber-500"
                  />
                </div>

                <div className="sm:col-span-12">
                  <label className="mb-1 block text-xs font-medium text-zinc-300">
                    {f.billingCycleLabel}
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {['monthly', 'yearly', 'one_time'].map((cycleKey) => {
                      const active = form.billingCycle === cycleKey;
                      return (
                        <button
                          key={cycleKey}
                          type="button"
                          onClick={() => setField('billingCycle', cycleKey)}
                          className={`rounded-xl border py-1.5 px-3 text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'border-amber-500/55 bg-amber-500/15 text-amber-200'
                              : 'border-zinc-800 bg-[#0a0a0f] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                          }`}
                        >
                          {messages.cycles[cycleKey]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* CARD 5: COLLAPSIBLE NOTES & TECH SPECS */}
          <section className="overflow-hidden rounded-2xl border border-zinc-800/85 bg-[#14141b]">
            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-zinc-300 hover:bg-white/[0.02] cursor-pointer"
            >
              <span>{f.moreDetailsToggle}</span>
              {showMore ? (
                <ChevronDown className="size-4 text-zinc-400" />
              ) : (
                <ChevronRight className="size-4 text-zinc-400" />
              )}
            </button>

            {showMore && (
              <div className="space-y-3.5 border-t border-zinc-800/80 p-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-300">
                    {f.notesLabel}
                  </label>
                  <textarea
                    rows={2}
                    value={form.notes}
                    onChange={(e) => setField('notes', e.target.value)}
                    placeholder={f.notesPlaceholder}
                    className="w-full rounded-xl border border-zinc-700/85 bg-[#0a0a0f] px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-amber-500"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs text-zinc-400">{f.envLabel}</label>
                    <select
                      value={form.environment}
                      onChange={(e) => setField('environment', e.target.value)}
                      className="w-full rounded-xl border border-zinc-700/85 bg-[#0a0a0f] px-3 py-2 text-xs text-zinc-100 outline-none focus:border-amber-500 cursor-pointer"
                    >
                      {Object.entries(messages.environments)
                        .filter(([k]) => k !== 'all')
                        .map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs text-zinc-400">{f.tagsLabel}</label>
                    <input
                      value={form.tagsInput}
                      onChange={(e) => setField('tagsInput', e.target.value)}
                      placeholder={f.tagsPlaceholder}
                      className="w-full rounded-xl border border-zinc-700/85 bg-[#0a0a0f] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-amber-500"
                    />
                  </div>

                  {!isDomain && (
                    <>
                      <div>
                        <label className="mb-1 block text-xs text-zinc-400">
                          {f.regionLabel}
                        </label>
                        <input
                          value={form.region}
                          onChange={(e) => setField('region', e.target.value)}
                          placeholder={f.regionPlaceholder}
                          className="w-full rounded-xl border border-zinc-700/85 bg-[#0a0a0f] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-amber-500"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs text-zinc-400">
                          {f.specsLabel}
                        </label>
                        <input
                          value={form.specs}
                          onChange={(e) => setField('specs', e.target.value)}
                          placeholder={f.specsPlaceholder}
                          className="w-full rounded-xl border border-zinc-700/85 bg-[#0a0a0f] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-amber-500"
                        />
                      </div>
                    </>
                  )}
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
              {f.cancel}
            </button>
            <button
              type="submit"
              className="rounded-xl bg-amber-500 px-6 py-2 text-xs font-bold text-zinc-950 shadow-[0_0_20px_rgba(245,158,11,0.22)] hover:bg-amber-400 transition-all cursor-pointer"
            >
              {f.save}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

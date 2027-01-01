import React, { useState } from 'react';
import {
  X,
  Server,
  Globe,
  Database,
  Cloud,
  ChevronDown,
  ChevronRight
} from 'lucide-react';
import { humanizeKeyName } from '../utils/vaultFilters';

const QUICK_TYPES = [
  { id: 'vps', icon: Server },
  { id: 'domain', icon: Globe },
  { id: 'database', icon: Database },
  { id: 'saas', icon: Cloud }
];

const ORG_PRESETS = ['Colibri', 'Phomenta', 'Pessoal'];

export function AssetFormModal({
  open,
  form,
  sshKeys,
  onChange,
  onClose,
  onSubmit,
  messages
}) {
  const [showMore, setShowMore] = useState(false);

  if (!open) return null;
  const f = messages.assetForm;
  const setField = (key, val) => onChange({ ...form, [key]: val });
  const needsSsh = form.kind === 'vps' || form.kind === 'database';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <form
        onSubmit={onSubmit}
        className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-2xl border border-zinc-800 bg-[#121217] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4">
          <h3 className="text-base font-bold text-zinc-100">
            {form.id ? f.editTitle : f.createTitle}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto p-6">
          {/* Step 1: Visual Type Picker */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-zinc-300">{f.stepTypeLabel}</label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {QUICK_TYPES.map((qt) => {
                const Icon = qt.icon;
                const active = form.kind === qt.id;
                return (
                  <button
                    key={qt.id}
                    type="button"
                    onClick={() => setField('kind', qt.id)}
                    className={`flex flex-col items-center gap-1.5 rounded-xl border p-3 text-xs font-semibold transition-all cursor-pointer ${
                      active
                        ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                        : 'border-zinc-800 bg-[#0b0b0f] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                    }`}
                  >
                    <Icon className={`size-4 ${active ? 'text-amber-400' : 'text-zinc-500'}`} />
                    <span className="truncate">{messages.kinds[qt.id]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 1.5: Organization Picker (Colibri / Phomenta / Pessoal) */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-zinc-300">{f.orgLabel}</label>
            <div className="grid grid-cols-3 gap-2">
              {ORG_PRESETS.map((orgName) => {
                const active = (form.organization || 'Colibri') === orgName;
                return (
                  <button
                    key={orgName}
                    type="button"
                    onClick={() => setField('organization', orgName)}
                    className={`rounded-xl border py-2 px-3 text-xs font-bold transition-all cursor-pointer ${
                      active
                        ? 'border-amber-500/60 bg-amber-500 text-zinc-950'
                        : 'border-zinc-800 bg-[#0b0b0f] text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    {orgName}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Basic Friendly Identity */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-zinc-300">{f.nameLabel}</label>
              <input
                required
                value={form.name}
                onChange={(e) => setField('name', e.target.value)}
                placeholder={f.namePlaceholder}
                className="w-full rounded-xl border border-zinc-700 bg-[#09090c] px-3.5 py-2.5 text-xs text-zinc-100 outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">
                {f.providerLabel}
              </label>
              <input
                value={form.provider}
                onChange={(e) => setField('provider', e.target.value)}
                placeholder={f.providerPlaceholder}
                className="w-full rounded-xl border border-zinc-700 bg-[#09090c] px-3.5 py-2 text-xs text-zinc-100 outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-300">{f.groupLabel}</label>
              <input
                value={form.group}
                onChange={(e) => setField('group', e.target.value)}
                placeholder={f.groupPlaceholder}
                className="w-full rounded-xl border border-zinc-700 bg-[#09090c] px-3.5 py-2 text-xs text-zinc-100 outline-none focus:border-amber-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-zinc-300">
                {f.panelUrlLabel}
              </label>
              <input
                value={form.panelUrl}
                onChange={(e) => setField('panelUrl', e.target.value)}
                placeholder={f.panelUrlPlaceholder}
                className="w-full rounded-xl border border-zinc-700 bg-[#09090c] px-3.5 py-2 text-xs text-zinc-100 outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {/* Step 3: SSH Section (ONLY shown for Servers / Databases!) */}
          {needsSsh && (
            <div className="space-y-3 rounded-2xl border border-zinc-800/90 bg-[#0d0d12] p-4">
              <div className="text-xs font-semibold text-amber-300">{f.sshSectionTitle}</div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs text-zinc-400">{f.hostLabel}</label>
                  <input
                    value={form.host}
                    onChange={(e) => setField('host', e.target.value)}
                    placeholder={f.hostPlaceholder}
                    className="w-full rounded-xl border border-zinc-700 bg-[#09090c] px-3.5 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs text-zinc-400">{f.sshUserLabel}</label>
                  <input
                    value={form.sshUser}
                    onChange={(e) => setField('sshUser', e.target.value)}
                    placeholder={f.sshUserPlaceholder}
                    className="w-full rounded-xl border border-zinc-700 bg-[#09090c] px-3.5 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs text-zinc-400">{f.sshPortLabel}</label>
                  <input
                    type="number"
                    min="1"
                    max="65535"
                    value={form.sshPort}
                    onChange={(e) => setField('sshPort', e.target.value)}
                    className="w-full rounded-xl border border-zinc-700 bg-[#09090c] px-3.5 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-amber-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs text-zinc-400">{f.sshKeyLabel}</label>
                  <select
                    value={form.sshKeyPath}
                    onChange={(e) => setField('sshKeyPath', e.target.value)}
                    className="w-full rounded-xl border border-zinc-700 bg-[#09090c] px-3.5 py-2 text-xs text-zinc-100 outline-none focus:border-amber-500"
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
            </div>
          )}

          {/* Step 4: Cost & Notes */}
          <div className="space-y-3 rounded-2xl border border-zinc-800/90 bg-[#0d0d12] p-4">
            <div className="text-xs font-semibold text-zinc-300">{f.costSectionTitle}</div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs text-zinc-400">{f.costAmountLabel}</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.costAmount}
                  onChange={(e) => setField('costAmount', e.target.value)}
                  className="w-full rounded-xl border border-zinc-700 bg-[#09090c] px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">{f.costCurrencyLabel}</label>
                <select
                  value={form.costCurrency}
                  onChange={(e) => setField('costCurrency', e.target.value)}
                  className="w-full rounded-xl border border-zinc-700 bg-[#09090c] px-2.5 py-2 text-xs text-zinc-100 outline-none focus:border-amber-500"
                >
                  <option value="BRL">R$ (BRL)</option>
                  <option value="USD">US$ (USD)</option>
                  <option value="EUR">€ (EUR)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">{f.billingCycleLabel}</label>
                <select
                  value={form.billingCycle}
                  onChange={(e) => setField('billingCycle', e.target.value)}
                  className="w-full rounded-xl border border-zinc-700 bg-[#09090c] px-2.5 py-2 text-xs text-zinc-100 outline-none focus:border-amber-500"
                >
                  {Object.entries(messages.cycles).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">{f.nextRenewalLabel}</label>
                <input
                  type="date"
                  value={form.nextRenewal}
                  onChange={(e) => setField('nextRenewal', e.target.value)}
                  className="w-full rounded-xl border border-zinc-700 bg-[#09090c] px-2.5 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-amber-500"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">{f.notesLabel}</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setField('notes', e.target.value)}
              placeholder={f.notesPlaceholder}
              className="w-full rounded-xl border border-zinc-700 bg-[#09090c] px-3.5 py-2 text-xs text-zinc-100 outline-none focus:border-amber-500"
            />
          </div>

          {/* Progressive Disclosure: Extra Tech Details */}
          <div className="rounded-xl border border-zinc-800/80 bg-[#0d0d12]">
            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-medium text-zinc-400 hover:text-zinc-200 cursor-pointer"
            >
              <span>{f.moreDetailsToggle}</span>
              {showMore ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
            </button>
            {showMore && (
              <div className="grid grid-cols-1 gap-3 border-t border-zinc-800/80 p-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">{f.envLabel}</label>
                  <select
                    value={form.environment}
                    onChange={(e) => setField('environment', e.target.value)}
                    className="w-full rounded-xl border border-zinc-700 bg-[#09090c] px-3 py-2 text-xs text-zinc-100"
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
                  <label className="mb-1 block text-xs text-zinc-400">{f.regionLabel}</label>
                  <input
                    value={form.region}
                    onChange={(e) => setField('region', e.target.value)}
                    placeholder={f.regionPlaceholder}
                    className="w-full rounded-xl border border-zinc-700 bg-[#09090c] px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">{f.specsLabel}</label>
                  <input
                    value={form.specs}
                    onChange={(e) => setField('specs', e.target.value)}
                    placeholder={f.specsPlaceholder}
                    className="w-full rounded-xl border border-zinc-700 bg-[#09090c] px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">{f.tagsLabel}</label>
                  <input
                    value={form.tagsInput}
                    onChange={(e) => setField('tagsInput', e.target.value)}
                    placeholder={f.tagsPlaceholder}
                    className="w-full rounded-xl border border-zinc-700 bg-[#09090c] px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-zinc-800 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-zinc-700 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800 cursor-pointer"
          >
            {f.cancel}
          </button>
          <button
            type="submit"
            className="rounded-xl bg-amber-500 px-5 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-400 cursor-pointer"
          >
            {f.save}
          </button>
        </div>
      </form>
    </div>
  );
}

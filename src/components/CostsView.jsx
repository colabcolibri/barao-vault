import React, { useEffect, useState } from 'react';
import { Coins, CalendarClock, Layers, Save } from 'lucide-react';
import { formatCurrency } from '../utils/vaultFilters';

function BucketList({ title, buckets, totalMonthly, locale, kindLabels }) {
  return (
    <div className="bv-surface space-y-3 rounded-2xl p-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">{title}</h3>
      {!buckets || buckets.length === 0 ? (
        <p className="text-xs text-zinc-500">—</p>
      ) : (
        <div className="space-y-2.5">
          {buckets.map((b) => {
            const pct =
              totalMonthly > 0 ? Math.min(100, Math.round((b.monthlyBrl / totalMonthly) * 100)) : 0;
            const displayLabel = kindLabels ? kindLabels[b.label] || b.label : b.label;
            return (
              <div key={b.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-zinc-200">
                    {displayLabel}{' '}
                    <span className="font-mono text-xs text-zinc-500">({b.count})</span>
                  </span>
                  <span className="font-mono text-zinc-300 tabular-nums">
                    {formatCurrency(b.monthlyBrl, 'BRL', locale)}
                    <span className="text-zinc-500">/mês</span>
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-500 to-emerald-400"
                    style={{ width: `${Math.max(pct, b.monthlyBrl > 0 ? 4 : 0)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function CostsView({ costs, settings, locale, onSaveSettings, t, messages }) {
  const c = messages.costsView;
  const [draft, setDraft] = useState({
    usdToBrl: settings?.usdToBrl ?? 5.8,
    eurToBrl: settings?.eurToBrl ?? 6.25,
    renewalAlertDays: settings?.renewalAlertDays ?? 30,
    preferredTerminal: settings?.preferredTerminal ?? 'Terminal'
  });

  useEffect(() => {
    if (settings) {
      setDraft({
        usdToBrl: settings.usdToBrl,
        eurToBrl: settings.eurToBrl,
        renewalAlertDays: settings.renewalAlertDays,
        preferredTerminal: settings.preferredTerminal || 'Terminal'
      });
    }
  }, [settings]);

  async function handleSave(e) {
    e.preventDefault();
    await onSaveSettings({
      usdToBrl: Number(draft.usdToBrl) || 5.8,
      eurToBrl: Number(draft.eurToBrl) || 6.25,
      renewalAlertDays: Number(draft.renewalAlertDays) || 30,
      preferredTerminal: draft.preferredTerminal || 'Terminal'
    });
  }

  const byCurrency = Object.entries(costs?.byCurrencyMonthly || {});
  const renewals = costs?.upcomingRenewals || [];

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-5">
      <div className="mx-auto w-full max-w-6xl space-y-5 pb-8">
        {/* Top Metrics */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="bv-surface-gold rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-amber-300/90">
              <span>{c.monthlyCard}</span>
              <Coins className="size-4 text-amber-400" />
            </div>
            <div className="mt-1.5 text-2xl font-black text-zinc-50 tabular-nums">
              {formatCurrency(costs?.monthlyTotalBrl || 0, 'BRL', locale)}
            </div>
            {byCurrency.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-2 font-mono text-xs text-amber-200/80 tabular-nums">
                {byCurrency.map(([cur, val]) => (
                  <span key={cur}>{formatCurrency(val, cur, locale)}</span>
                ))}
              </div>
            )}
          </div>

          <div className="bv-surface rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>{c.annualCard}</span>
              <Coins className="size-4 text-emerald-400" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-zinc-100 tabular-nums">
              {formatCurrency(costs?.annualTotalBrl || 0, 'BRL', locale)}
            </div>
          </div>

          <div className="bv-surface rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>{c.paidItemsCard}</span>
              <Layers className="size-4 text-sky-400" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-zinc-100 tabular-nums">
              {costs?.paidAssetsCount || 0}
            </div>
            <div className="mt-1 text-xs text-zinc-500">
              {t('costsView.paidItemsSub', { total: costs?.totalAssetsCount || 0 })}
            </div>
          </div>

          <div className="bv-surface rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>{c.renewalsCard}</span>
              <CalendarClock className="size-4 text-amber-400" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-amber-400 tabular-nums">
              {renewals.length}
            </div>
            <div className="mt-1 text-xs text-zinc-500">
              {t('costsView.renewalsSub', { days: settings?.renewalAlertDays || 30 })}
            </div>
          </div>
        </div>

        {/* Exchange Rates & Preferences Bar */}
        <form
          onSubmit={handleSave}
          className="bv-surface flex flex-wrap items-end justify-between gap-3 rounded-2xl p-4"
        >
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="mb-1 block text-xs text-zinc-400">{c.usdRateLabel}</label>
              <input
                type="number"
                step="0.01"
                min="0.1"
                value={draft.usdToBrl}
                onChange={(e) => setDraft({ ...draft, usdToBrl: e.target.value })}
                className="w-28 rounded-lg border border-zinc-700 bg-[#09090c] px-2.5 py-1.5 font-mono text-xs text-zinc-100 outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-400">{c.eurRateLabel}</label>
              <input
                type="number"
                step="0.01"
                min="0.1"
                value={draft.eurToBrl}
                onChange={(e) => setDraft({ ...draft, eurToBrl: e.target.value })}
                className="w-28 rounded-lg border border-zinc-700 bg-[#09090c] px-2.5 py-1.5 font-mono text-xs text-zinc-100 outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-400">{c.alertDaysLabel}</label>
              <input
                type="number"
                min="1"
                max="365"
                value={draft.renewalAlertDays}
                onChange={(e) => setDraft({ ...draft, renewalAlertDays: e.target.value })}
                className="w-28 rounded-lg border border-zinc-700 bg-[#09090c] px-2.5 py-1.5 font-mono text-xs text-zinc-100 outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-400">{c.terminalLabel}</label>
              <select
                value={draft.preferredTerminal}
                onChange={(e) => setDraft({ ...draft, preferredTerminal: e.target.value })}
                className="rounded-lg border border-zinc-700 bg-[#09090c] px-3 py-1.5 text-xs text-zinc-100 outline-none focus:border-amber-500"
              >
                <option value="Terminal">macOS Terminal.app</option>
                <option value="iTerm">iTerm2</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 cursor-pointer"
          >
            <Save className="size-3.5" />
            {c.saveSettings}
          </button>
        </form>

        {/* Breakdowns */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <BucketList
            title={c.byProjectTitle}
            buckets={costs?.byGroup}
            totalMonthly={costs?.monthlyTotalBrl || 0}
            locale={locale}
          />
          <BucketList
            title={c.byKindTitle}
            buckets={costs?.byKind}
            totalMonthly={costs?.monthlyTotalBrl || 0}
            locale={locale}
            kindLabels={messages.kinds}
          />
          <BucketList
            title={c.byProviderTitle}
            buckets={costs?.byProvider}
            totalMonthly={costs?.monthlyTotalBrl || 0}
            locale={locale}
          />
        </div>

        {/* Upcoming Renewals */}
        <section className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            {c.renewalsTableTitle}
          </h3>
          {renewals.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-800 bg-[#111116] p-6 text-center text-xs text-zinc-400">
              {c.noRenewals}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-zinc-800 bg-[#111116]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800 bg-[#15151c] text-xs uppercase text-zinc-400">
                  <tr>
                    <th className="px-4 py-2.5">{messages.assetForm.nameLabel.replace(' *', '')}</th>
                    <th className="px-4 py-2.5">{messages.assetForm.providerLabel}</th>
                    <th className="px-4 py-2.5">{messages.assetForm.nextRenewalLabel}</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">{messages.assetForm.costAmountLabel}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {renewals.map((r) => (
                    <tr key={r.assetId}>
                      <td className="px-4 py-2.5 font-medium text-zinc-100">{r.assetName}</td>
                      <td className="px-4 py-2.5 text-zinc-400">{r.provider || '-'}</td>
                      <td className="px-4 py-2.5 font-mono text-zinc-300">{r.nextRenewal}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`rounded px-2 py-0.5 font-mono text-xs font-medium ${
                            r.urgency === 'overdue'
                              ? 'bg-red-500/15 text-red-300'
                              : r.urgency === 'urgent'
                              ? 'bg-amber-500/15 text-amber-300'
                              : 'bg-sky-500/15 text-sky-300'
                          }`}
                        >
                          {r.daysRemaining < 0 ? `${r.daysRemaining}d` : `${r.daysRemaining}d`}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-zinc-200 tabular-nums">
                        {formatCurrency(r.costAmount, r.costCurrency, locale)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

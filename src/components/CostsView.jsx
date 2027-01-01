import React, { useEffect, useMemo, useState } from 'react';
import {
  Coins,
  CalendarClock,
  Layers,
  Save,
  ExternalLink,
  Pencil,
  Repeat,
  Calendar,
  Receipt,
  SlidersHorizontal
} from 'lucide-react';
import { computeAssetMonthlyBrl, formatCurrency } from '../utils/vaultFilters';

function BucketList({ title, buckets, totalMonthly, locale, kindLabels }) {
  const paidOnly = useMemo(
    () => (buckets || []).filter((b) => (b.monthlyBrl || 0) > 0),
    [buckets]
  );

  return (
    <div className="bv-surface space-y-3 rounded-2xl p-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">{title}</h3>
      {paidOnly.length === 0 ? (
        <p className="text-xs text-zinc-500">—</p>
      ) : (
        <div className="space-y-2.5">
          {paidOnly.map((b) => {
            const pct =
              totalMonthly > 0 ? Math.min(100, Math.round((b.monthlyBrl / totalMonthly) * 100)) : 0;
            const displayLabel = kindLabels ? kindLabels[b.label] || b.label : b.label;
            return (
              <div key={b.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-zinc-200">{displayLabel}</span>
                  <span className="font-mono text-zinc-200 tabular-nums">
                    {formatCurrency(b.monthlyBrl, 'BRL', locale)}
                    <span className="text-zinc-500">/mês</span>
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-500 to-emerald-400"
                    style={{ width: `${Math.max(pct, 5)}%` }}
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

export function CostsView({
  assets,
  costs,
  settings,
  selectedOrg,
  selectedProject,
  locale,
  onSaveSettings,
  onEditAsset,
  onOpenExternal,
  t,
  messages
}) {
  const c = messages.costsView;
  const [activeTab, setActiveTab] = useState('monthly');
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

  const scopedAssets = useMemo(() => {
    const list = assets || [];
    const orgNeedle = String(selectedOrg || '').trim().toLowerCase();
    const projNeedle = String(selectedProject || '').trim().toLowerCase();
    return list.filter((a) => {
      if (orgNeedle) {
        const aOrg = String(a.organization || 'Colibri').trim().toLowerCase();
        if (aOrg !== orgNeedle) return false;
      }
      if (projNeedle) {
        const grp = String(a.group || '').trim().toLowerCase();
        if (projNeedle === '__ungrouped__' ? grp : grp !== projNeedle) return false;
      }
      return true;
    });
  }, [assets, selectedOrg, selectedProject]);

  const { monthlyItems, yearlyItems, oneTimeItems, scopedMonthlyBrl, byCur } = useMemo(() => {
    const monthly = [];
    const yearly = [];
    const oneTime = [];
    let totalMo = 0;
    const curTotals = {};

    for (const item of scopedAssets) {
      const amt = Number(item.costAmount) || 0;
      const moBrl = computeAssetMonthlyBrl(item, settings);

      if (item.billingCycle === 'monthly' && (amt > 0 || item.nextRenewal)) {
        monthly.push({ item, moBrl });
        totalMo += moBrl;
        if (amt > 0) {
          curTotals[item.costCurrency || 'BRL'] =
            (curTotals[item.costCurrency || 'BRL'] || 0) + amt;
        }
      } else if (item.billingCycle === 'yearly' && (amt > 0 || item.nextRenewal)) {
        yearly.push({ item, moBrl });
        totalMo += moBrl;
        if (amt > 0) {
          curTotals[item.costCurrency || 'BRL'] =
            (curTotals[item.costCurrency || 'BRL'] || 0) + amt / 12;
        }
      } else if (item.billingCycle === 'one_time' && amt > 0) {
        oneTime.push({ item, moBrl: 0 });
      }
    }

    monthly.sort((a, b) => b.moBrl - a.moBrl || a.item.name.localeCompare(b.item.name));
    yearly.sort((a, b) => b.moBrl - a.moBrl || a.item.name.localeCompare(b.item.name));
    oneTime.sort((a, b) => (b.item.costAmount || 0) - (a.item.costAmount || 0));

    return {
      monthlyItems: monthly,
      yearlyItems: yearly,
      oneTimeItems: oneTime,
      scopedMonthlyBrl: totalMo,
      byCur: Object.entries(curTotals)
    };
  }, [scopedAssets, settings]);

  const renewals = useMemo(() => {
    const all = costs?.upcomingRenewals || [];
    if (!selectedProject && !selectedOrg) return all;
    const validIds = new Set(scopedAssets.map((a) => a.id));
    return all.filter((r) => validIds.has(r.assetId));
  }, [costs?.upcomingRenewals, scopedAssets, selectedOrg, selectedProject]);

  function renderSubscriptionTable(rows, emptyLabel, isOneTime = false) {
    if (rows.length === 0) {
      return (
        <div className="rounded-2xl border border-dashed border-zinc-800 bg-[#111116] p-8 text-center text-xs text-zinc-400">
          {emptyLabel}
        </div>
      );
    }

    return (
      <div className="overflow-x-auto rounded-2xl border border-zinc-800 bg-[#111116]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-zinc-800 bg-[#15151c] text-xs font-semibold text-zinc-400">
            <tr>
              <th className="px-4 py-3">{c.colService}</th>
              <th className="px-4 py-3">{c.colProject}</th>
              <th className="px-4 py-3 text-right">{c.colOriginalPrice}</th>
              {!isOneTime && <th className="px-4 py-3 text-right">{c.colMonthlyEquiv}</th>}
              {!isOneTime && <th className="px-4 py-3">{c.colNextDue}</th>}
              <th className="px-4 py-3 text-right">{c.colActions}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70">
            {rows.map(({ item, moBrl }) => {
              const hasPrice = Number(item.costAmount) > 0;
              return (
                <tr key={item.id} className="hover:bg-zinc-900/50 transition-colors">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-zinc-100">{item.name}</div>
                    <div className="mt-0.5 text-xs text-zinc-400">
                      {[item.provider, item.specs].filter(Boolean).join(' • ')}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-zinc-800 px-2 py-0.5 text-xs font-medium text-zinc-200">
                        {item.organization || 'Colibri'}
                      </span>
                      {item.group && item.group !== item.organization && (
                        <span className="rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-300">
                          {item.group}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {hasPrice ? (
                      <span className="font-bold text-zinc-100">
                        {formatCurrency(item.costAmount, item.costCurrency, locale)}
                        <span className="font-sans font-normal text-zinc-400">
                          {item.billingCycle === 'monthly'
                            ? messages.infra.perMonthShort
                            : item.billingCycle === 'yearly'
                            ? messages.infra.perYearShort
                            : ''}
                        </span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onEditAsset?.(item)}
                        className="rounded-lg border border-dashed border-amber-500/40 bg-amber-500/10 px-2.5 py-1 font-sans text-xs font-semibold text-amber-300 hover:bg-amber-500/20 cursor-pointer"
                      >
                        + {c.setPriceBtn}
                      </button>
                    )}
                  </td>
                  {!isOneTime && (
                    <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-400 tabular-nums">
                      {moBrl > 0 ? `${formatCurrency(moBrl, 'BRL', locale)}/mês` : '—'}
                    </td>
                  )}
                  {!isOneTime && (
                    <td className="px-4 py-3 font-mono text-zinc-300">
                      {item.nextRenewal || <span className="text-zinc-500">—</span>}
                    </td>
                  )}
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {item.panelUrl && (
                        <button
                          type="button"
                          onClick={() => onOpenExternal?.(item.panelUrl)}
                          title={messages.infra.openPanel}
                          className="rounded-lg border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
                        >
                          <ExternalLink className="size-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onEditAsset?.(item)}
                        title={messages.common.edit}
                        className="rounded-lg border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-amber-300 cursor-pointer"
                      >
                        <Pencil className="size-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-6">
      <div className="mx-auto w-full max-w-6xl space-y-5 pb-8">
        {/* Header */}
        <div>
          <h2 className="text-xl font-bold tracking-tight text-zinc-100">{c.pageTitle}</h2>
          <p className="mt-0.5 text-xs text-zinc-400">{c.pageSubtitle}</p>
        </div>

        {/* Top 4 Metrics */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="bv-surface-gold rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-amber-300/90">
              <span>{c.monthlyCard}</span>
              <Coins className="size-4 text-amber-400" />
            </div>
            <div className="mt-1.5 text-2xl font-black text-zinc-50 tabular-nums">
              {formatCurrency(scopedMonthlyBrl, 'BRL', locale)}
            </div>
            {byCur.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-2 font-mono text-xs text-amber-200/80 tabular-nums">
                {byCur.map(([cur, val]) => (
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
              {formatCurrency(scopedMonthlyBrl * 12, 'BRL', locale)}
            </div>
          </div>

          <div className="bv-surface rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>{c.paidItemsCard}</span>
              <Layers className="size-4 text-sky-400" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-zinc-100 tabular-nums">
              {monthlyItems.length + yearlyItems.length}
            </div>
            <div className="mt-1 text-xs text-zinc-400">
              {t('costsView.paidItemsSub', {
                monthly: monthlyItems.length,
                yearly: yearlyItems.length
              })}
            </div>
          </div>

          <div
            onClick={() => setActiveTab('calendar')}
            className="bv-surface rounded-2xl p-4 hover:border-amber-500/35 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>{c.renewalsCard}</span>
              <CalendarClock className="size-4 text-amber-400" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-amber-400 tabular-nums">
              {renewals.length}
            </div>
            <div className="mt-1 text-xs text-zinc-400">
              {t('costsView.renewalsSub', { days: settings?.renewalAlertDays || 30 })}
            </div>
          </div>
        </div>

        {/* Segmented Subscription Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800/80 pb-3">
          {[
            {
              id: 'monthly',
              icon: Repeat,
              label: t('costsView.tabMonthly', { count: monthlyItems.length })
            },
            {
              id: 'yearly',
              icon: Calendar,
              label: t('costsView.tabYearly', { count: yearlyItems.length })
            },
            {
              id: 'calendar',
              icon: CalendarClock,
              label: t('costsView.tabCalendar', { count: renewals.length })
            },
            {
              id: 'one_time',
              icon: Receipt,
              label: t('costsView.tabOneTime', { count: oneTimeItems.length })
            }
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-amber-500 text-zinc-950 shadow-xs'
                    : 'border border-zinc-800 bg-[#13131a] text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                <Icon className="size-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Active Tab Table */}
        {activeTab === 'monthly' && renderSubscriptionTable(monthlyItems, c.emptyMonthly, false)}
        {activeTab === 'yearly' && renderSubscriptionTable(yearlyItems, c.emptyYearly, false)}
        {activeTab === 'one_time' && (
          <div className="space-y-2.5">
            <p className="rounded-xl border border-zinc-800 bg-[#13131a] px-3.5 py-2.5 text-xs text-zinc-300">
              {c.oneTimeExplain}
            </p>
            {renderSubscriptionTable(oneTimeItems, c.emptyOneTime, true)}
          </div>
        )}
        {activeTab === 'calendar' && (
          <section className="space-y-2.5">
            {renewals.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-zinc-800 bg-[#111116] p-8 text-center text-xs text-zinc-400">
                {c.noRenewals}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-zinc-800 bg-[#111116]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-800 bg-[#15151c] text-xs font-semibold text-zinc-400">
                    <tr>
                      <th className="px-4 py-3">{c.colService}</th>
                      <th className="px-4 py-3">{messages.assetForm.providerLabel}</th>
                      <th className="px-4 py-3">{c.colNextDue}</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">{c.colOriginalPrice}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {renewals.map((r) => (
                      <tr key={r.assetId} className="hover:bg-zinc-900/50">
                        <td className="px-4 py-3 font-semibold text-zinc-100">{r.assetName}</td>
                        <td className="px-4 py-3 text-zinc-400">{r.provider || '—'}</td>
                        <td className="px-4 py-3 font-mono text-zinc-200">{r.nextRenewal}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-md px-2 py-0.5 font-mono text-xs font-medium ${
                              r.urgency === 'overdue'
                                ? 'bg-red-500/20 text-red-300'
                                : r.urgency === 'urgent'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-emerald-500/15 text-emerald-300'
                            }`}
                          >
                            {r.daysRemaining < 0
                              ? t('infra.renewalOverdue', {
                                  days: Math.abs(r.daysRemaining),
                                  date: r.nextRenewal
                                })
                              : t('infra.renewalIn', {
                                  days: r.daysRemaining,
                                  date: r.nextRenewal
                                })}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-zinc-100 tabular-nums">
                          {r.costAmount > 0
                            ? formatCurrency(r.costAmount, r.costCurrency, locale)
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* Paid-Only Breakdown Charts (Zero $0 noise!) */}
        {!selectedProject && !selectedOrg && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <BucketList
              title={c.byOrgTitle}
              buckets={costs?.byOrganization}
              totalMonthly={costs?.monthlyTotalBrl || 0}
              locale={locale}
            />
            <BucketList
              title={c.byProjectTitle}
              buckets={costs?.byGroup}
              totalMonthly={costs?.monthlyTotalBrl || 0}
              locale={locale}
            />
            <BucketList
              title={c.byProviderTitle}
              buckets={costs?.byProvider}
              totalMonthly={costs?.monthlyTotalBrl || 0}
              locale={locale}
            />
          </div>
        )}

        {/* Collapsible Exchange Rates & Terminal Preferences */}
        <details className="bv-surface rounded-2xl p-4">
          <summary className="flex items-center gap-2 text-xs font-semibold text-zinc-300 cursor-pointer">
            <SlidersHorizontal className="size-3.5 text-amber-400" />
            <span>
              {t('costsView.settingsToggle', {
                usd: formatCurrency(settings?.usdToBrl || 5.8, 'BRL', locale),
                eur: formatCurrency(settings?.eurToBrl || 6.25, 'BRL', locale)
              })}
            </span>
          </summary>

          <form
            onSubmit={handleSave}
            className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-zinc-800/80 pt-4"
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
        </details>
      </div>
    </div>
  );
}

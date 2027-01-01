import React, { useState } from 'react';
import {
  Sparkles,
  ShieldAlert,
  ShieldCheck,
  Copy,
  KeyRound,
  Plus,
  Ban,
  Activity,
  Eye,
  Pencil,
  Sliders,
  ChevronDown,
  ChevronRight
} from 'lucide-react';
import { toast } from 'sonner';

const ROLES = ['admin', 'operator', 'viewer'];
const DOMAINS = ['infra', 'ssh', 'costs', 'vault'];
const ACTIONS = ['read', 'upsert', 'delete'];
const ORIGINS = ['antigravity', 'claude', 'cursor', 'cli', 'local'];

function detectActivePreset(policy) {
  const adminInfra = policy?.byRole?.admin?.infra || [];
  if (adminInfra.includes('delete')) return 'full';
  if (adminInfra.includes('upsert')) return 'edit';
  return 'read';
}

export function McpGovernanceView({
  mcpAdmin,
  onSavePolicy,
  onIssueToken,
  onRevokeToken,
  messages
}) {
  const m = messages.mcpView;
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [clientName, setClientName] = useState('');
  const [clientOrigin, setClientOrigin] = useState('antigravity');
  const [clientRole, setClientRole] = useState('admin');
  const [freshIssuedToken, setFreshIssuedToken] = useState(null);

  if (!mcpAdmin) {
    return <div className="p-6 text-xs text-zinc-400">...</div>;
  }

  const { endpoint, policy, clients = [], auditEvents = [], registeredTools = [] } = mcpAdmin;
  const activePreset = detectActivePreset(policy);

  async function copyText(val) {
    try {
      await navigator.clipboard.writeText(val);
      toast.success(messages.common.copied);
    } catch {
      // ignore
    }
  }

  function applySimplePreset(preset) {
    const actionsForAdmin =
      preset === 'full'
        ? ['read', 'upsert', 'delete']
        : preset === 'edit'
        ? ['read', 'upsert']
        : ['read'];
    const actionsForOperator =
      preset === 'read' ? ['read'] : ['read', 'upsert'];

    const byRole = {
      admin: {},
      operator: {},
      viewer: {}
    };
    for (const d of DOMAINS) {
      byRole.admin[d] = [...actionsForAdmin];
      byRole.operator[d] = [...actionsForOperator];
      byRole.viewer[d] = ['read'];
    }
    onSavePolicy({ ...policy, enabled: true, byRole });
  }

  function toggleGlobalEnabled() {
    onSavePolicy({ ...policy, enabled: !policy.enabled });
  }

  function setCatalogMode(mode) {
    onSavePolicy({ ...policy, catalogMode: mode });
  }

  function toggleRequireToken() {
    onSavePolicy({ ...policy, requireBearerToken: !policy.requireBearerToken });
  }

  function toggleRolePermission(role, domain, action) {
    const byRole = structuredClone(policy.byRole || {});
    if (!byRole[role]) byRole[role] = {};
    const current = Array.isArray(byRole[role][domain]) ? byRole[role][domain] : [];
    byRole[role][domain] = current.includes(action)
      ? current.filter((a) => a !== action)
      : [...current, action];
    onSavePolicy({ ...policy, byRole });
  }

  function toggleOriginCeiling(origin, action) {
    const byOrigin = structuredClone(policy.byOrigin || {});
    if (!byOrigin[origin]) byOrigin[origin] = { '*': ['read', 'upsert', 'delete'] };
    const current = Array.isArray(byOrigin[origin]['*']) ? byOrigin[origin]['*'] : [];
    byOrigin[origin]['*'] = current.includes(action)
      ? current.filter((a) => a !== action)
      : [...current, action];
    onSavePolicy({ ...policy, byOrigin });
  }

  function toggleToolEnabled(toolName) {
    const disabled = new Set(policy.disabledTools || []);
    if (disabled.has(toolName)) disabled.delete(toolName);
    else disabled.add(toolName);
    onSavePolicy({ ...policy, disabledTools: Array.from(disabled) });
  }

  async function handleCreateToken(e) {
    e.preventDefault();
    try {
      const issued = await onIssueToken({
        name: clientName,
        clientOrigin,
        role: clientRole
      });
      setFreshIssuedToken(issued.rawToken);
      setClientName('');
    } catch (err) {
      toast.error(String(err));
    }
  }

  const snippetObj = {
    mcpServers: {
      'barao-vault': freshIssuedToken
        ? {
            url: endpoint,
            headers: {
              Authorization: `Bearer ${freshIssuedToken}`
            }
          }
        : {
            url: endpoint
          }
    }
  };
  const snippetJson = JSON.stringify(snippetObj, null, 2);
  const headlessCmd = '"/Applications/Barao Vault.app/Contents/MacOS/barao-vault" --headless';

  const presets = [
    {
      id: 'read',
      icon: Eye,
      title: m.presetReadTitle,
      desc: m.presetReadDesc
    },
    {
      id: 'edit',
      icon: Pencil,
      title: m.presetEditTitle,
      desc: m.presetEditDesc
    },
    {
      id: 'full',
      icon: Sliders,
      title: m.presetFullTitle,
      desc: m.presetFullDesc
    }
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-6">
      <div className="mx-auto w-full max-w-4xl space-y-5 pb-10">
        {/* CARD 1: Simple Friendly Hero + Password Privacy Guarantee */}
        <section className="bv-surface space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Sparkles className="size-5 text-amber-400" />
                <h2 className="text-lg font-bold text-zinc-100">{m.title}</h2>
              </div>
              <p className="max-w-2xl text-xs leading-relaxed text-zinc-400">{m.subtitle}</p>
            </div>

            <button
              type="button"
              onClick={toggleGlobalEnabled}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold transition-colors cursor-pointer ${
                policy.enabled
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-red-500/40 bg-red-500/15 text-red-300'
              }`}
            >
              {policy.enabled ? (
                <ShieldCheck className="size-4" />
              ) : (
                <ShieldAlert className="size-4" />
              )}
              {policy.enabled ? m.statusEnabled : m.statusDisabled}
            </button>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3.5 text-xs text-emerald-200">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-400" />
            <span>{m.shieldBanner}</span>
          </div>
        </section>

        {/* CARD 2: Simple 1-Click Permission Presets */}
        <section className="bv-surface space-y-3 rounded-2xl p-5">
          <h3 className="text-sm font-bold text-zinc-100">{m.presetTitle}</h3>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {presets.map((p) => {
              const Icon = p.icon;
              const isSelected = policy.enabled && activePreset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applySimplePreset(p.id)}
                  className={`flex flex-col justify-between rounded-xl border p-4 text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'border-amber-500/50 bg-amber-500/12 ring-1 ring-amber-500/30'
                      : 'border-zinc-800 bg-[#0c0c10] hover:border-zinc-700'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Icon
                        className={`size-4 ${
                          isSelected ? 'text-amber-400' : 'text-zinc-500'
                        }`}
                      />
                      {isSelected && (
                        <span className="size-2 rounded-full bg-amber-400" />
                      )}
                    </div>
                    <div className="text-sm font-semibold text-zinc-100">{p.title}</div>
                    <p className="text-xs leading-relaxed text-zinc-400">{p.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* CARD 3: 1-Click Copy Configuration */}
        <section className="bv-surface space-y-3 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-zinc-100">{m.quickConnectTitle}</h3>
              <p className="text-xs text-zinc-400">{m.quickConnectDesc}</p>
            </div>
            <button
              type="button"
              onClick={() => copyText(snippetJson)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-400 cursor-pointer"
            >
              <Copy className="size-3.5" />
              {messages.common.copy}
            </button>
          </div>

          <pre className="overflow-x-auto rounded-xl border border-zinc-800 bg-[#0a0a0e] p-3.5 font-mono text-xs text-zinc-200">
            {snippetJson}
          </pre>
        </section>

        {/* PROGRESSIVE DISCLOSURE: Advanced Options Drawer */}
        <div className="rounded-2xl border border-zinc-800/90 bg-[#0e0e13]">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="flex w-full items-center justify-between px-5 py-4 text-left text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
          >
            <span>{showAdvanced ? m.advancedToggleClose : m.advancedToggleOpen}</span>
            {showAdvanced ? (
              <ChevronDown className="size-4 text-amber-400" />
            ) : (
              <ChevronRight className="size-4 text-zinc-500" />
            )}
          </button>

          {showAdvanced && (
            <div className="space-y-6 border-t border-zinc-800/80 p-5">
              {/* Catalog Mode & Token Requirement */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-2 rounded-xl border border-zinc-800 bg-[#0a0a0e] p-4 text-xs">
                  <div className="font-semibold text-zinc-200">{m.catalogModeLabel}</div>
                  <div className="grid grid-cols-1 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setCatalogMode('classic')}
                      className={`rounded-lg border px-3 py-2 text-left font-medium cursor-pointer ${
                        policy.catalogMode !== 'compact'
                          ? 'border-amber-500/45 bg-amber-500/15 text-amber-300'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                      }`}
                    >
                      {m.modeClassic}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCatalogMode('compact')}
                      className={`rounded-lg border px-3 py-2 text-left font-medium cursor-pointer ${
                        policy.catalogMode === 'compact'
                          ? 'border-amber-500/45 bg-amber-500/15 text-amber-300'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                      }`}
                    >
                      {m.modeCompact}
                    </button>
                  </div>
                </div>

                <div className="flex flex-col justify-between rounded-xl border border-zinc-800 bg-[#0a0a0e] p-4 text-xs">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(policy.requireBearerToken)}
                      onChange={toggleRequireToken}
                      className="mt-0.5 accent-amber-500"
                    />
                    <div>
                      <div className="font-semibold text-zinc-200">{m.requireTokenLabel}</div>
                      <div className="mt-1 text-zinc-400">
                        {policy.requireBearerToken ? m.requireTokenOnDesc : m.requireTokenOffDesc}
                      </div>
                    </div>
                  </label>

                  <div className="mt-3 flex items-center justify-between border-t border-zinc-800/80 pt-2.5">
                    <span className="text-zinc-500">{m.headlessCmdLabel}:</span>
                    <button
                      type="button"
                      onClick={() => copyText(headlessCmd)}
                      className="font-mono text-amber-400 hover:underline cursor-pointer"
                    >
                      Copiar comando
                    </button>
                  </div>
                </div>
              </div>

              {/* Tokens */}
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <KeyRound className="size-4 text-amber-400" />
                  <h4 className="text-xs font-semibold text-zinc-200">{m.clientsTitle}</h4>
                </div>

                <form onSubmit={handleCreateToken} className="flex flex-wrap items-center gap-2">
                  <input
                    required
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder={m.clientNamePlaceholder}
                    className="min-w-[200px] flex-1 rounded-lg border border-zinc-700 bg-[#09090c] px-3 py-2 text-xs text-zinc-100 outline-none focus:border-amber-500"
                  />
                  <select
                    value={clientOrigin}
                    onChange={(e) => setClientOrigin(e.target.value)}
                    className="rounded-lg border border-zinc-700 bg-[#09090c] px-2.5 py-2 text-xs text-zinc-200"
                  >
                    {ORIGINS.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                  <select
                    value={clientRole}
                    onChange={(e) => setClientRole(e.target.value)}
                    className="rounded-lg border border-zinc-700 bg-[#09090c] px-2.5 py-2 text-xs text-zinc-200"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400 cursor-pointer"
                  >
                    <Plus className="size-3.5" />
                    {m.issueTokenBtn}
                  </button>
                </form>

                {freshIssuedToken && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-amber-300">{m.newTokenAlert}</div>
                      <code className="mt-1 block truncate font-mono text-zinc-100">
                        {freshIssuedToken}
                      </code>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(freshIssuedToken)}
                      className="shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-zinc-950 hover:bg-amber-400 cursor-pointer"
                    >
                      {messages.common.copy}
                    </button>
                  </div>
                )}

                {clients.length === 0 ? (
                  <p className="text-xs text-zinc-500">{m.noClients}</p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {clients.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-[#0a0a0e] px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-2 font-medium text-zinc-200">
                            <span>{c.name}</span>
                            <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-xs text-amber-300">
                              {c.role}
                            </span>
                          </div>
                          <div className="mt-0.5 font-mono text-xs text-zinc-500">
                            {c.tokenPrefix}
                          </div>
                        </div>
                        {c.revoked ? (
                          <span className="rounded bg-red-500/15 px-2 py-0.5 text-xs text-red-300">
                            {m.revokedBadge}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onRevokeToken(c)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-xs text-red-300 hover:bg-red-600 hover:text-white cursor-pointer"
                          >
                            <Ban className="size-3" />
                            {m.revokeBtn}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Role Matrix & Origin Ceilings */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="space-y-2 lg:col-span-7">
                  <h4 className="text-xs font-semibold text-zinc-300">{m.matrixTitle}</h4>
                  <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-[#0a0a0e] p-3">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-zinc-800 text-zinc-400">
                        <tr>
                          <th className="py-2 pr-3">Role</th>
                          {DOMAINS.map((d) => (
                            <th key={d} className="px-2 py-2 font-mono">
                              {d}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800/70">
                        {ROLES.map((role) => (
                          <tr key={role}>
                            <td className="py-2.5 pr-3 font-mono font-semibold text-zinc-200">
                              {role}
                            </td>
                            {DOMAINS.map((dom) => {
                              const allowed = policy.byRole?.[role]?.[dom] || [];
                              return (
                                <td key={dom} className="px-2 py-2.5">
                                  <div className="flex flex-wrap gap-1">
                                    {ACTIONS.map((act) => {
                                      const on = allowed.includes(act);
                                      return (
                                        <button
                                          key={act}
                                          type="button"
                                          onClick={() => toggleRolePermission(role, dom, act)}
                                          className={`rounded px-2 py-0.5 font-mono text-xs font-semibold cursor-pointer ${
                                            on
                                              ? act === 'delete'
                                                ? 'border border-red-500/40 bg-red-500/25 text-red-300'
                                                : 'border border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                                              : 'border border-zinc-800 bg-zinc-950 text-zinc-600'
                                          }`}
                                        >
                                          {act[0].toUpperCase()}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="space-y-2 lg:col-span-5">
                  <h4 className="text-xs font-semibold text-zinc-300">{m.originsTitle}</h4>
                  <div className="space-y-1.5">
                    {ORIGINS.map((orig) => {
                      const allowed = policy.byOrigin?.[orig]?.['*'] || [];
                      return (
                        <div
                          key={orig}
                          className="flex items-center justify-between rounded-xl border border-zinc-800 bg-[#0a0a0e] px-3 py-2 text-xs"
                        >
                          <span className="font-mono font-medium text-zinc-200">{orig}</span>
                          <div className="flex gap-1.5">
                            {ACTIONS.map((act) => {
                              const on = allowed.includes(act);
                              return (
                                <button
                                  key={act}
                                  type="button"
                                  onClick={() => toggleOriginCeiling(orig, act)}
                                  className={`rounded px-2 py-0.5 font-mono text-xs cursor-pointer ${
                                    on
                                      ? 'border border-amber-500/40 bg-amber-500/15 text-amber-300'
                                      : 'border border-zinc-800 bg-zinc-900 text-zinc-600'
                                  }`}
                                >
                                  {act}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Per-Tool Toggles */}
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-zinc-300">{m.toolsTitle}</h4>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {registeredTools.map((tool) => (
                    <label
                      key={tool.name}
                      className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-[#0a0a0e] px-3.5 py-2.5 text-xs cursor-pointer"
                    >
                      <span className="truncate font-mono text-zinc-200">{tool.name}</span>
                      <input
                        type="checkbox"
                        checked={tool.enabled}
                        onChange={() => toggleToolEnabled(tool.name)}
                        className="size-4 accent-amber-500"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* Recent AI Activity Log */}
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <Activity className="size-4 text-emerald-400" />
                  <h4 className="text-xs font-semibold text-zinc-300">{m.auditTitle}</h4>
                </div>
                {auditEvents.length === 0 ? (
                  <p className="text-xs text-zinc-500">{m.noAudit}</p>
                ) : (
                  <div className="max-h-56 overflow-y-auto rounded-xl border border-zinc-800 bg-[#0a0a0e]">
                    <table className="w-full text-left text-xs">
                      <tbody className="divide-y divide-zinc-800/60 font-mono">
                        {auditEvents.slice(0, 25).map((ev, idx) => (
                          <tr key={`${ev.timestamp}-${idx}`}>
                            <td className="px-3 py-2 text-zinc-500">
                              {ev.timestamp.slice(11, 19)}
                            </td>
                            <td className="px-3 py-2 text-emerald-300">{ev.outcome}</td>
                            <td className="px-3 py-2 text-zinc-200">{ev.tool}</td>
                            <td className="px-3 py-2 text-zinc-400">
                              {ev.reason || ev.resourceId || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { getVersion } from '@tauri-apps/api/app';
import { Toaster, toast } from 'sonner';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { BentoOverview } from './components/BentoOverview';
import { InfraMasterDetail } from './components/InfraMasterDetail';
import { AssetFormModal } from './components/AssetFormModal';
import { SshMacView } from './components/SshMacView';
import { VaultView } from './components/VaultView';
import { CostsView } from './components/CostsView';
import { McpGovernanceView } from './components/McpGovernanceView';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { OrgVendorManagerModal } from './components/OrgVendorManagerModal';
import { useVaultData } from './hooks/useVaultData';
import {
  cleanRedundantGroup,
  compareSemver,
  computeAssetMonthlyBrl,
  computeSecurityPosture,
  getOrganizationSummaries,
  getProjectSummaries,
  getProviderSummaries,
  normalizeOrgName,
  normalizeTags,
  pickReleaseDownloadUrl
} from './utils/vaultFilters';
import { useI18n } from './i18n';

const EMPTY_ASSET_FORM = {
  id: '',
  name: '',
  kind: 'vps',
  organization: 'Colibri',
  environment: 'prod',
  provider: '',
  group: '',
  host: '',
  sshPort: 22,
  sshUser: 'root',
  sshKeyPath: '',
  panelUrl: '',
  region: '',
  specs: '',
  costAmount: 0,
  costCurrency: 'BRL',
  billingCycle: 'monthly',
  nextRenewal: '',
  tagsInput: '',
  notes: ''
};

export default function App() {
  const { locale, setLocale, t, messages } = useI18n();
  const [view, setView] = useState('overview');
  const [appVersion, setAppVersion] = useState('0.7.0');
  const [updateInfo, setUpdateInfo] = useState(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [selectedOrg, setSelectedOrg] = useState('');
  const [selectedProject, setSelectedProject] = useState('');
  const [selectedAssetId, setSelectedAssetId] = useState(null);
  const [selectedVaultId, setSelectedVaultId] = useState(null);
  const [pendingDraftAsset, setPendingDraftAsset] = useState(null);

  const [showSpotlight, setShowSpotlight] = useState(false);
  const [showAssetModal, setShowAssetModal] = useState(false);
  const [entityManagerTab, setEntityManagerTab] = useState(null);
  const [assetForm, setAssetForm] = useState(EMPTY_ASSET_FORM);
  const [confirmState, setConfirmState] = useState(null);

  const {
    snapshot,
    vaultItems,
    mcpAdmin,
    probingAll,
    probingId,
    refresh,
    saveAsset,
    deleteAsset,
    importSshConfig,
    probeOne,
    probeAll,
    openSshTerminal,
    killSshPid,
    openExternal,
    fixKeyPermissions,
    saveSettings,
    manageOrganization,
    manageProvider,
    initVault,
    unlockVault,
    unlockWithKeychain,
    clearKeychain,
    lockVault,
    revealVaultItem,
    saveVaultRecord,
    deleteVaultRecord,
    saveMcpPolicy,
    issueClientToken,
    revokeClientToken
  } = useVaultData({ t, messages });

  const handleCheckUpdates = useCallback(
    async ({ silent = false, currentVersion } = {}) => {
      const baseVersion = currentVersion || appVersion;
      if (!silent) setCheckingUpdate(true);
      try {
        const res = await fetch(
          'https://api.github.com/repos/colabcolibri/barao-vault/releases/latest',
          { headers: { Accept: 'application/vnd.github+json' } }
        );
        if (res.status === 404) {
          if (!silent) {
            toast.success(t('nav.upToDate', { version: `v${baseVersion}` }));
          }
          return;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const latest = String(data.tag_name || '').trim().replace(/^v/i, '');
        if (latest && compareSemver(latest, baseVersion) > 0) {
          const urls = pickReleaseDownloadUrl(
            data,
            typeof navigator !== 'undefined' ? navigator.userAgent : ''
          );
          const info = { version: latest, ...urls };
          setUpdateInfo(info);
          toast.info(t('nav.newVersionAvailable', { version: `v${latest}` }), {
            duration: 12000,
            action: {
              label: messages.nav.downloadNow,
              onClick: () => openExternal(urls.directAssetUrl || urls.pageUrl)
            }
          });
        } else {
          setUpdateInfo(null);
          if (!silent) {
            toast.success(t('nav.upToDate', { version: `v${baseVersion}` }));
          }
        }
      } catch {
        if (!silent) {
          toast.error(messages.nav.updateCheckError);
        }
      } finally {
        if (!silent) setCheckingUpdate(false);
      }
    },
    [appVersion, messages.nav.downloadNow, messages.nav.updateCheckError, openExternal, t]
  );

  useEffect(() => {
    let timer;
    getVersion()
      .then((ver) => {
        setAppVersion(ver);
        timer = setTimeout(() => {
          handleCheckUpdates({ silent: true, currentVersion: ver });
        }, 2500);
      })
      .catch(() => {});
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, []);

  // Global ⌘K / Ctrl+K Spotlight shortcut
  useEffect(() => {
    function onKeyDown(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowSpotlight((prev) => !prev);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const security = useMemo(
    () => computeSecurityPosture(snapshot, mcpAdmin),
    [snapshot, mcpAdmin]
  );

  const handleFixAllLooseKeys = useCallback(
    async (paths = []) => {
      for (const p of paths) {
        await fixKeyPermissions(p);
      }
    },
    [fixKeyPermissions]
  );

  const organizations = useMemo(
    () => getOrganizationSummaries(snapshot.assets, vaultItems, snapshot.settings),
    [snapshot.assets, vaultItems, snapshot.settings]
  );

  const providers = useMemo(
    () =>
      getProviderSummaries(
        snapshot.assets,
        vaultItems,
        snapshot.settings,
        selectedOrg
      ),
    [snapshot.assets, vaultItems, snapshot.settings, selectedOrg]
  );

  const projects = useMemo(
    () =>
      getProjectSummaries(
        snapshot.assets,
        vaultItems,
        snapshot.settings,
        selectedOrg
      ),
    [snapshot.assets, vaultItems, snapshot.settings, selectedOrg]
  );

  const formProjects = useMemo(
    () =>
      getProjectSummaries(
        snapshot.assets,
        vaultItems,
        snapshot.settings,
        assetForm.organization
      ),
    [snapshot.assets, vaultItems, snapshot.settings, assetForm.organization]
  );

  const handleQuickCreateOrg = useCallback(
    async (orgName) => {
      await manageOrganization({ action: 'add', name: orgName });
    },
    [manageOrganization]
  );

  const orgScopedAssets = useMemo(() => {
    const all = snapshot.assets || [];
    if (!selectedOrg) return all;
    return all.filter(
      (a) => normalizeOrgName(a.organization).toLowerCase() === selectedOrg.toLowerCase()
    );
  }, [snapshot.assets, selectedOrg]);

  const orgScopedMonthlyBrl = useMemo(
    () =>
      orgScopedAssets.reduce(
        (acc, a) => acc + computeAssetMonthlyBrl(a, snapshot.settings),
        0
      ),
    [orgScopedAssets, snapshot.settings]
  );

  const stationCounts = useMemo(() => {
    let vps = 0;
    let domains = 0;
    let systems = 0;
    for (const a of orgScopedAssets) {
      if (a.kind === 'vps') vps += 1;
      else if (a.kind === 'domain') domains += 1;
      else systems += 1;
    }
    return { vps, domains, systems };
  }, [orgScopedAssets]);

  const stationForKind = (kind) => {
    if (kind === 'vps') return 'vps';
    if (kind === 'domain') return 'domains';
    return 'systems';
  };

  const handleSelectOrg = useCallback((orgKey) => {
    setSelectedOrg(orgKey);
    setSelectedProject('');
  }, []);

  const handleOpenNewAsset = useCallback(() => {
    const defaultKey = snapshot.ssh?.keys?.[0]?.privatePath || '';
    const activeOrgName =
      organizations.find((o) => o.key === selectedOrg)?.name || 'Colibri';
    const activeProjName =
      projects.find((p) => p.key === selectedProject)?.name || '';
    const defaultKind =
      view === 'domains' ? 'domain' : view === 'systems' || view === 'costs' ? 'saas' : 'vps';
    setAssetForm({
      ...EMPTY_ASSET_FORM,
      kind: defaultKind,
      organization: activeOrgName,
      billingCycle: defaultKind === 'vps' || defaultKind === 'saas' ? 'monthly' : 'yearly',
      sshKeyPath: defaultKind === 'vps' ? defaultKey : '',
      group: activeProjName
    });
    setShowAssetModal(true);
  }, [snapshot.ssh?.keys, organizations, selectedOrg, projects, selectedProject, view]);

  const handleInspectAsset = useCallback(
    (assetId) => {
      const target = (snapshot.assets || []).find((a) => a.id === assetId);
      setSelectedAssetId(assetId);
      setView(stationForKind(target?.kind));
    },
    [snapshot.assets]
  );

  const handleInspectVaultItem = useCallback((vaultId) => {
    setSelectedVaultId(vaultId);
    setView('vault');
  }, []);

  async function handleSaveAssetForm(e, overrideForm = null) {
    e.preventDefault();
    const src = overrideForm || assetForm;
    try {
      const org = src.organization || organizations[0]?.name || 'Colibri';
      const saved = await saveAsset({
        id: src.id || '',
        name: src.name,
        kind: src.kind,
        organization: org,
        environment: src.environment,
        provider: src.provider,
        group: cleanRedundantGroup(src.group, org, src.provider),
        tags: normalizeTags(src.tagsInput),
        host: src.host,
        sshPort: Number(src.sshPort) || 22,
        sshUser: src.sshUser,
        sshKeyPath: src.sshKeyPath,
        panelUrl: src.panelUrl,
        region: src.region,
        specs: src.specs,
        costAmount: Number(src.costAmount) || 0,
        costCurrency: src.costCurrency,
        billingCycle: src.billingCycle,
        nextRenewal: src.nextRenewal,
        notes: src.notes,
        createdAt: '',
        updatedAt: ''
      });
      setShowAssetModal(false);
      setAssetForm(EMPTY_ASSET_FORM);
      if (saved?.id) {
        setSelectedAssetId(saved.id);
        if (view !== 'costs') {
          setView(stationForKind(saved.kind));
        }
      }
    } catch (err) {
      toast.error(String(err));
    }
  }

  function handleOpenEditAsset(asset) {
    setAssetForm({
      id: asset.id,
      name: asset.name || '',
      kind: asset.kind || 'vps',
      organization: asset.organization || 'Colibri',
      environment: asset.environment || 'prod',
      provider: asset.provider || '',
      group: asset.group || '',
      host: asset.host || '',
      sshPort: asset.sshPort || 22,
      sshUser: asset.sshUser || '',
      sshKeyPath: asset.sshKeyPath || '',
      panelUrl: asset.panelUrl || '',
      region: asset.region || '',
      specs: asset.specs || '',
      costAmount: asset.costAmount ?? 0,
      costCurrency: asset.costCurrency || 'BRL',
      billingCycle: asset.billingCycle || 'monthly',
      nextRenewal: asset.nextRenewal || '',
      tagsInput: (asset.tags || []).join(', '),
      notes: asset.notes || ''
    });
    setShowAssetModal(true);
  }

  function requestDeleteAsset(asset) {
    setConfirmState({
      title: t('confirm.deleteAssetTitle', { name: asset.name }),
      description: messages.confirm.deleteAssetDesc,
      confirmLabel: messages.common.delete,
      onConfirm: async () => {
        setConfirmState(null);
        await deleteAsset(asset.id);
      }
    });
  }

  function requestDeleteVaultItem(item) {
    setConfirmState({
      title: t('confirm.deleteVaultTitle', { name: item.title }),
      description: messages.confirm.deleteVaultDesc,
      confirmLabel: messages.common.delete,
      onConfirm: async () => {
        setConfirmState(null);
        await deleteVaultRecord(item.id);
      }
    });
  }

  function requestKillSsh(conn) {
    setConfirmState({
      title: t('confirm.killSshTitle', { pid: conn.pid }),
      description: t('confirm.killSshDesc', {
        target: conn.targetHost || conn.remoteEndpoint || conn.processName
      }),
      confirmLabel: messages.ssh.killSession,
      onConfirm: async () => {
        setConfirmState(null);
        await killSshPid(conn.pid);
      }
    });
  }

  function requestRevokeToken(client) {
    setConfirmState({
      title: t('confirm.revokeTokenTitle', { name: client.name }),
      description: messages.confirm.revokeTokenDesc,
      confirmLabel: messages.mcpView.revokeBtn,
      onConfirm: async () => {
        setConfirmState(null);
        await revokeClientToken(client.id);
      }
    });
  }

  const unimportedSshCount = useMemo(
    () => (snapshot.ssh?.configHosts || []).filter((h) => !h.alreadyImported).length,
    [snapshot.ssh?.configHosts]
  );

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#09090c] text-zinc-100">
      {/* Column 1: macOS Native Obsidian & Gold Sidebar */}
      <Sidebar
        appVersion={appVersion}
        view={view}
        onViewChange={setView}
        organizations={organizations}
        selectedOrg={selectedOrg}
        onSelectOrg={handleSelectOrg}
        onOpenEntityManager={setEntityManagerTab}
        vpsCount={stationCounts.vps}
        domainsCount={stationCounts.domains}
        systemsCount={stationCounts.systems}
        tunnelsCount={snapshot.ssh?.activeConnections?.length || 0}
        keysCount={snapshot.ssh?.keys?.length || 0}
        unimportedSshCount={unimportedSshCount}
        looseKeysCount={security.looseKeysCount}
        vaultStatus={snapshot.vault}
        monthlyBrl={orgScopedMonthlyBrl}
        mcpEnabled={Boolean(mcpAdmin?.policy?.enabled)}
        projects={projects}
        selectedProject={selectedProject}
        onSelectProject={setSelectedProject}
        onUnlockKeychain={unlockWithKeychain}
        onLockVault={lockVault}
        locale={locale}
        messages={messages}
      />

      {/* Right Workspace Frame: TopBar + Active Station */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar
          security={security}
          vaultStatus={snapshot.vault}
          locale={locale}
          updateInfo={updateInfo}
          checkingUpdate={checkingUpdate}
          onCheckUpdates={() => handleCheckUpdates({ silent: false })}
          onDownloadUpdate={() => {
            if (updateInfo) {
              openExternal(updateInfo.directAssetUrl || updateInfo.pageUrl);
            }
          }}
          onGoToView={setView}
          onFixAllLooseKeys={handleFixAllLooseKeys}
          onToggleLocale={() => setLocale(locale === 'pt-BR' ? 'en-US' : 'pt-BR')}
          onOpenSpotlight={() => setShowSpotlight(true)}
          onNewAsset={handleOpenNewAsset}
          onLockVault={lockVault}
          onRefresh={refresh}
          t={t}
          messages={messages}
        />

        {view === 'overview' && (
          <BentoOverview
            snapshot={snapshot}
            scopedAssets={orgScopedAssets}
            scopedMonthlyBrl={orgScopedMonthlyBrl}
            selectedOrg={selectedOrg}
            mcpAdmin={mcpAdmin}
            security={security}
            locale={locale}
            probingAll={probingAll}
            onProbeAll={probeAll}
            onOpenSsh={openSshTerminal}
            onImportSsh={importSshConfig}
            onInspectAsset={handleInspectAsset}
            onGoToView={setView}
            onFixAllLooseKeys={handleFixAllLooseKeys}
            onNewAsset={handleOpenNewAsset}
            t={t}
            messages={messages}
          />
        )}

        {(view === 'vps' || view === 'domains' || view === 'systems') && (
          <InfraMasterDetail
            stationMode={view}
            snapshot={snapshot}
            vaultItems={vaultItems}
            selectedOrg={selectedOrg}
            selectedProject={selectedProject}
            selectedAssetId={selectedAssetId}
            onSelectAssetId={setSelectedAssetId}
            locale={locale}
            probingAll={probingAll}
            probingId={probingId}
            onProbeAll={probeAll}
            onProbeOne={probeOne}
            onOpenSsh={openSshTerminal}
            onImportSsh={importSshConfig}
            onOpenExternal={openExternal}
            onNewAsset={handleOpenNewAsset}
            onEditAsset={handleOpenEditAsset}
            onDeleteAsset={requestDeleteAsset}
            onRevealVaultItem={revealVaultItem}
            onUnlockKeychain={unlockWithKeychain}
            onQuickAddCredentialForAsset={(asset) => {
              setPendingDraftAsset(asset);
              setView('vault');
            }}
            onOpenEntityManager={setEntityManagerTab}
            onGoToVault={() => setView('vault')}
            t={t}
            messages={messages}
          />
        )}

        {view === 'ssh_keys' && (
          <SshMacView
            ssh={snapshot.ssh}
            assets={snapshot.assets}
            onImportHosts={importSshConfig}
            onKillConnection={requestKillSsh}
            onFixKeyPerms={fixKeyPermissions}
            onInspectAsset={handleInspectAsset}
            t={t}
            messages={messages}
          />
        )}

        {view === 'vault' && (
          <VaultView
            vaultStatus={snapshot.vault}
            items={vaultItems}
            assets={snapshot.assets}
            organizations={organizations}
            providers={providers}
            selectedOrg={selectedOrg}
            selectedProject={selectedProject}
            selectedVaultId={selectedVaultId}
            onSelectVaultId={setSelectedVaultId}
            pendingDraftAsset={pendingDraftAsset}
            onConsumePendingDraft={() => setPendingDraftAsset(null)}
            onInspectAsset={handleInspectAsset}
            onQuickCreateOrg={handleQuickCreateOrg}
            onOpenEntityManager={setEntityManagerTab}
            onInitVault={initVault}
            onUnlockVault={unlockVault}
            onUnlockKeychain={unlockWithKeychain}
            onClearKeychain={clearKeychain}
            onLockVault={lockVault}
            onRevealItem={revealVaultItem}
            onSaveItem={saveVaultRecord}
            onDeleteItem={requestDeleteVaultItem}
            onOpenExternal={openExternal}
            t={t}
            messages={messages}
          />
        )}

        {view === 'costs' && (
          <CostsView
            assets={snapshot.assets}
            costs={snapshot.costs}
            settings={snapshot.settings}
            selectedOrg={selectedOrg}
            selectedProject={selectedProject}
            locale={locale}
            onSaveSettings={saveSettings}
            onEditAsset={handleOpenEditAsset}
            onOpenExternal={openExternal}
            t={t}
            messages={messages}
          />
        )}

        {view === 'mcp' && (
          <McpGovernanceView
            mcpAdmin={mcpAdmin}
            onSavePolicy={saveMcpPolicy}
            onIssueToken={issueClientToken}
            onRevokeToken={requestRevokeToken}
            messages={messages}
          />
        )}
      </div>

      <CommandPaletteModal
        open={showSpotlight}
        onClose={() => setShowSpotlight(false)}
        assets={snapshot.assets}
        vaultItems={vaultItems}
        sshKeys={snapshot.ssh?.keys || []}
        vaultUnlocked={Boolean(snapshot.vault?.unlocked)}
        onSelectAsset={handleInspectAsset}
        onOpenSsh={openSshTerminal}
        onSelectVaultItem={handleInspectVaultItem}
        onNewAsset={handleOpenNewAsset}
        onNewVaultItem={() => {
          setPendingDraftAsset({ id: '', group: '', name: '' });
          setView('vault');
        }}
        onProbeAll={probeAll}
        onImportSsh={() => importSshConfig(null)}
        onCheckUpdates={() => handleCheckUpdates({ silent: false })}
        onLockVault={lockVault}
        messages={messages}
      />

      <AssetFormModal
        open={showAssetModal}
        form={assetForm}
        organizations={organizations}
        providers={providers}
        projects={formProjects}
        sshKeys={snapshot.ssh?.keys || []}
        onChange={setAssetForm}
        onQuickCreateOrg={handleQuickCreateOrg}
        onOpenEntityManager={setEntityManagerTab}
        onClose={() => setShowAssetModal(false)}
        onSubmit={handleSaveAssetForm}
        t={t}
        messages={messages}
      />

      <OrgVendorManagerModal
        open={Boolean(entityManagerTab)}
        initialTab={entityManagerTab || 'orgs'}
        organizations={organizations}
        providers={providers}
        onManageOrg={manageOrganization}
        onManageProvider={manageProvider}
        onClose={() => setEntityManagerTab(null)}
        t={t}
        messages={messages}
      />

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        description={confirmState?.description || ''}
        confirmLabel={confirmState?.confirmLabel || messages.common.confirm}
        cancelLabel={messages.common.cancel}
        onConfirm={() => confirmState?.onConfirm?.()}
        onCancel={() => setConfirmState(null)}
      />

      <Toaster richColors theme="dark" position="bottom-right" />
    </div>
  );
}

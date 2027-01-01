import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { toast } from 'sonner';

const EMPTY_SNAPSHOT = {
  assets: [],
  settings: {
    usdToBrl: 5.8,
    eurToBrl: 6.25,
    preferredTerminal: 'Terminal',
    renewalAlertDays: 30,
    organizations: ['Colibri', 'Phomenta', 'Pessoal'],
    providers: []
  },
  costs: {
    monthlyTotalBrl: 0,
    annualTotalBrl: 0,
    paidAssetsCount: 0,
    totalAssetsCount: 0,
    byCurrencyMonthly: {},
    byGroup: [],
    byKind: [],
    byProvider: [],
    upcomingRenewals: []
  },
  vault: {
    initialized: false,
    unlocked: false,
    keychainAvailable: false,
    keychainSaved: false,
    itemsCount: 0,
    unlockedAt: null
  },
  pings: {},
  ssh: {
    keys: [],
    configHosts: [],
    activeConnections: [],
    knownHostsCount: 0
  }
};

export function useVaultData({ t, messages }) {
  const [snapshot, setSnapshot] = useState(EMPTY_SNAPSHOT);
  const [vaultItems, setVaultItems] = useState([]);
  const [mcpAdmin, setMcpAdmin] = useState(null);
  const [probingAll, setProbingAll] = useState(false);
  const [probingId, setProbingId] = useState(null);

  const refresh = useCallback(async () => {
    try {
      const [snap, mcpSnap] = await Promise.all([
        invoke('get_dashboard_snapshot'),
        invoke('get_mcp_admin_snapshot')
      ]);
      setSnapshot(snap);
      setMcpAdmin(mcpSnap);
      if (snap?.vault?.unlocked) {
        const items = await invoke('list_vault_items');
        setVaultItems(items || []);
      } else {
        setVaultItems([]);
      }
    } catch (err) {
      console.error('Failed to refresh snapshot:', err);
    }
  }, []);

  useEffect(() => {
    refresh();
    let unlistenFn = null;
    listen('vault-data-updated', () => {
      refresh();
    })
      .then((fn) => {
        unlistenFn = fn;
      })
      .catch(() => {});

    const interval = setInterval(refresh, 12000);
    return () => {
      clearInterval(interval);
      if (unlistenFn) unlistenFn();
    };
  }, [refresh]);

  const saveAsset = useCallback(
    async (asset) => {
      const saved = await invoke('save_infra_asset', { asset });
      toast.success(t('toasts.assetSaved', { name: saved.name }));
      await refresh();
      return saved;
    },
    [refresh, t]
  );

  const deleteAsset = useCallback(
    async (id) => {
      await invoke('delete_infra_asset', { id });
      toast.info(messages.toasts.assetDeleted);
      await refresh();
    },
    [refresh, messages]
  );

  const importSshConfig = useCallback(
    async (aliases = null) => {
      const imported = await invoke('import_ssh_hosts', { aliases });
      if (imported.length > 0) {
        toast.success(t('toasts.sshImported', { count: imported.length }));
      } else {
        toast.info(messages.toasts.sshNoneToImport);
      }
      await refresh();
      return imported;
    },
    [refresh, t, messages]
  );

  const probeOne = useCallback(
    async (id, checkAuth = false) => {
      setProbingId(id);
      try {
        return await invoke('probe_single_host', { id, checkAuth });
      } catch (err) {
        toast.error(String(err));
        return null;
      } finally {
        setProbingId(null);
      }
    },
    []
  );

  const probeAll = useCallback(
    async (checkAuth = false) => {
      setProbingAll(true);
      try {
        const res = await invoke('probe_all_hosts_cmd', { checkAuth });
        toast.success(t('toasts.probeDone', { count: res.length }));
        return res;
      } catch (err) {
        toast.error(String(err));
        return [];
      } finally {
        setProbingAll(false);
      }
    },
    [t]
  );

  const openSshTerminal = useCallback(
    async (id) => {
      try {
        await invoke('open_asset_ssh_terminal', { id });
        toast.success(messages.toasts.sshTerminalOpened);
      } catch (err) {
        toast.error(String(err));
      }
    },
    [messages]
  );

  const killSshPid = useCallback(
    async (pid) => {
      try {
        await invoke('kill_ssh_connection', { pid });
        toast.info(t('toasts.sshKilled', { pid }));
        await refresh();
      } catch (err) {
        toast.error(String(err));
      }
    },
    [refresh, t]
  );

  const openExternal = useCallback(async (url) => {
    if (!url) return;
    try {
      await invoke('open_external_link', { url });
    } catch (err) {
      toast.error(String(err));
    }
  }, []);

  const fixKeyPermissions = useCallback(
    async (privatePath) => {
      try {
        await invoke('fix_ssh_key_perms_cmd', { privatePath });
        toast.success(messages.toasts.keyPermFixed);
        await refresh();
      } catch (err) {
        toast.error(String(err));
      }
    },
    [refresh, messages]
  );

  const saveSettings = useCallback(
    async (settings) => {
      await invoke('save_app_settings', { settings });
      toast.success(messages.toasts.settingsSaved);
      await refresh();
    },
    [refresh, messages]
  );

  const manageOrganization = useCallback(
    async ({ action, name, newName = null, fallbackOrg = null }) => {
      const snap = await invoke('manage_organization_cmd', {
        action,
        name,
        newName,
        fallbackOrg
      });
      toast.success(messages.toasts.orgUpdated);
      await refresh();
      return snap;
    },
    [refresh, messages]
  );

  const manageProvider = useCallback(
    async ({ action, name, newName = null }) => {
      const snap = await invoke('manage_provider_cmd', {
        action,
        name,
        newName
      });
      toast.success(messages.toasts.providerUpdated);
      await refresh();
      return snap;
    },
    [refresh, messages]
  );

  // --- Vault ---
  const initVault = useCallback(
    async (passphrase, saveInKeychain) => {
      await invoke('initialize_vault', { passphrase, saveInKeychain });
      toast.success(messages.toasts.vaultCreated);
      await refresh();
    },
    [refresh, messages]
  );

  const unlockVault = useCallback(
    async (passphrase, saveInKeychain) => {
      await invoke('unlock_vault', { passphrase, saveInKeychain });
      toast.success(messages.toasts.vaultUnlocked);
      await refresh();
    },
    [refresh, messages]
  );

  const unlockWithKeychain = useCallback(async () => {
    await invoke('unlock_vault_keychain');
    toast.success(messages.toasts.vaultUnlocked);
    await refresh();
  }, [refresh, messages]);

  const clearKeychain = useCallback(async () => {
    await invoke('remove_vault_keychain');
    toast.info(messages.toasts.keychainCleared);
    await refresh();
  }, [refresh, messages]);

  const lockVault = useCallback(async () => {
    await invoke('lock_vault');
    setVaultItems([]);
    toast.info(messages.toasts.vaultLocked);
    await refresh();
  }, [refresh, messages]);

  const revealVaultItem = useCallback(async (id) => {
    return invoke('reveal_vault_item', { id });
  }, []);

  const saveVaultRecord = useCallback(
    async (record) => {
      const saved = await invoke('save_vault_item', { record });
      toast.success(t('toasts.vaultItemSaved', { name: saved.title }));
      await refresh();
      return saved;
    },
    [refresh, t]
  );

  const deleteVaultRecord = useCallback(
    async (id) => {
      await invoke('delete_vault_item_cmd', { id });
      toast.info(messages.toasts.vaultItemDeleted);
      await refresh();
    },
    [refresh, messages]
  );

  // --- MCP Governance ---
  const saveMcpPolicy = useCallback(
    async (policy) => {
      await invoke('update_mcp_policy', { policy });
      toast.success(messages.toasts.policySaved);
      await refresh();
    },
    [refresh, messages]
  );

  const issueClientToken = useCallback(
    async ({ name, clientOrigin, role }) => {
      const issued = await invoke('issue_mcp_client_token', {
        name,
        clientOrigin,
        role
      });
      toast.success(t('toasts.tokenIssued', { name: issued.client.name }));
      await refresh();
      return issued;
    },
    [refresh, t]
  );

  const revokeClientToken = useCallback(
    async (clientId) => {
      await invoke('revoke_mcp_client_token', { clientId });
      toast.info(messages.toasts.tokenRevoked);
      await refresh();
    },
    [refresh, messages]
  );

  return {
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
  };
}

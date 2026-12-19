import path from 'node:path';

import { ipcMain } from 'electron';

import {
  LocalResourceKind,
  LocalResourceOrigin,
  LocalResourceSecurityStatus,
} from '../../../shared/resources/localInstances';
import {
  type SetSkillEnabledRequest,
  SkillIpcChannel,
  type SkillSubmissionRequest,
  type SkillSubmissionResult,
} from '../../../shared/skills/constants';
import { t } from '../../i18n';
import { createAuthRequiredIpcError } from '../../libs/authAccessPolicy';
import { catalogGet, isAllowedCatalogUrl } from '../../libs/catalogRequest';
import {
  applyCatalogPolicies,
  evaluateCatalogInstallPolicy,
  recordInstalledSkills,
  recordSkillDeleted,
  recordSkillEnabled,
  type RemoteCatalogPolicyItem,
} from '../../resources/localResourceLifecycle';
import type { LocalResourceStore } from '../../resources/localResourceStore';
import {
  reconcileApprovedSkillSubmissions,
  securityStatusFromRisk,
} from '../../resources/skillLocalInstanceSync';
import { MarketplaceTrustRegistry } from '../../skills/marketplaceTrust';
import type { SkillManager } from '../../skills/skillManager';
import {
  listSkillSubmissions,
  submitSkillToStore,
} from '../../skills/skillSubmission';

export interface SkillHandlerDeps {
  getSkillManager: () => SkillManager;
  getSkillStoreUrl: () => string;
  fetchMarketplaceText?: (url: string) => Promise<string>;
  onSkillsPolicyChanged?: () => Promise<void> | void;
  isAuthGateBlocked?: () => boolean;
  isSkillInstallAllowed?: () => boolean;
  isCustomSkillManagementAllowed?: () => boolean;
  getRequiredSkillIds?: () => readonly string[];
  onSkillsInstalled?: (skillIds: string[]) => void;
  getLocalResourceStore?: () => LocalResourceStore;
  getClientVersion?: () => string;
  fetchWithAuth?: (url: string, options?: RequestInit) => Promise<Response>;
  getServerBaseUrl?: () => string;
  isEnterpriseAccount?: () => boolean;
}

const fetchMarketplaceOverHttps = async (url: string): Promise<string> => {
  return new Promise<string>((resolve, reject) => {
    const req = catalogGet(url, { timeout: 10000 }, (res) => {
      if (res.statusCode !== 200) {
        reject(new Error(`HTTP ${res.statusCode}`));
        res.resume();
        return;
      }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => { body += chunk; });
      res.on('end', () => resolve(body));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Request timeout')); });
  });
};

export function registerSkillHandlers(deps: SkillHandlerDeps): void {
  const {
    getSkillManager,
    getSkillStoreUrl,
    fetchMarketplaceText = fetchMarketplaceOverHttps,
    onSkillsPolicyChanged,
    isAuthGateBlocked,
    isSkillInstallAllowed,
    isCustomSkillManagementAllowed,
    getRequiredSkillIds,
    onSkillsInstalled,
    getLocalResourceStore,
    getClientVersion,
    fetchWithAuth,
    getServerBaseUrl,
    isEnterpriseAccount,
  } = deps;
  const marketplaceTrust = new MarketplaceTrustRegistry();
  const pendingSourceKinds = new Map<string, 'enterprise' | 'personal'>();
  const pendingPolicies = new Map<string, RemoteCatalogPolicyItem>();
  let skillPoliciesById = new Map<string, RemoteCatalogPolicyItem>();
  let skillPoliciesByUrl = new Map<string, RemoteCatalogPolicyItem>();
  let lastCatalogUrl = '';
  const isInstallPolicyAllowed = (
    sourceKind: 'enterprise' | 'personal',
  ): boolean => {
    if (sourceKind === 'personal') {
      return isSkillInstallAllowed?.() !== false
        && (isCustomSkillManagementAllowed ?? isSkillInstallAllowed)?.() !== false;
    }
    return isSkillInstallAllowed?.() !== false;
  };
  const policyError = (sourceKind: 'enterprise' | 'personal'): string => (
    sourceKind === 'personal'
      ? t('enterpriseCustomSkillManagementDisabled')
      : t('enterpriseSkillInstallDisabled')
  );
  const isRequiredSkill = (skillId: string): boolean => (
    getRequiredSkillIds?.().includes(skillId) === true
  );
  const installedSecurityStatus = (
    auditReport: { riskLevel?: 'safe' | 'low' | 'medium' | 'high' | 'critical' } | undefined,
    trusted: boolean,
  ): LocalResourceSecurityStatus => {
    if (auditReport?.riskLevel) return securityStatusFromRisk(auditReport.riskLevel);
    return trusted
      ? LocalResourceSecurityStatus.Safe
      : LocalResourceSecurityStatus.Unverified;
  };
  const policyDecisionError = (
    decision: 'blocked' | 'min_client_version',
  ): string => t(
    decision === 'blocked'
      ? 'enterpriseResourceVersionBlocked'
      : 'enterpriseClientVersionTooOld',
  );
  const applyPolicyCatalog = (data: string): void => {
    const localStore = getLocalResourceStore?.();
    const parsed = JSON.parse(data) as {
      data?: { value?: { marketplace?: unknown } };
    };
    const marketplace = parsed?.data?.value?.marketplace;
    if (!Array.isArray(marketplace)) return;
    const items = marketplace as RemoteCatalogPolicyItem[];
    skillPoliciesById = new Map(items.filter(item => item.id).map(item => [item.id, item]));
    skillPoliciesByUrl = new Map(
      items
        .filter(item => item.id && typeof item.url === 'string')
        .map(item => [item.url as string, item]),
    );
    if (localStore) applyCatalogPolicies(localStore, LocalResourceKind.Skill, items);
  };

  const loadMarketplaceCatalog = async (): Promise<string> => {
    const url = getSkillStoreUrl();
    if (!url) {
      throw new Error('Skill marketplace URL is not configured');
    }
    const data = await fetchMarketplaceText(url);
    lastCatalogUrl = url;
    marketplaceTrust.updateFromRawResponse(data);
    try {
      applyPolicyCatalog(data);
    } catch (error) {
      console.warn('[skills] Failed to apply catalog version policies:', error);
    }
    return data;
  };

  const ensureMarketplaceTrustLoaded = async (): Promise<void> => {
    const url = getSkillStoreUrl();
    if (!url) return;
    if (marketplaceTrust.isLoaded() && lastCatalogUrl === url) return;
    try {
      await loadMarketplaceCatalog();
    } catch (error) {
      console.warn('[SkillMarketplace] Failed to refresh trust catalog before install:', error);
    }
  };

  ipcMain.handle('skills:list', () => {
    try {
      const skills = getSkillManager().listSkills();
      return { success: true, skills };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Failed to load skills' };
    }
  });

  ipcMain.handle(SkillIpcChannel.SetEnabled, async (_event, options: SetSkillEnabledRequest) => {
    if (isAuthGateBlocked?.()) return createAuthRequiredIpcError();
    if (!options.enabled && isRequiredSkill(options.id)) {
      return { success: false, error: t('enterpriseRequiredSkillProtected') };
    }
    if (options.enabled && isCustomSkillManagementAllowed?.() === false) {
      const instance = getLocalResourceStore?.().get(LocalResourceKind.Skill, options.id);
      if (instance?.origin === LocalResourceOrigin.Personal) {
        return { success: false, error: t('enterpriseCustomSkillManagementDisabled') };
      }
    }
    try {
      const skills = getSkillManager().setSkillEnabled(options.id, options.enabled, options.disconnectConnector);
      try {
        const localStore = getLocalResourceStore?.();
        if (localStore) recordSkillEnabled(localStore, options.id, options.enabled);
      } catch (error) {
        console.warn('[skills] Failed to record local instance enabled state:', error);
      }
      try {
        await onSkillsPolicyChanged?.();
      } catch (syncError) {
        console.warn('[skills] Failed to sync enabled state to DSH host:', syncError);
      }
      return { success: true, skills };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Failed to update skill' };
    }
  });

  ipcMain.handle('skills:delete', async (_event, id: string) => {
    if (isAuthGateBlocked?.()) return createAuthRequiredIpcError();
    if (isRequiredSkill(id)) {
      return { success: false, error: t('enterpriseRequiredSkillProtected') };
    }
    try {
      const skills = await getSkillManager().deleteSkill(id);
      try {
        const localStore = getLocalResourceStore?.();
        if (localStore) recordSkillDeleted(localStore, id);
      } catch (error) {
        console.warn('[skills] Failed to remove local instance record:', error);
      }
      await Promise.resolve(onSkillsPolicyChanged?.()).catch((): void => undefined);
      return { success: true, skills };
    } catch (error) {
      console.error('[skills] Failed to delete skill:', id, error);
      return { success: false, error: error instanceof Error ? error.message : 'Failed to delete skill' };
    }
  });

  ipcMain.handle(
    'skills:download',
    async (
      _event,
      source: string,
      requestedSourceKind?: 'enterprise' | 'personal',
    ) => {
      if (isAuthGateBlocked?.()) return createAuthRequiredIpcError();
      const sourceKind = requestedSourceKind === 'personal' ? 'personal' : 'enterprise';
      if (!isInstallPolicyAllowed(sourceKind)) {
        return { success: false, error: policyError(sourceKind) };
      }
      if (typeof source === 'string' && isAllowedCatalogUrl(source.trim())) {
        await ensureMarketplaceTrustLoaded();
      }
      const catalogPolicy = typeof source === 'string'
        ? skillPoliciesByUrl.get(source.trim())
        : undefined;
      const policyDecision = evaluateCatalogInstallPolicy(
        catalogPolicy,
        catalogPolicy?.version,
        getClientVersion?.(),
      );
      if (policyDecision.allowed === false) {
        return { success: false, error: policyDecisionError(policyDecision.reason) };
      }
      const trust = typeof source === 'string'
        ? marketplaceTrust.resolveTrustedDownload(source)
        : { trusted: false };
      const result = await getSkillManager().downloadSkill(
        source,
        undefined,
        trust.trusted
          ? { skipSecurityScan: true, expectedSha256: trust.expectedSha256 }
          : undefined,
      );
      if (result.success && result.pendingInstallId) {
        pendingSourceKinds.set(result.pendingInstallId, sourceKind);
        if (catalogPolicy) pendingPolicies.set(result.pendingInstallId, catalogPolicy);
      }
      if (result.success && !result.pendingInstallId && result.installedIds?.length) {
        try {
          const localStore = getLocalResourceStore?.();
          if (localStore) {
            recordInstalledSkills(
              localStore,
              getSkillManager().listSkills(),
              result.installedIds,
              {
                enterprise: sourceKind === 'enterprise',
                securityStatus: installedSecurityStatus(result.auditReport, trust.trusted),
              },
            );
          }
        } catch (error) {
          console.warn('[skills] Failed to record installed local instances:', error);
        }
        try {
          onSkillsInstalled?.(result.installedIds);
        } catch {
          // Enterprise resource analytics are best-effort.
        }
      }
      return result;
    },
  );

  ipcMain.handle(
    'skills:upgrade',
    async (
      _event,
      skillId: string,
      downloadUrl: string,
      confirmOverwriteLocalModifications = false,
    ) => {
    if (isAuthGateBlocked?.()) return createAuthRequiredIpcError();
    if (isSkillInstallAllowed?.() === false) {
      return { success: false, error: t('enterpriseSkillInstallDisabled') };
    }
    const localInstance = getLocalResourceStore?.().get(LocalResourceKind.Skill, skillId);
    if (
      localInstance?.localModified
      && confirmOverwriteLocalModifications !== true
    ) {
      return {
        success: false,
        error: t('skillUpgradeLocalModifiedNeedsConfirm'),
        requiresLocalModificationConfirmation: true,
      };
    }
    if (typeof downloadUrl === 'string' && isAllowedCatalogUrl(downloadUrl.trim())) {
      await ensureMarketplaceTrustLoaded();
    }
    const catalogPolicy = skillPoliciesById.get(skillId);
    const policyDecision = evaluateCatalogInstallPolicy(
      catalogPolicy,
      catalogPolicy?.version,
      getClientVersion?.(),
    );
    if (policyDecision.allowed === false) {
      return { success: false, error: policyDecisionError(policyDecision.reason) };
    }
    const trust = typeof downloadUrl === 'string'
      ? marketplaceTrust.resolveTrustedDownload(downloadUrl, skillId)
      : { trusted: false };
    const result = await getSkillManager().upgradeSkill(
      skillId,
      downloadUrl,
      trust.trusted
        ? { skipSecurityScan: true, expectedSha256: trust.expectedSha256 }
        : undefined,
    );
    if (result.success && !result.pendingInstallId) {
      try {
        const localStore = getLocalResourceStore?.();
        if (localStore) {
          recordInstalledSkills(
            localStore,
            getSkillManager().listSkills(),
            [skillId],
            {
              enterprise: true,
              securityStatus: installedSecurityStatus(result.auditReport, trust.trusted),
            },
          );
        }
      } catch (error) {
        console.warn('[skills] Failed to record upgraded local instance:', error);
      }
      try {
        onSkillsInstalled?.([skillId]);
      } catch {
        // Enterprise resource analytics are best-effort.
      }
    }
    return result;
  },
  );

  ipcMain.handle('skills:confirmInstall', async (_event, pendingId: string, action: string) => {
    if (isAuthGateBlocked?.()) return createAuthRequiredIpcError();
    const validActions = ['install', 'installDisabled', 'cancel'];
    if (!validActions.includes(action)) {
      return { success: false, error: 'Invalid action' };
    }
    const sourceKind = pendingSourceKinds.get(pendingId) ?? 'enterprise';
    if (action !== 'cancel' && !isInstallPolicyAllowed(sourceKind)) {
      return { success: false, error: policyError(sourceKind) };
    }
    const pendingPolicy = pendingPolicies.get(pendingId);
    const policyDecision = evaluateCatalogInstallPolicy(
      pendingPolicy,
      pendingPolicy?.version,
      getClientVersion?.(),
    );
    if (action !== 'cancel' && policyDecision.allowed === false) {
      return { success: false, error: policyDecisionError(policyDecision.reason) };
    }
    const result = getSkillManager().confirmPendingInstall(
      pendingId,
      action as 'install' | 'installDisabled' | 'cancel',
    );
    pendingSourceKinds.delete(pendingId);
    pendingPolicies.delete(pendingId);
    if (action !== 'cancel' && result.success && result.installedIds?.length) {
      try {
        const localStore = getLocalResourceStore?.();
        if (localStore) {
          recordInstalledSkills(
            localStore,
            getSkillManager().listSkills(),
            result.installedIds,
            {
              enterprise: sourceKind === 'enterprise',
              securityStatus: installedSecurityStatus(result.auditReport, false),
            },
          );
        }
      } catch (error) {
        console.warn('[skills] Failed to record confirmed local instances:', error);
      }
      try {
        onSkillsInstalled?.(result.installedIds);
      } catch {
        // Enterprise resource analytics are best-effort.
      }
    }
    return result;
  });

  ipcMain.handle('skills:getRoot', () => {
    try {
      const root = getSkillManager().getSkillsRoot();
      return { success: true, path: root };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Failed to resolve skills root' };
    }
  });

  ipcMain.handle('skills:autoRoutingPrompt', () => {
    try {
      const prompt = getSkillManager().buildAutoRoutingPrompt();
      return { success: true, prompt };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Failed to build auto-routing prompt' };
    }
  });

  ipcMain.handle('skills:getConfig', (_event, skillId: string) => {
    return getSkillManager().getSkillConfig(skillId);
  });

  ipcMain.handle('skills:setConfig', async (_event, skillId: string, config: Record<string, string>) => {
    const result = getSkillManager().setSkillConfig(skillId, config);
    if (result.success) {
      await Promise.resolve(onSkillsPolicyChanged?.()).catch((syncError: unknown) => {
        console.warn('[skills] Failed to sync skill policy after config change:', syncError);
      });
    }
    return result;
  });

  ipcMain.handle('skills:getEmailAccountsConfig', (_event, skillId: string) => {
    return getSkillManager().getEmailAccountsConfig(skillId);
  });

  ipcMain.handle('skills:setEmailAccountsConfig', async (_event, skillId: string, config: Parameters<SkillManager['setEmailAccountsConfig']>[1]) => {
    const result = getSkillManager().setEmailAccountsConfig(skillId, config);
    if (result.success) {
      await Promise.resolve(onSkillsPolicyChanged?.()).catch((syncError: unknown) => {
        console.warn('[skills] Failed to sync skill policy after email accounts update:', syncError);
      });
    }
    return result;
  });

  ipcMain.handle('skills:testEmailAccountConnectivity', async (
    _event,
    skillId: string,
    account: Parameters<SkillManager['testEmailAccountConnectivity']>[1],
  ) => {
    return getSkillManager().testEmailAccountConnectivity(skillId, account);
  });

  ipcMain.handle('skills:testEmailConnectivity', async (
    _event,
    skillId: string,
    config: Record<string, string>,
  ) => {
    return getSkillManager().testEmailConnectivity(skillId, config);
  });

  ipcMain.handle('skills:fetchMarketplace', async () => {
    const url = getSkillStoreUrl();
    console.log(`[SkillMarketplace] fetching from: ${url}`);
    try {
      const data = await loadMarketplaceCatalog();
      return { success: true, data };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Failed to fetch skill marketplace' };
    }
  });

  ipcMain.handle(
    SkillIpcChannel.SubmitToStore,
    async (_event, request: SkillSubmissionRequest): Promise<SkillSubmissionResult> => {
      if (isAuthGateBlocked?.()) return createAuthRequiredIpcError();
      if (isCustomSkillManagementAllowed?.() === false) {
        return { success: false, error: t('enterpriseCustomSkillManagementDisabled') };
      }
      if (isEnterpriseAccount?.() === false) {
        return { success: false, error: t('skillSubmitEnterpriseOnly') };
      }
      if (!fetchWithAuth || !getServerBaseUrl) {
        return { success: false, error: t('skillSubmitUnavailable') };
      }
      const skillId = typeof request?.skillId === 'string' ? request.skillId.trim() : '';
      const requestedName = typeof request?.requestedName === 'string'
        ? request.requestedName.trim()
        : '';
      if (!skillId || !requestedName) {
        return { success: false, error: t('skillSubmitMissingFields') };
      }
      const skill = getSkillManager().listSkills().find(item => item.id === skillId);
      if (!skill || skill.isBuiltIn) {
        return { success: false, error: t('skillSubmitNotFound') };
      }
      const localStore = getLocalResourceStore?.();
      const instance = localStore?.get(LocalResourceKind.Skill, skillId) ?? null;
      const sourceSkillId = instance?.forkedFromStoreId || instance?.templateId || '';
      const mode = request.mode === 'update' ? 'update' : 'new';
      if (mode === 'update' && !sourceSkillId) {
        return { success: false, error: t('skillSubmitMissingSource') };
      }
      try {
        const submission = await submitSkillToStore(
          { fetchWithAuth, getServerBaseUrl },
          {
            skillDir: path.dirname(skill.skillPath),
            localVersion: instance?.installedVersion || skill.version,
            localRevision: instance?.localRevision ?? 1,
            baseVersion: instance?.baseStoreVersion || instance?.templateVersion || null,
            request: {
              ...request,
              skillId: mode === 'update' ? sourceSkillId : skillId,
              mode,
              requestedName,
            },
          },
        );
        return { success: true, submission };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : t('skillSubmitFailed'),
        };
      }
    },
  );

  ipcMain.handle(
    SkillIpcChannel.ListSubmissions,
    async (): Promise<SkillSubmissionResult> => {
      if (isAuthGateBlocked?.()) return createAuthRequiredIpcError();
      if (!fetchWithAuth || !getServerBaseUrl) {
        return { success: false, error: t('skillSubmitUnavailable') };
      }
      try {
        const submissions = await listSkillSubmissions({ fetchWithAuth, getServerBaseUrl });
        const localStore = getLocalResourceStore?.();
        if (localStore) reconcileApprovedSkillSubmissions(localStore, submissions);
        return { success: true, submissions };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : t('skillSubmitFailed'),
        };
      }
    },
  );

  // Compatibility no-ops for removed OpenClaw skill sync channels.
  ipcMain.handle('skills:detectFromOpenClaw', () => ({ skills: [] }));
  ipcMain.handle('skills:syncFromOpenClaw', () => ({ synced: [] }));
}

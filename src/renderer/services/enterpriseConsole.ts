import {
  type EnterpriseConsoleManifest,
  resolveEnterpriseAdminConsoleBaseUrl,
  resolveEnterpriseAdminConsoleRoute,
  resolveEnterpriseHelpCenterUrl,
  resolveEnterpriseMobileAppUrl,
  resolveEnterpriseServerLoginUrl,
} from '../../shared/enterpriseAccount/consoleUrl';
import {
  configureRendererEndpoints,
  getMobileAppEntry,
  type MobileAppEntry,
  resolveMobileAppEntry,
} from './endpoints';

const readEnterpriseManifest = async (): Promise<EnterpriseConsoleManifest | null> => {
  try {
    if (typeof window.electron?.store?.get !== 'function') return null;
    const manifest = await window.electron.store.get('enterprise_config') as EnterpriseConsoleManifest | null;
    configureRendererEndpoints(manifest);
    return manifest;
  } catch (error) {
    console.warn('[EnterpriseConsole] failed to read enterprise config', error);
    return null;
  }
};

export const getEnterpriseConsoleBaseUrl = async (): Promise<string | null> => (
  resolveEnterpriseAdminConsoleBaseUrl(await readEnterpriseManifest())
);

export const getEnterpriseConsoleRouteUrl = async (
  route: 'overview' | 'usage' | 'members' | 'settings' | 'audit' | 'devices',
): Promise<string | null> => (
  resolveEnterpriseAdminConsoleRoute(await readEnterpriseManifest(), route)
);

export const getEnterpriseServerLoginUrl = async (): Promise<string | null> => (
  resolveEnterpriseServerLoginUrl(await readEnterpriseManifest())
);

export const getEnterpriseHelpCenterUrl = async (): Promise<string | null> => (
  resolveEnterpriseHelpCenterUrl(await readEnterpriseManifest())
);

export const getEnterpriseMobileAppEntry = async (): Promise<Readonly<MobileAppEntry> | null> => {
  const manifest = await readEnterpriseManifest();
  configureRendererEndpoints(manifest);
  return getMobileAppEntry() ?? resolveMobileAppEntry(resolveEnterpriseMobileAppUrl(manifest));
};

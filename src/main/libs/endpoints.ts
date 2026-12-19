import { app } from 'electron';

import {
  configureExpertAssetOrigins,
  resetExpertAssetOrigins,
} from '../../shared/agent/expertAssets';
import { HtmlSharePublicRoute } from '../../shared/htmlShare/constants';
import {
  configureTrustedMarketplaceDomains,
  resetTrustedMarketplaceDomains,
} from '../skills/marketplaceTrust';
import type { SqliteStore } from '../sqliteStore';
import {
  EMPTY_ENTERPRISE_ENDPOINT_OVERRIDES,
  type EnterpriseEndpointOverrides,
  readEnterpriseEndpointOverrides,
  resolveEnterpriseUrl,
  resolveServerBaseUrlWithEnterpriseOverride,
} from './enterpriseEndpoints';

let cachedTestMode: boolean | null = null;
let cachedEnterpriseEndpoints: EnterpriseEndpointOverrides = EMPTY_ENTERPRISE_ENDPOINT_OVERRIDES;
let loggedRoutedServerBaseUrl: string | null = null;

/**
 * Read testMode from store and cache it.
 * Call once at startup and again whenever app_config changes.
 */
export function refreshEndpointsTestMode(store: SqliteStore): void {
  const appConfig = store.get<any>('app_config');
  cachedTestMode = appConfig?.app?.testMode === true;
}

/**
 * Read the enterprise endpoint overrides from the stored enterprise config.
 * Call once at startup, again after every enterprise config sync, and after the
 * enterprise config package is removed.
 */
export function refreshEnterpriseEndpoints(store: SqliteStore): void {
  cachedEnterpriseEndpoints = readEnterpriseEndpointOverrides(
    store.get<unknown>('enterprise_config'),
  );
  // Skill zips on the enterprise CDN skip the client-side scan only when the
  // operator declared the domain in the manifest.
  if (cachedEnterpriseEndpoints.trustedSkillDomains.length > 0) {
    configureTrustedMarketplaceDomains(cachedEnterpriseEndpoints.trustedSkillDomains);
  } else {
    resetTrustedMarketplaceDomains();
  }
  if (cachedEnterpriseEndpoints.expertStoreUrl) {
    configureExpertAssetOrigins([cachedEnterpriseEndpoints.expertStoreUrl]);
  } else {
    resetExpertAssetOrigins();
  }
}

/** Enterprise endpoint overrides currently in effect (for diagnostics). */
export const getEnterpriseEndpointOverrides = (): EnterpriseEndpointOverrides => (
  cachedEnterpriseEndpoints
);

/**
 * Whether the app is in test mode.
 * Uses cached value after init; falls back to !app.isPackaged before init.
 */
export const isTestModeEnabled = (): boolean => {
  return cachedTestMode ?? !app.isPackaged;
};

/**
 * Server API base URL — switches based on testMode.
 * Used for auth exchange/refresh, models, proxy, etc.
 */
export const getServerApiBaseUrl = (): string => {
  const serverBaseUrl = resolveServerBaseUrlWithEnterpriseOverride({
    enterpriseBaseUrl: cachedEnterpriseEndpoints.serverBaseUrl,
    developmentOverride: process.env.LOBSTER_SERVER_BASE_URL,
    isDev: process.env.NODE_ENV === 'development',
    isPackaged: app.isPackaged,
  });
  if (!serverBaseUrl) {
    throw new Error(
      'Enterprise server is not configured. Add enterprise-config/manifest.json or set LOBSTER_SERVER_BASE_URL.',
    );
  }
  if (loggedRoutedServerBaseUrl !== serverBaseUrl) {
    console.warn(
      `[Endpoints] routing all server traffic to ${serverBaseUrl}`,
    );
    loggedRoutedServerBaseUrl = serverBaseUrl;
  }
  return serverBaseUrl;
};

/**
 * Self-hosted Cogwork server base used for product pages and catalogs when an
 * enterprise manifest does not override a more specific endpoint.
 */
const getCogworkServerBaseUrl = (): string => (
  getServerApiBaseUrl().replace(/\/+$/u, '')
);

export const getHtmlSharePublicBaseUrl = (): string => {
  return `${getServerApiBaseUrl()}${HtmlSharePublicRoute.Root}`;
};

export const getUpdateCheckUrl = (): string => {
  const enterpriseFeed = cachedEnterpriseEndpoints.updateFeedUrl;
  if (enterpriseFeed) return enterpriseFeed;
  return `${getCogworkServerBaseUrl()}/updates/latest`;
};

export const getManualUpdateCheckUrl = (): string => {
  const enterpriseFeed = cachedEnterpriseEndpoints.updateManualFeedUrl
    ?? cachedEnterpriseEndpoints.updateFeedUrl;
  if (enterpriseFeed) return enterpriseFeed;
  return `${getCogworkServerBaseUrl()}/updates/manual`;
};

/** Self-hosted admin console root for enterprise builds, if configured. */
export const getEnterpriseAdminConsoleUrl = (): string | null => (
  cachedEnterpriseEndpoints.adminConsoleUrl
);

export const getFallbackDownloadUrl = (): string => (
  `${getCogworkServerBaseUrl()}/download`
);

export const getSkillStoreUrl = (): string => resolveEnterpriseUrl(
  cachedEnterpriseEndpoints.skillStoreUrl,
  `${getCogworkServerBaseUrl()}/catalog/skills`,
);

export const getMcpMarketplaceUrl = (): string => resolveEnterpriseUrl(
  cachedEnterpriseEndpoints.mcpMarketplaceUrl,
  `${getCogworkServerBaseUrl()}/catalog/mcp`,
);

export const getPortalTasksUrl = (): string => `${getCogworkServerBaseUrl()}/admin/app`;

export const getKitStoreUrl = (): string => resolveEnterpriseUrl(
  cachedEnterpriseEndpoints.kitStoreUrl,
  `${getCogworkServerBaseUrl()}/catalog/kits`,
);

export const getExpertStoreUrl = (): string => resolveEnterpriseUrl(
  cachedEnterpriseEndpoints.expertStoreUrl,
  `${getCogworkServerBaseUrl()}/catalog/experts/manifest.json`,
);

export const getImageCreationExamplesUrl = (): string => (
  `${getCogworkServerBaseUrl()}/catalog/examples/image`
);

export const getPptCreationExamplesUrl = (): string => (
  `${getCogworkServerBaseUrl()}/catalog/examples/ppt`
);

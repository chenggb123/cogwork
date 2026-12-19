import { resolveEnterpriseAdminConsoleBaseUrl } from '../../shared/enterpriseAccount/consoleUrl';
import { resolveDevelopmentServerBaseUrl } from './developmentServerBaseUrl';

/**
 * Endpoint overrides an enterprise config package can supply.
 *
 * An enterprise deployment replaces LobsterAI's hosted backend and catalogs
 * with its own: the server base URL serves auth, quota, models and the model
 * proxy, while each catalog URL serves one store payload (skills, kits,
 * experts, MCP marketplace) in the envelope the desktop client already parses.
 */
export interface EnterpriseEndpointOverrides {
  readonly serverBaseUrl: string | null;
  readonly skillStoreUrl: string | null;
  readonly kitStoreUrl: string | null;
  readonly expertStoreUrl: string | null;
  readonly mcpMarketplaceUrl: string | null;
  /** Self-hosted admin console root, normally `<server>/admin/app`. */
  readonly adminConsoleUrl: string | null;
  /** Extra CDN domains whose skill zips may skip the client-side static scan. */
  readonly trustedSkillDomains: readonly string[];
  /** Enterprise update feed. */
  readonly updateFeedUrl: string | null;
  readonly updateManualFeedUrl: string | null;
}

export const EMPTY_ENTERPRISE_ENDPOINT_OVERRIDES: EnterpriseEndpointOverrides = Object.freeze({
  serverBaseUrl: null,
  skillStoreUrl: null,
  kitStoreUrl: null,
  expertStoreUrl: null,
  mcpMarketplaceUrl: null,
  adminConsoleUrl: null,
  trustedSkillDomains: [],
  updateFeedUrl: null,
  updateManualFeedUrl: null,
});

/** Keys of the `catalogs` block in the enterprise manifest. */
export const ENTERPRISE_CATALOG_KEYS = ['skills', 'kits', 'experts', 'mcp'] as const;

export type EnterpriseCatalogKey = (typeof ENTERPRISE_CATALOG_KEYS)[number];

export interface SanitizedEnterpriseEndpoints {
  readonly server?: { baseUrl: string };
  readonly catalogs?: Partial<Record<EnterpriseCatalogKey, string>>;
  readonly trustedSkillDomains?: string[];
  readonly update?: { feedUrl?: string; manualFeedUrl?: string };
  readonly adminConsoleUrl?: string;
  readonly warnings: string[];
}

const DOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/u;

/** Bare lowercase hostname; rejects scheme, port, path, wildcard and IDN forms. */
export function normalizeEnterpriseTrustedDomain(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed || trimmed.length > 253) return null;
  return DOMAIN_RE.test(trimmed) ? trimmed : null;
}

export interface ResolveServerBaseUrlInput {
  readonly enterpriseBaseUrl?: string | null;
  readonly developmentOverride?: string;
  readonly isDev: boolean;
  readonly isPackaged: boolean;
}

interface ParseOptions {
  readonly allowSearch: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseHttpUrl(value: unknown, options: ParseOptions): URL | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  if (url.hash) return null;
  if (!options.allowSearch && url.search) return null;
  if (!url.hostname) return null;
  return url;
}

/**
 * Normalize an enterprise server base URL: absolute http(s), no credentials,
 * no query, no hash. A path prefix is kept so reverse-proxy deployments such as
 * `https://corp.example.com/lobsterai` keep working.
 */
export function normalizeEnterpriseServerBaseUrl(value: unknown): string | null {
  const url = parseHttpUrl(value, { allowSearch: false });
  if (!url) return null;
  const pathname = url.pathname.replace(/\/+$/u, '');
  return `${url.origin}${pathname}`;
}

/**
 * Normalize an enterprise catalog URL. Query strings stay because catalogs are
 * frequently served by a gateway that needs them.
 */
export function normalizeEnterpriseCatalogUrl(value: unknown): string | null {
  const url = parseHttpUrl(value, { allowSearch: true });
  if (!url) return null;
  const pathname = url.pathname === '/' ? '' : url.pathname;
  return `${url.origin}${pathname}${url.search}`;
}

/**
 * Validate the `server` and `catalogs` blocks of an enterprise manifest.
 * Invalid entries are dropped and reported so the operator sees a warning
 * instead of silently falling back to the hosted backend.
 */
export function sanitizeEnterpriseEndpointConfig(manifest: unknown): SanitizedEnterpriseEndpoints {
  const warnings: string[] = [];
  if (!isRecord(manifest)) return { warnings };

  const rawServer = manifest.server;
  let server: { baseUrl: string } | undefined;
  if (rawServer !== undefined) {
    if (!isRecord(rawServer)) {
      warnings.push('server must be an object');
    } else if (rawServer.baseUrl !== undefined) {
      const baseUrl = normalizeEnterpriseServerBaseUrl(rawServer.baseUrl);
      if (baseUrl) {
        server = { baseUrl };
      } else {
        warnings.push(
          'server.baseUrl must be an absolute http(s) URL without credentials, query or hash',
        );
      }
    }
  }

  const rawCatalogs = manifest.catalogs;
  let catalogs: Partial<Record<EnterpriseCatalogKey, string>> | undefined;
  if (rawCatalogs !== undefined) {
    if (!isRecord(rawCatalogs)) {
      warnings.push('catalogs must be an object');
    } else {
      const normalized: Partial<Record<EnterpriseCatalogKey, string>> = {};
      for (const key of ENTERPRISE_CATALOG_KEYS) {
        const rawUrl = rawCatalogs[key];
        if (rawUrl === undefined) continue;
        const url = normalizeEnterpriseCatalogUrl(rawUrl);
        if (url) {
          normalized[key] = url;
        } else {
          warnings.push(
            `catalogs.${key} must be an absolute http(s) URL without credentials or hash`,
          );
        }
      }
      if (Object.keys(normalized).length > 0) catalogs = normalized;
    }
  }

  let trustedSkillDomains: string[] | undefined;
  const rawDomains = manifest.trustedSkillDomains;
  if (rawDomains !== undefined) {
    if (!Array.isArray(rawDomains)) {
      warnings.push('trustedSkillDomains must be an array of hostnames');
    } else {
      const normalized = rawDomains
        .map(normalizeEnterpriseTrustedDomain)
        .filter((domain): domain is string => Boolean(domain));
      if (normalized.length !== rawDomains.length) {
        warnings.push('trustedSkillDomains entries must be bare lowercase hostnames');
      }
      if (normalized.length) trustedSkillDomains = normalized;
    }
  }

  let update: { feedUrl?: string; manualFeedUrl?: string } | undefined;
  const rawUpdate = manifest.update;
  if (rawUpdate !== undefined) {
    if (!isRecord(rawUpdate)) {
      warnings.push('update must be an object');
    } else {
      const feedUrl = normalizeEnterpriseCatalogUrl(rawUpdate.feedUrl);
      const manualFeedUrl = normalizeEnterpriseCatalogUrl(rawUpdate.manualFeedUrl);
      if (rawUpdate.feedUrl !== undefined && !feedUrl) {
        warnings.push('update.feedUrl must be an absolute http(s) URL without credentials or hash');
      }
      if (rawUpdate.manualFeedUrl !== undefined && !manualFeedUrl) {
        warnings.push('update.manualFeedUrl must be an absolute http(s) URL without credentials or hash');
      }
      if (feedUrl || manualFeedUrl) {
        update = {
          ...(feedUrl ? { feedUrl } : {}),
          ...(manualFeedUrl ? { manualFeedUrl } : {}),
        };
      }
    }
  }

  let adminConsoleUrl: string | undefined;
  if (manifest.adminConsoleUrl !== undefined) {
    adminConsoleUrl = normalizeEnterpriseServerBaseUrl(manifest.adminConsoleUrl) ?? undefined;
    if (!adminConsoleUrl) {
      warnings.push(
        'adminConsoleUrl must be an absolute http(s) URL without credentials, query or hash',
      );
    }
  }

  return {
    ...(server ? { server } : {}),
    ...(catalogs ? { catalogs } : {}),
    ...(trustedSkillDomains ? { trustedSkillDomains } : {}),
    ...(update ? { update } : {}),
    ...(adminConsoleUrl ? { adminConsoleUrl } : {}),
    warnings,
  };
}

/** Read the persisted enterprise config into endpoint overrides. */
export function readEnterpriseEndpointOverrides(
  enterpriseConfig: unknown,
): EnterpriseEndpointOverrides {
  const sanitized = sanitizeEnterpriseEndpointConfig(enterpriseConfig);
  return {
    serverBaseUrl: sanitized.server?.baseUrl ?? null,
    skillStoreUrl: sanitized.catalogs?.skills ?? null,
    kitStoreUrl: sanitized.catalogs?.kits ?? null,
    expertStoreUrl: sanitized.catalogs?.experts ?? null,
    mcpMarketplaceUrl: sanitized.catalogs?.mcp ?? null,
    adminConsoleUrl: resolveEnterpriseAdminConsoleBaseUrl(sanitized),
    trustedSkillDomains: sanitized.trustedSkillDomains ?? [],
    updateFeedUrl: sanitized.update?.feedUrl ?? null,
    updateManualFeedUrl: sanitized.update?.manualFeedUrl ?? sanitized.update?.feedUrl ?? null,
  };
}

/**
 * Resolve the server base URL.
 *
 * Precedence: development loopback override (unpackaged builds only, see
 * `resolveDevelopmentServerBaseUrl`) → enterprise base URL.
 * There is deliberately no public hosted fallback: enterprise deployments must
 * provide their own server explicitly.
 */
export function resolveServerBaseUrlWithEnterpriseOverride(
  input: ResolveServerBaseUrlInput,
): string | null {
  const developmentBaseUrl = resolveDevelopmentServerBaseUrl({
    developmentOverride: input.developmentOverride,
    isDev: input.isDev,
    isPackaged: input.isPackaged,
  });
  if (developmentBaseUrl) return developmentBaseUrl;

  const enterpriseBaseUrl = input.enterpriseBaseUrl?.trim();
  if (enterpriseBaseUrl) {
    return normalizeEnterpriseServerBaseUrl(enterpriseBaseUrl);
  }
  return null;
}

/** Pick an enterprise catalog URL when configured, otherwise the hosted one. */
export function resolveEnterpriseUrl(override: string | null, fallback: string): string {
  const trimmed = override?.trim();
  return trimmed ? trimmed : fallback;
}

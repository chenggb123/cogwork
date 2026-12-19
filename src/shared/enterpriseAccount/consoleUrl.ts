export interface EnterpriseConsoleManifest {
  server?: {
    baseUrl?: unknown;
  };
  adminConsoleUrl?: unknown;
  mobileAppUrl?: unknown;
}

const normalizeHttpUrl = (value: unknown): URL | null => {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.username || url.password || url.search || url.hash) return null;
    return url;
  } catch {
    return null;
  }
};

const trimTrailingSlashes = (value: string): string => value.replace(/\/+$/u, '');

/**
 * Resolve the self-hosted admin console root.
 *
 * `adminConsoleUrl` is optional. Self-hosted manifests that only configure
 * `server.baseUrl` get the conventional `/admin/app` console automatically.
 */
export function resolveEnterpriseAdminConsoleBaseUrl(
  manifest: EnterpriseConsoleManifest | null | undefined,
): string | null {
  const explicit = normalizeHttpUrl(manifest?.adminConsoleUrl);
  if (explicit) {
    return trimTrailingSlashes(`${explicit.origin}${explicit.pathname}`);
  }
  const server = normalizeHttpUrl(manifest?.server?.baseUrl);
  if (!server) return null;
  const serverBase = trimTrailingSlashes(`${server.origin}${server.pathname}`);
  return `${serverBase}/admin/app`;
}

export function resolveEnterpriseServerBaseUrl(
  manifest: EnterpriseConsoleManifest | null | undefined,
): string | null {
  const server = normalizeHttpUrl(manifest?.server?.baseUrl);
  return server ? trimTrailingSlashes(`${server.origin}${server.pathname}`) : null;
}

export function resolveEnterpriseAdminConsoleRoute(
  manifest: EnterpriseConsoleManifest | null | undefined,
  route: 'overview' | 'usage' | 'members' | 'settings' | 'audit' | 'devices',
): string | null {
  const base = resolveEnterpriseAdminConsoleBaseUrl(manifest);
  return base ? `${base}/${route}` : null;
}

export function resolveEnterpriseServerLoginUrl(
  manifest: EnterpriseConsoleManifest | null | undefined,
): string | null {
  const serverBase = resolveEnterpriseServerBaseUrl(manifest);
  if (!serverBase) return null;
  return `${serverBase}/login`;
}

export function resolveEnterpriseHelpCenterUrl(
  manifest: EnterpriseConsoleManifest | null | undefined,
): string | null {
  const serverBase = resolveEnterpriseServerBaseUrl(manifest);
  if (!serverBase) return null;
  return `${serverBase}/help`;
}

export function resolveEnterpriseMobileAppUrl(
  manifest: EnterpriseConsoleManifest | null | undefined,
): string | null {
  const explicit = normalizeHttpUrl(manifest?.mobileAppUrl);
  if (explicit) return explicit.toString();
  const serverBase = resolveEnterpriseServerBaseUrl(manifest);
  return serverBase ? `${serverBase}/download` : null;
}

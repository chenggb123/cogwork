// Public CDN origins used by the expert configuration publisher (Luna NOS).
const EXPERT_CDN_HOSTS = new Set(['shared.ydstatic.com', 'ydhardwarecommon.nosdn.127.net']);
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const configuredAssetOrigins = new Set<string>();

const normalizeConfiguredOrigin = (value: string): string | null => {
  try {
    const url = new URL(value);
    if (url.username || url.password || url.hash) return null;
    if (url.protocol === 'https:') return url.origin;
    if (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname)) return url.origin;
    return null;
  } catch {
    return null;
  }
};

/**
 * Allow the enterprise-managed catalog origin in addition to the public CDN.
 * Plain HTTP is accepted only for loopback development; remote origins must be HTTPS.
 */
export function configureExpertAssetOrigins(origins: readonly string[]): void {
  configuredAssetOrigins.clear();
  for (const origin of origins) {
    const normalized = normalizeConfiguredOrigin(origin);
    if (normalized) configuredAssetOrigins.add(normalized);
  }
}

export function resetExpertAssetOrigins(): void {
  configuredAssetOrigins.clear();
}

export function isExpertAssetUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.username || url.password || url.hash) return false;
    if (url.protocol === 'https:' && EXPERT_CDN_HOSTS.has(url.hostname) && !url.port) return true;
    return configuredAssetOrigins.has(url.origin);
  } catch {
    return false;
  }
}

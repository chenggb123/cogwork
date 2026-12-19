import { isHostnameOnDomain } from '../../shared/url/hostname';

export interface TrustedMarketplaceEntry {
  id: string;
  url: string;
  version?: string;
  sha256?: string;
}

export interface MarketplaceDownloadTrust {
  trusted: boolean;
  entry?: TrustedMarketplaceEntry;
  expectedSha256?: string;
}

/**
 * Domains whose HTTPS `.zip` marketplace downloads may skip the static scan.
 * Enterprise deployments declare their own CDN through
 * `trustedSkillDomains`; no public product or vendor domains are trusted by
 * default.
 */
let trustedMarketplaceDomains: readonly string[] = [];

export const getTrustedMarketplaceDomains = (): readonly string[] => trustedMarketplaceDomains;

/**
 * Normalize one configured domain: bare hostname, lowercase, no scheme/port/
 * path/wildcard. Returns null for anything else so a typo cannot widen trust.
 */
export function normalizeTrustedMarketplaceDomain(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed || trimmed.length > 253) return null;
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/u.test(trimmed)) {
    return null;
  }
  return trimmed;
}

/** Replace the configured enterprise CDN domains. */
export function configureTrustedMarketplaceDomains(domains: readonly string[]): string[] {
  const normalized = domains
    .map(normalizeTrustedMarketplaceDomain)
    .filter((domain): domain is string => Boolean(domain));
  trustedMarketplaceDomains = [...new Set(normalized)];
  return [...trustedMarketplaceDomains];
}

/** Reset to an empty trust list when the enterprise config is removed. */
export function resetTrustedMarketplaceDomains(): void {
  trustedMarketplaceDomains = [];
}

const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;

/**
 * Verify that a marketplace download URL points to an immutable `.zip` archive
 * hosted over HTTPS on a CDN domain explicitly trusted by the enterprise
 * manifest.
 */
export function isTrustedOfficialMarketplaceUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (!parsed.pathname.toLowerCase().endsWith('.zip')) return false;
    const host = parsed.hostname.toLowerCase();
    return trustedMarketplaceDomains.some(domain => isHostnameOnDomain(host, domain));
  } catch {
    return false;
  }
}

export function normalizeSha256(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().toLowerCase();
  return SHA256_HEX_RE.test(trimmed) ? trimmed : undefined;
}

/**
 * Parse enterprise `skill-store` JSON into authoritative marketplace entries.
 */
export function parseMarketplaceCatalogEntries(rawJson: string): TrustedMarketplaceEntry[] {
  try {
    const parsed = JSON.parse(rawJson) as { data?: { value?: unknown } };
    const rawValue = parsed?.data?.value;
    if (!rawValue) return [];
    const value = typeof rawValue === 'string'
      ? JSON.parse(rawValue) as { marketplace?: unknown }
      : rawValue as { marketplace?: unknown };
    if (!Array.isArray(value?.marketplace)) return [];

    const entries: TrustedMarketplaceEntry[] = [];
    for (const item of value.marketplace) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const record = item as Record<string, unknown>;
      const id = typeof record.id === 'string' ? record.id.trim() : '';
      const url = typeof record.url === 'string' ? record.url.trim() : '';
      if (!id || !url) continue;
      const version = typeof record.version === 'string' && record.version.trim()
        ? record.version.trim()
        : undefined;
      const sha256 = normalizeSha256(record.sha256);
      entries.push({
        id,
        url,
        ...(version ? { version } : {}),
        ...(sha256 ? { sha256 } : {}),
      });
    }
    return entries;
  } catch {
    return [];
  }
}

/**
 * Main-process authoritative cache of enterprise marketplace entries.
 * Only downloads matching an official catalog entry hosted on an official CDN
 * (or locked by an explicit `sha256` digest) may bypass client-side static scan.
 */
export class MarketplaceTrustRegistry {
  private entriesByUrl = new Map<string, TrustedMarketplaceEntry[]>();
  private loaded = false;

  isLoaded(): boolean {
    return this.loaded;
  }

  updateFromRawResponse(rawJson: string): void {
    const entries = parseMarketplaceCatalogEntries(rawJson);
    const nextMap = new Map<string, TrustedMarketplaceEntry[]>();
    for (const entry of entries) {
      const list = nextMap.get(entry.url) ?? [];
      list.push(entry);
      nextMap.set(entry.url, list);
    }
    this.entriesByUrl = nextMap;
    this.loaded = true;
  }

  clear(): void {
    this.entriesByUrl.clear();
    this.loaded = false;
  }

  resolveTrustedDownload(source: string, expectedSkillId?: string): MarketplaceDownloadTrust {
    const trimmed = source.trim();
    if (!trimmed) return { trusted: false };

    const candidates = this.entriesByUrl.get(trimmed);
    if (!candidates || candidates.length === 0) {
      return { trusted: false };
    }

    const match = expectedSkillId
      ? candidates.find(entry => entry.id === expectedSkillId)
      : candidates[0];
    if (!match) {
      return { trusted: false };
    }

    if (match.sha256) {
      return {
        trusted: true,
        entry: match,
        expectedSha256: match.sha256,
      };
    }

    if (isTrustedOfficialMarketplaceUrl(match.url)) {
      return {
        trusted: true,
        entry: match,
      };
    }

    return { trusted: false, entry: match };
  }
}

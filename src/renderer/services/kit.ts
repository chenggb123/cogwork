import { KitSource } from '../../shared/kit/constants';
import type { InstalledKit, MarketplaceKit } from '../types/kit';

const MARKETPLACE_CACHE_TTL_MS = 5 * 60 * 1000;

export interface MarketplaceKitCatalog {
  kits: MarketplaceKit[];
  error: string | null;
}

export const installedLocalKits = (
  installed: Record<string, InstalledKit>,
): MarketplaceKit[] => Object.values(installed)
  .filter(record => record.source === KitSource.Local)
  .map(record => ({
    id: record.id,
    source: KitSource.Local,
    name: record.name ?? record.id,
    description: record.description ?? '',
    ...(record.icon ? { icon: record.icon } : {}),
    ...(record.author ? { author: record.author } : {}),
    version: record.version,
    installationPolicy: 'optional' as const,
    ...(record.skills
      ? {
        skills: {
          bundle: '',
          list: record.skills.skillIds.map(skillId => {
            const metadata = record.skills?.metadata?.[skillId];
            return {
              id: skillId,
              name: metadata?.name ?? skillId,
              ...(metadata?.description ? { description: metadata.description } : {}),
            };
          }),
        },
      }
      : {}),
    mcpServers: record.mcpServers,
    connectors: record.connectors,
    cliTools: record.cliTools ?? [],
  }));

function parseMarketplaceKits(data: string): MarketplaceKit[] {
  const parsed = JSON.parse(data);
  const rawValue = parsed?.data?.value;
  const value = typeof rawValue === 'string' ? JSON.parse(rawValue) : rawValue;
  if (!Array.isArray(value?.kits)) {
    throw new Error('Unexpected kit store response structure');
  }
  return value.kits;
}

class KitService {
  private marketplaceCache: MarketplaceKit[] | null = null;
  private cacheExpiresAt = 0;
  private fetchPromise: Promise<MarketplaceKitCatalog> | null = null;

  async fetchMarketplaceKits(options: { forceRefresh?: boolean } = {}): Promise<MarketplaceKit[]> {
    return (await this.fetchMarketplaceCatalog(options)).kits;
  }

  async fetchMarketplaceCatalog(
    options: { forceRefresh?: boolean } = {},
  ): Promise<MarketplaceKitCatalog> {
    if (this.fetchPromise) {
      const result = await this.fetchPromise;
      // A reconnect can arrive while the old request is still timing out.
      // After that failure, share one new request with any other retry callers.
      return options.forceRefresh && result.error
        ? this.fetchMarketplaceCatalog()
        : result;
    }
    if (!options.forceRefresh && this.marketplaceCache && Date.now() < this.cacheExpiresAt) {
      return { kits: this.marketplaceCache, error: null };
    }
    const request = this.loadMarketplaceCatalog().finally(() => {
      this.fetchPromise = null;
    });
    this.fetchPromise = request;
    return request;
  }

  private unavailableCatalog(error: string, fallbackKits: MarketplaceKit[] = []): MarketplaceKitCatalog {
    this.cacheExpiresAt = 0;
    return {
      kits: Array.from(new Map(
        [...(this.marketplaceCache ?? []), ...fallbackKits].map(kit => [kit.id, kit]),
      ).values()),
      error,
    };
  }

  private async loadMarketplaceCatalog(): Promise<MarketplaceKitCatalog> {
    try {
      const result = await window.electron.kits.fetchStore();
      if (!result.success) {
        console.warn('[KitService] Failed to fetch kit store:', result.error);
        return this.unavailableCatalog(
          result.error,
          result.data ? parseMarketplaceKits(result.data) : [],
        );
      }
      const kits = parseMarketplaceKits(result.data);
      this.marketplaceCache = kits;
      this.cacheExpiresAt = Date.now() + MARKETPLACE_CACHE_TTL_MS;
      return { kits, error: null };
    } catch (error) {
      console.error('[KitService] Error loading marketplace kits:', error);
      return this.unavailableCatalog(error instanceof Error ? error.message : 'Failed to fetch kit store');
    }
  }

  async installKit(kit: MarketplaceKit): Promise<{ success: boolean; error?: string }> {
    const skillList = kit.skills?.list ?? [];
    const bundleUrl = kit.skills?.bundle?.trim() ?? '';
    if (skillList.length > 0 && !bundleUrl) {
      return { success: false, error: 'Kit has no skill bundle URL' };
    }

    const result = await window.electron.kits.install({
      kitId: kit.id,
      bundleUrl,
      ...(kit.skills?.bundleSha256 ? { bundleSha256: kit.skills.bundleSha256 } : {}),
      ...(kit.skills?.bundleSignature ? { bundleSignature: kit.skills.bundleSignature } : {}),
      version: kit.version ?? '0.0.0',
      skillListIds: skillList.map(s => s.id),
      skillList,
      mcpServers: kit.mcpServers ?? null,
      connectors: kit.connectors ?? null,
      cliTools: kit.cliTools ?? null,
      tryAsking: kit.tryAsking ?? null,
    });

    return result;
  }

  async installLocalPlugin(filePath: string): Promise<{ success: boolean; error?: string }> {
    return window.electron.kits.install({
      kitId: '',
      bundleUrl: '',
      localFilePath: filePath,
      version: '1.0.0',
      skillListIds: [],
    });
  }

  async uninstallKit(kitId: string): Promise<{ success: boolean; error?: string }> {
    return window.electron.kits.uninstall(kitId);
  }

  async getInstalledKits(): Promise<Record<string, InstalledKit>> {
    const result = await window.electron.kits.listInstalled();
    if (!result.success || !result.installed) {
      return {};
    }
    return result.installed;
  }

  async setEnabled(kitId: string, enabled: boolean): Promise<{
    success: boolean;
    installed?: Record<string, InstalledKit>;
    error?: string;
  }> {
    return window.electron.kits.setEnabled({ kitId, enabled });
  }

  onChanged(callback: () => void): () => void {
    return window.electron.kits.onChanged(callback);
  }

  clearCache(): void {
    this.marketplaceCache = null;
    this.cacheExpiresAt = 0;
  }
}

export const kitService = new KitService();

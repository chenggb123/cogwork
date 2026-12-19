import {
  emptyPlatformModelCatalog,
  normalizePlatformModelCatalog,
  type PlatformModelCatalog,
  type PlatformModelCatalogResult,
} from '../../shared/enterpriseAccount/platformModels';

export interface PlatformModelCatalogApiDeps {
  getServerBaseUrl: () => string;
  fetchWithAuth: (url: string, options?: RequestInit) => Promise<Response>;
  isRequestCurrent?: () => boolean;
  requestTimeoutMs?: number;
}

export async function getPlatformModelCatalog(
  deps: PlatformModelCatalogApiDeps,
): Promise<PlatformModelCatalogResult> {
  const url = `${deps.getServerBaseUrl()}/api/platform-models/catalog?client=desktop`;
  const timeoutMs = Math.max(1000, deps.requestTimeoutMs ?? 15_000);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await deps.fetchWithAuth(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    const raw = await response.json() as {
      code?: number;
      message?: string;
      data?: unknown;
    };
    if (deps.isRequestCurrent?.() === false) {
      return {
        success: false,
        error: 'Authentication state changed during platform model catalog request',
        catalog: emptyPlatformModelCatalog(),
      };
    }
    if (!response.ok || raw?.code !== 0) {
      return {
        success: false,
        error: typeof raw?.message === 'string' ? raw.message : `HTTP ${response.status}`,
        catalog: emptyPlatformModelCatalog(),
      };
    }
    return {
      success: true,
      catalog: normalizePlatformModelCatalog(raw?.data),
    };
  } catch (error) {
    return {
      success: false,
      error: controller.signal.aborted
        ? 'Platform model catalog request timed out'
        : error instanceof Error
          ? error.message
          : 'Platform model catalog request failed',
      catalog: emptyPlatformModelCatalog(),
    };
  } finally {
    clearTimeout(timeout);
  }
}

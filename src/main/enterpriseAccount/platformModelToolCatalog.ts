import {
  emptyPlatformModelCatalog,
  type PlatformModelCatalog,
  type PlatformModelCatalogResult,
  type PlatformModelType,
} from '../../shared/enterpriseAccount/platformModels';

interface PlatformModelToolCatalogDeps {
  getContextKey: () => string | null;
  load: (isRequestCurrent: () => boolean) => Promise<PlatformModelCatalogResult>;
  now?: () => number;
  ttlMs?: number;
}

export interface PlatformModelToolCatalog {
  isConfigured(type: PlatformModelType): boolean;
  refresh(): Promise<void>;
  configure(deps: PlatformModelToolCatalogDeps | null): void;
}

/**
 * Keeps the synchronous DSH tool descriptor path aligned with the asynchronous
 * enterprise catalog. A catalog response is only committed for the account
 * context that started the request.
 */
export const createPlatformModelToolCatalog = (
  initialDeps: PlatformModelToolCatalogDeps | null,
): PlatformModelToolCatalog => {
  let deps: PlatformModelToolCatalogDeps | null = initialDeps;
  const now = (): number => deps?.now?.() ?? Date.now();
  const ttlMs = (): number => Math.max(0, deps?.ttlMs ?? 5_000);
  let catalog: PlatformModelCatalog = emptyPlatformModelCatalog();
  let catalogContextKey: string | null = null;
  let expiresAt = 0;
  let pending: { key: string; promise: Promise<void> } | null = null;

  const resetFor = (key: string | null): void => {
    if (catalogContextKey === key) return;
    catalog = emptyPlatformModelCatalog();
    catalogContextKey = key;
    expiresAt = 0;
    pending = null;
  };

  const refresh = async (): Promise<void> => {
    if (!deps) return;
    const key = deps.getContextKey();
    resetFor(key);
    if (!key) return;
    if (pending?.key === key) return pending.promise;

    const promise = deps.load(() => deps.getContextKey() === key)
      .then((result) => {
        if (!result.success || !deps || deps.getContextKey() !== key) return;
        catalog = result.catalog;
        catalogContextKey = key;
        expiresAt = now() + ttlMs();
      })
      .catch(() => {
        // The next descriptor lookup retries after the current refresh settles.
      })
      .finally(() => {
        if (pending?.promise === promise) pending = null;
      });
    pending = { key, promise };
    return promise;
  };

  return {
    refresh,
    configure(nextDeps) {
      deps = nextDeps;
      catalog = emptyPlatformModelCatalog();
      catalogContextKey = null;
      expiresAt = 0;
      pending = null;
    },
    isConfigured(type) {
      if (!deps) return false;
      const key = deps.getContextKey();
      resetFor(key);
      if (!key) return false;
      if (now() >= expiresAt && pending?.key !== key) void refresh();
      return catalog.byType[type]?.configured === true;
    },
  };
};

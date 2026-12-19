export type MediaCapabilityKind = 'image' | 'video';

export interface MediaCapabilitySummary {
  available: boolean;
  defaultModelId: string | null;
  models: Array<Record<string, unknown>>;
}

export interface MediaCapabilitiesSnapshot {
  image: MediaCapabilitySummary;
  video: MediaCapabilitySummary;
}

export interface MediaCapabilityCacheDeps {
  getContextKey: () => string | null;
  load: (isRequestCurrent: () => boolean) => Promise<{
    success: boolean;
    capabilities?: MediaCapabilitiesSnapshot;
  }>;
  now?: () => number;
  ttlMs?: number;
}

const emptyCapability = (): MediaCapabilitySummary => ({
  available: false,
  defaultModelId: null,
  models: [],
});

const emptyCapabilities = (): MediaCapabilitiesSnapshot => ({
  image: emptyCapability(),
  video: emptyCapability(),
});

export const createMediaCapabilityCache = (
  initialDeps: MediaCapabilityCacheDeps | null,
): {
  isAvailable(kind: MediaCapabilityKind): boolean;
  getDefaultModelId(kind: MediaCapabilityKind): string | null;
  refresh(): Promise<void>;
  configure(deps: MediaCapabilityCacheDeps | null): void;
} => {
  let deps = initialDeps;
  const now = (): number => deps?.now?.() ?? Date.now();
  const ttl = (): number => Math.max(0, deps?.ttlMs ?? 5_000);
  let snapshot = emptyCapabilities();
  let snapshotKey: string | null = null;
  let expiresAt = 0;
  let pending: { key: string; promise: Promise<void> } | null = null;

  const changeContext = (key: string | null): void => {
    if (snapshotKey === key) return;
    snapshot = emptyCapabilities();
    snapshotKey = key;
    expiresAt = 0;
    pending = null;
  };

  const refresh = async (): Promise<void> => {
    if (!deps) return;
    const key = deps.getContextKey();
    changeContext(key);
    if (!key) return;
    if (pending?.key === key) return pending.promise;
    const promise = deps.load(() => deps?.getContextKey() === key)
      .then((result) => {
        if (!result.success || !result.capabilities || !deps || deps.getContextKey() !== key) return;
        snapshot = result.capabilities;
        snapshotKey = key;
        expiresAt = now() + ttl();
      })
      .catch(() => {
        // Capability negotiation fails closed and retries on a later lookup.
      })
      .finally(() => {
        if (pending?.promise === promise) pending = null;
      });
    pending = { key, promise };
    return promise;
  };

  const ensureFresh = (): MediaCapabilitiesSnapshot => {
    if (!deps) return emptyCapabilities();
    const key = deps.getContextKey();
    changeContext(key);
    if (key && now() >= expiresAt && pending?.key !== key) void refresh();
    return snapshot;
  };

  return {
    isAvailable(kind) {
      return ensureFresh()[kind].available;
    },
    getDefaultModelId(kind) {
      return ensureFresh()[kind].defaultModelId;
    },
    refresh,
    configure(nextDeps) {
      deps = nextDeps;
      snapshot = emptyCapabilities();
      snapshotKey = null;
      expiresAt = 0;
      pending = null;
    },
  };
};

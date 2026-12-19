export const PlatformModelType = {
  Chat: 'chat',
  Decision: 'decision',
  Asr: 'asr',
  Tts: 'tts',
  Ocr: 'ocr',
  Image: 'image',
  Video: 'video',
} as const;
export type PlatformModelType = typeof PlatformModelType[keyof typeof PlatformModelType];

export const PLATFORM_MODEL_TYPES: readonly PlatformModelType[] = Object.values(PlatformModelType);

export interface PlatformModelSummary {
  id: string;
  providerId: string | null;
  modelType: PlatformModelType;
  sourceKind: string;
  sourceId: string;
  modelKey: string;
  displayName: string;
  description: string;
  enabled: boolean;
  sortOrder: number;
  applicableClients: string[];
}

export interface PlatformCapabilityCatalog {
  configured: boolean;
  defaultModelId: string | null;
  matchedRule: { id: string; name: string; priority: number } | null;
  models: PlatformModelSummary[];
}

export interface PlatformModelCatalog {
  schemaVersion: number;
  client: string;
  byType: Record<PlatformModelType, PlatformCapabilityCatalog>;
}

export type PlatformModelCatalogResult =
  | { success: true; catalog: PlatformModelCatalog }
  | { success: false; error: string; catalog: PlatformModelCatalog };

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
);

const text = (value: unknown): string => (
  typeof value === 'string' ? value.trim() : ''
);

const isModelType = (value: unknown): value is PlatformModelType => (
  typeof value === 'string' && PLATFORM_MODEL_TYPES.includes(value as PlatformModelType)
);

const emptyCapability = (): PlatformCapabilityCatalog => ({
  configured: false,
  defaultModelId: null,
  matchedRule: null,
  models: [],
});

export const emptyPlatformModelCatalog = (): PlatformModelCatalog => ({
  schemaVersion: 1,
  client: 'desktop',
  byType: Object.fromEntries(
    PLATFORM_MODEL_TYPES.map(type => [type, emptyCapability()]),
  ) as Record<PlatformModelType, PlatformCapabilityCatalog>,
});

export const normalizePlatformModelCatalog = (value: unknown): PlatformModelCatalog => {
  if (!isRecord(value) || !isRecord(value.byType)) return emptyPlatformModelCatalog();
  const byType = Object.fromEntries(PLATFORM_MODEL_TYPES.map((type) => {
    const raw = value.byType as Record<string, unknown>;
    const group = isRecord(raw[type]) ? raw[type] as Record<string, unknown> : {};
    const models = Array.isArray(group.models)
      ? group.models.flatMap((entry): PlatformModelSummary[] => {
        if (!isRecord(entry)) return [];
        const id = text(entry.id);
        const modelKey = text(entry.modelKey);
        const displayName = text(entry.displayName);
        if (!id || !modelKey || !displayName || !isModelType(entry.modelType) || entry.modelType !== type) {
          return [];
        }
        return [{
          id,
          providerId: typeof entry.providerId === 'string' ? entry.providerId : null,
          modelType: type,
          sourceKind: text(entry.sourceKind),
          sourceId: text(entry.sourceId),
          modelKey,
          displayName,
          description: text(entry.description),
          enabled: entry.enabled === true,
          sortOrder: Number.isFinite(Number(entry.sortOrder)) ? Number(entry.sortOrder) : 0,
          applicableClients: Array.isArray(entry.applicableClients)
            ? entry.applicableClients.filter((item): item is string => typeof item === 'string')
            : [],
        }];
      })
      : [];
    const defaultModelId = text(group.defaultModelId) || null;
    const matchedRule = isRecord(group.matchedRule)
      ? {
        id: text(group.matchedRule.id),
        name: text(group.matchedRule.name),
        priority: Number(group.matchedRule.priority) || 0,
      }
      : null;
    return [type, {
      configured: group.configured === true && Boolean(defaultModelId),
      defaultModelId,
      matchedRule,
      models,
    }];
  })) as Record<PlatformModelType, PlatformCapabilityCatalog>;
  return {
    schemaVersion: 1,
    client: text(value.client) || 'desktop',
    byType,
  };
};

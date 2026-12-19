export const ModelAccessStrategy = {
  DefaultAllow: 'default-allow',
  VisibilityScope: 'visibility-scope',
  AllowPolicy: 'allow-policy',
} as const;
export type ModelAccessStrategy = (
  typeof ModelAccessStrategy
)[keyof typeof ModelAccessStrategy];

export interface ModelSelectionExplanation {
  access: {
    strategy: ModelAccessStrategy;
    visibilityRestricted: boolean;
  };
  routing: {
    routeCount: number;
    fallbackEnabled: boolean;
    weighted: boolean;
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> => (
  value !== null && typeof value === 'object' && !Array.isArray(value)
);

const isAccessStrategy = (value: unknown): value is ModelAccessStrategy => (
  value === ModelAccessStrategy.DefaultAllow
  || value === ModelAccessStrategy.VisibilityScope
  || value === ModelAccessStrategy.AllowPolicy
);

export const parseModelSelectionExplanation = (
  value: unknown,
): ModelSelectionExplanation | undefined => {
  if (!isRecord(value) || !isRecord(value.access) || !isRecord(value.routing)) {
    return undefined;
  }
  const routeCount = Number(value.routing.routeCount);
  if (
    !isAccessStrategy(value.access.strategy)
    || typeof value.access.visibilityRestricted !== 'boolean'
    || !Number.isInteger(routeCount)
    || routeCount < 0
  ) {
    return undefined;
  }
  return {
    access: {
      strategy: value.access.strategy,
      visibilityRestricted: value.access.visibilityRestricted,
    },
    routing: {
      routeCount,
      fallbackEnabled: value.routing.fallbackEnabled === true && routeCount > 1,
      weighted: value.routing.weighted === true && routeCount > 1,
    },
  };
};

export const RESOURCE_LOGO_TONE_COUNT = 8;

export const resolveResourceLogoTone = (seed?: string): number => {
  const normalized = seed?.trim() || 'resource';
  let hash = 2166136261;
  for (let index = 0; index < normalized.length; index += 1) {
    hash ^= normalized.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % RESOURCE_LOGO_TONE_COUNT;
};

export const resourceLogoClassName = (seed?: string): string => (
  `cog-resource-logo-tile cog-resource-logo-tone-${resolveResourceLogoTone(seed)}`
);

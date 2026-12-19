const canonicalize = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map(key => `${JSON.stringify(key)}:${canonicalize(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
};

export const hasProviderConfigurationChange = (
  previousAppConfig: unknown,
  nextAppConfig: unknown,
): boolean => {
  const previousProviders = previousAppConfig && typeof previousAppConfig === 'object'
    ? (previousAppConfig as Record<string, unknown>).providers
    : undefined;
  const nextProviders = nextAppConfig && typeof nextAppConfig === 'object'
    ? (nextAppConfig as Record<string, unknown>).providers
    : undefined;
  if (previousProviders === undefined && nextProviders === undefined) return false;
  return canonicalize(previousProviders) !== canonicalize(nextProviders);
};

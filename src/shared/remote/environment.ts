export const RemoteEnvironment = {
  Production: 'production',
  Test: 'test',
} as const;
export type RemoteEnvironment = typeof RemoteEnvironment[keyof typeof RemoteEnvironment];

function normalizeLegacyUrl(value: string): string {
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname.replace(/\/+$/u, '')}`;
  } catch { return value; }
}

function canonicalEnvironment(value: string): string {
  return normalizeLegacyUrl(value);
}

/** Compare historical local scopes without rewriting signed deletion evidence. */
export function sameRemoteEnvironment(left: string, right: string): boolean {
  return canonicalEnvironment(left) === canonicalEnvironment(right);
}

/**
 * Legacy migration aliases are derived only from the configured self-hosted
 * endpoint. No public hosted service aliases are recognized.
 */
export function legacyRemoteEnvironments(environment: RemoteEnvironment, apiBaseUrl: string): string[] {
  const current = normalizeLegacyUrl(apiBaseUrl);
  return [...new Set([...(current && current !== environment ? [current] : []), environment])];
}

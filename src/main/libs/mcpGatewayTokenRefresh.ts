import type { McpServerFormData, McpServerRecord } from '../mcp/mcpStore';

export const COGWORK_GATEWAY_TOKEN_FIELD = 'COGWORK_GATEWAY_TOKEN';
export const MCP_GATEWAY_REFRESH_INTERVAL_MS = 30 * 60 * 1000;

export interface GatewayTokenRefreshFailure {
  serverId: string;
  connectorId: string;
  error: string;
}

export interface GatewayTokenRefreshResult {
  updatedServerIds: string[];
  unchangedServerIds: string[];
  failures: GatewayTokenRefreshFailure[];
}

interface GatewayTokenEnvelope {
  code?: unknown;
  message?: unknown;
  data?: {
    token?: unknown;
    expiresAt?: unknown;
  } | null;
}

type GatewayRefreshServer = Pick<McpServerRecord, 'id' | 'url' | 'headers' | 'tokenValues'>;

/** Extracts the server-side connector id from a Cogwork gateway MCP URL. */
export function extractGatewayConnectorId(url: string | undefined): string | null {
  if (!url?.trim()) return null;
  try {
    const parsed = new URL(url);
    const match = /\/gateway\/mcp\/([^/]+)\/?$/u.exec(parsed.pathname);
    if (!match?.[1]) return null;
    const id = decodeURIComponent(match[1]).trim();
    return id || null;
  } catch {
    return null;
  }
}

const safeError = (value: unknown, fallback: string): string => (
  typeof value === 'string' && value.trim()
    ? value.replace(/\s+/gu, ' ').trim().slice(0, 300)
    : fallback
);

const withGatewayAuthorization = (
  headers: Record<string, string> | undefined,
  token: string,
): Record<string, string> => {
  const next: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers ?? {})) {
    if (name.toLowerCase() === 'authorization') continue;
    next[name] = value;
  }
  next.Authorization = `Bearer ${token}`;
  return next;
};

/**
 * Exchanges the current member session for connector-scoped gateway tokens and
 * updates installed MCP servers. Access tokens and gateway tokens never leave
 * the local store except on their intended authenticated requests.
 */
export async function refreshGatewayMcpTokens(options: {
  servers: readonly GatewayRefreshServer[];
  baseUrl: string;
  fetchWithAuth: (url: string, init?: RequestInit) => Promise<Response>;
  updateServer: (id: string, data: Partial<McpServerFormData>) => unknown;
}): Promise<GatewayTokenRefreshResult> {
  const result: GatewayTokenRefreshResult = {
    updatedServerIds: [],
    unchangedServerIds: [],
    failures: [],
  };
  const baseUrl = options.baseUrl.replace(/\/+$/u, '');
  for (const server of options.servers) {
    const connectorId = extractGatewayConnectorId(server.url);
    if (!connectorId) continue;
    try {
      const response = await options.fetchWithAuth(`${baseUrl}/api/mcp-gateway/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ connectorId }),
      });
      let payload: GatewayTokenEnvelope | null = null;
      try {
        payload = await response.json() as GatewayTokenEnvelope;
      } catch {
        payload = null;
      }
      const token = typeof payload?.data?.token === 'string' && payload.data.token.trim()
        ? payload.data.token.trim()
        : '';
      if (!response.ok || payload?.code !== 0 || !token) {
        throw new Error(safeError(
          payload?.message,
          `gateway token refresh failed with HTTP ${response.status}`,
        ));
      }
      const nextHeaders = withGatewayAuthorization(server.headers, token);
      const nextTokenValues = {
        ...(server.tokenValues ?? {}),
        [COGWORK_GATEWAY_TOKEN_FIELD]: token,
      };
      const authorization = Object.entries(server.headers ?? {})
        .find(([name]) => name.toLowerCase() === 'authorization')?.[1];
      const changed = authorization !== `Bearer ${token}`
        || server.tokenValues?.[COGWORK_GATEWAY_TOKEN_FIELD] !== token;
      if (changed) {
        options.updateServer(server.id, {
          headers: nextHeaders,
          tokenValues: nextTokenValues,
        });
        result.updatedServerIds.push(server.id);
      } else {
        result.unchangedServerIds.push(server.id);
      }
    } catch (error) {
      result.failures.push({
        serverId: server.id,
        connectorId,
        error: safeError(error instanceof Error ? error.message : error, 'gateway token refresh failed'),
      });
    }
  }
  return result;
}

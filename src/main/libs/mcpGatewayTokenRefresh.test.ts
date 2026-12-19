import { describe, expect, test, vi } from 'vitest';

import {
  COGWORK_GATEWAY_TOKEN_FIELD,
  extractGatewayConnectorId,
  refreshGatewayMcpTokens,
} from './mcpGatewayTokenRefresh';

describe('enterprise MCP gateway token refresh', () => {
  test('extracts connector ids only from Cogwork gateway URLs', () => {
    expect(extractGatewayConnectorId('http://127.0.0.1:7801/gateway/mcp/connector%20one')).toBe('connector one');
    expect(extractGatewayConnectorId('https://corp.example/base/gateway/mcp/connector-1/')).toBe('connector-1');
    expect(extractGatewayConnectorId('https://mcp.example.com/rpc')).toBeNull();
    expect(extractGatewayConnectorId(undefined)).toBeNull();
  });

  test('refreshes installed gateway headers and persists tokenValues while preserving other headers', async () => {
    const fetchWithAuth = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe('https://corp.example/api/mcp-gateway/token');
      const body = JSON.parse(String(init?.body)) as { connectorId: string };
      if (body.connectorId === 'connector-a') {
        return Response.json({
          code: 0,
          message: 'success',
          data: { token: 'fresh-a', expiresAt: '2026-12-15T00:00:00.000Z' },
        });
      }
      if (body.connectorId === 'connector-b') {
        return Response.json({
          code: 0,
          data: { token: 'same-b' },
        });
      }
      return Response.json({
        code: 40400,
        message: 'gateway connector not available',
        data: null,
      }, { status: 404 });
    });
    const updateServer = vi.fn();
    const result = await refreshGatewayMcpTokens({
      baseUrl: 'https://corp.example/',
      fetchWithAuth,
      updateServer,
      servers: [
        {
          id: 'server-a',
          url: 'https://corp.example/gateway/mcp/connector-a',
          headers: { Authorization: 'Bearer stale-a', 'X-Trace': 'keep' },
          tokenValues: { COGWORK_GATEWAY_TOKEN: 'stale-a', EXTRA: 'keep' },
        },
        {
          id: 'server-b',
          url: 'https://corp.example/gateway/mcp/connector-b',
          headers: { authorization: 'Bearer same-b' },
          tokenValues: { [COGWORK_GATEWAY_TOKEN_FIELD]: 'same-b' },
        },
        {
          id: 'server-c',
          url: 'https://corp.example/gateway/mcp/connector-removed',
          headers: { Authorization: 'Bearer stale-c' },
        },
        {
          id: 'ordinary',
          url: 'https://mcp.example.com/rpc',
          headers: { Authorization: 'Bearer unrelated' },
        },
      ],
    });
    expect(result.updatedServerIds).toEqual(['server-a']);
    expect(result.unchangedServerIds).toEqual(['server-b']);
    expect(result.failures).toEqual([{
      serverId: 'server-c',
      connectorId: 'connector-removed',
      error: 'gateway connector not available',
    }]);
    expect(updateServer).toHaveBeenCalledTimes(1);
    expect(updateServer).toHaveBeenCalledWith('server-a', {
      headers: { 'X-Trace': 'keep', Authorization: 'Bearer fresh-a' },
      tokenValues: {
        COGWORK_GATEWAY_TOKEN: 'fresh-a',
        EXTRA: 'keep',
      },
    });
    expect(fetchWithAuth).toHaveBeenCalledTimes(3);
  });
});

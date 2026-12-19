import { describe, expect, test } from 'vitest';

import {
  buildMcpOAuthPublicClientMetadata,
  sameMcpOAuthPublicClientConfig,
} from './mcpOAuthPublicClient';

describe('buildMcpOAuthPublicClientMetadata', () => {
  test('uses explicit endpoints, scopes and canonical MCP resource without dynamic registration', () => {
    const metadata = buildMcpOAuthPublicClientMetadata(
      'https://mcp.example.com/mcp?tenant=acme#fragment',
      {
        clientId: 'enterprise-public-client',
        authorizationEndpoint: 'https://id.example.com/authorize',
        tokenEndpoint: 'https://id.example.com/token',
        registrationEndpoint: 'https://id.example.com/register',
        scopes: ['openid', 'mcp:read'],
      },
    );

    expect(metadata).toEqual({
      authorizationEndpoint: 'https://id.example.com/authorize',
      tokenEndpoint: 'https://id.example.com/token',
      scopesSupported: ['openid', 'mcp:read'],
      defaultScope: 'openid mcp:read',
      resource: 'https://mcp.example.com/mcp?tenant=acme',
    });
    expect(metadata).not.toHaveProperty('registrationEndpoint');
  });

  test('detects public client identity changes without depending on object identity', () => {
    const base = {
      clientId: 'enterprise-public-client',
      authorizationEndpoint: 'https://id.example.com/authorize',
      tokenEndpoint: 'https://id.example.com/token',
      scopes: ['openid', 'mcp:read'],
    };
    expect(sameMcpOAuthPublicClientConfig(base, { ...base, scopes: [...base.scopes] })).toBe(true);
    expect(sameMcpOAuthPublicClientConfig(base, { ...base, clientId: 'rotated-client' })).toBe(false);
    expect(sameMcpOAuthPublicClientConfig(base, { ...base, scopes: ['openid'] })).toBe(false);
    expect(sameMcpOAuthPublicClientConfig(base, undefined)).toBe(false);
  });
});

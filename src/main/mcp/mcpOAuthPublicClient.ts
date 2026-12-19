import type { McpOAuthPublicClientConfig } from '../../shared/mcp/marketplace';
import type { McpOAuthMetadata } from './mcpOAuthManager';

/**
 * Turn a catalog-supplied public PKCE client into explicit OAuth metadata.
 *
 * Discovery and dynamic registration are deliberately bypassed: the enterprise
 * connector's authorization and token endpoints are authoritative, and the
 * public client never receives a secret.
 */
export function buildMcpOAuthPublicClientMetadata(
  mcpServerUrl: string,
  config: McpOAuthPublicClientConfig,
): McpOAuthMetadata {
  const resource = new URL(mcpServerUrl);
  resource.hash = '';
  const scopes = config.scopes.map(scope => scope.trim()).filter(Boolean);
  const defaultScope = scopes.join(' ');
  return {
    authorizationEndpoint: config.authorizationEndpoint,
    tokenEndpoint: config.tokenEndpoint,
    resource: resource.href,
    ...(scopes.length > 0 ? { scopesSupported: scopes } : {}),
    ...(defaultScope ? { defaultScope } : {}),
  };
}

export function sameMcpOAuthPublicClientConfig(
  left?: McpOAuthPublicClientConfig,
  right?: McpOAuthPublicClientConfig,
): boolean {
  if (!left || !right) return left === right;
  return left.clientId === right.clientId
    && left.authorizationEndpoint === right.authorizationEndpoint
    && left.tokenEndpoint === right.tokenEndpoint
    && left.registrationEndpoint === right.registrationEndpoint
    && left.scopes.length === right.scopes.length
    && left.scopes.every((scope, index) => scope === right.scopes[index]);
}

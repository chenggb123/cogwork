import { describe, expect, test } from 'vitest';

import { canRenderMcpIconAsset, normalizeMcpIconSource } from './mcpCardIcon';

describe('MCP card icon fallback', () => {
  test('keeps verified bundled brand icons', () => {
    expect(canRenderMcpIconAsset('connector-icons/connector-feishu.png')).toBe(true);
    expect(canRenderMcpIconAsset('/connector-icons/notion-oauth.png')).toBe(true);
  });

  test('falls back for missing or unverified bundled icons', () => {
    expect(canRenderMcpIconAsset(undefined)).toBe(false);
    expect(canRenderMcpIconAsset('')).toBe(false);
    expect(canRenderMcpIconAsset('connector-icons/unknown-placeholder.png')).toBe(false);
  });

  test('keeps remote enterprise icons and normalizes local paths', () => {
    expect(canRenderMcpIconAsset('https://cdn.example.com/custom-connector.png')).toBe(true);
    expect(normalizeMcpIconSource('/connector-icons/tdx.png')).toBe('connector-icons/tdx.png');
  });
});

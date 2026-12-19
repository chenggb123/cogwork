import { afterEach, describe, expect, test } from 'vitest';

import {
  configureExpertAssetOrigins,
  isExpertAssetUrl,
  resetExpertAssetOrigins,
} from './expertAssets';

afterEach(() => {
  resetExpertAssetOrigins();
});

describe('expert asset origins', () => {
  test('keeps the hosted CDN allowlist', () => {
    expect(isExpertAssetUrl('https://shared.ydstatic.com/expert/catalog.json')).toBe(true);
    expect(isExpertAssetUrl('https://ydhardwarecommon.nosdn.127.net/avatar.webp')).toBe(true);
    expect(isExpertAssetUrl('https://example.com/catalog.json')).toBe(false);
  });

  test('accepts an explicitly configured enterprise HTTPS origin', () => {
    configureExpertAssetOrigins(['https://catalog.corp.example.com/expert-store']);
    expect(isExpertAssetUrl('https://catalog.corp.example.com/catalog/experts/catalog.json')).toBe(true);
    expect(isExpertAssetUrl('https://other.corp.example.com/catalog.json')).toBe(false);
  });

  test('accepts HTTP only for an explicitly configured loopback origin', () => {
    configureExpertAssetOrigins(['http://127.0.0.1:7801/catalog/experts/manifest.json']);
    expect(isExpertAssetUrl('http://127.0.0.1:7801/catalog/experts/catalog.json')).toBe(true);
    expect(isExpertAssetUrl('http://127.0.0.1:7802/catalog/experts/catalog.json')).toBe(false);

    configureExpertAssetOrigins(['http://catalog.corp.example.com/manifest.json']);
    expect(isExpertAssetUrl('http://catalog.corp.example.com/catalog.json')).toBe(false);
  });
});

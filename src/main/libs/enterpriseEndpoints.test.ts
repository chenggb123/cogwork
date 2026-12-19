import { describe, expect, test } from 'vitest';

import {
  EMPTY_ENTERPRISE_ENDPOINT_OVERRIDES,
  normalizeEnterpriseCatalogUrl,
  normalizeEnterpriseServerBaseUrl,
  readEnterpriseEndpointOverrides,
  resolveEnterpriseUrl,
  resolveServerBaseUrlWithEnterpriseOverride,
  sanitizeEnterpriseEndpointConfig,
} from './enterpriseEndpoints';

const prodSkillStoreUrl = 'https://api-overmind.youdao.com/openapi/get/luna/hardware/lobsterai/prod/skill-store';

describe('enterpriseEndpoints', () => {
  describe('normalizeEnterpriseServerBaseUrl', () => {
    test('keeps origin and path prefix, drops trailing slashes', () => {
      expect(normalizeEnterpriseServerBaseUrl(' https://lobster.corp.example.com/ '))
        .toBe('https://lobster.corp.example.com');
      expect(normalizeEnterpriseServerBaseUrl('https://corp.example.com/lobsterai///'))
        .toBe('https://corp.example.com/lobsterai');
      expect(normalizeEnterpriseServerBaseUrl('http://10.0.0.8:8080'))
        .toBe('http://10.0.0.8:8080');
    });

    test('rejects non-http, credentialed, query and hash URLs', () => {
      expect(normalizeEnterpriseServerBaseUrl('ftp://corp.example.com')).toBeNull();
      expect(normalizeEnterpriseServerBaseUrl('https://user:pass@corp.example.com')).toBeNull();
      expect(normalizeEnterpriseServerBaseUrl('https://corp.example.com/?a=1')).toBeNull();
      expect(normalizeEnterpriseServerBaseUrl('https://corp.example.com/#/x')).toBeNull();
      expect(normalizeEnterpriseServerBaseUrl('corp.example.com')).toBeNull();
      expect(normalizeEnterpriseServerBaseUrl('')).toBeNull();
      expect(normalizeEnterpriseServerBaseUrl(42)).toBeNull();
    });
  });

  describe('normalizeEnterpriseCatalogUrl', () => {
    test('accepts query strings for gateway-served catalogs', () => {
      expect(normalizeEnterpriseCatalogUrl('https://corp.example.com/catalog/skills?v=2'))
        .toBe('https://corp.example.com/catalog/skills?v=2');
      expect(normalizeEnterpriseCatalogUrl('https://corp.example.com/catalog/experts/manifest.json'))
        .toBe('https://corp.example.com/catalog/experts/manifest.json');
      expect(normalizeEnterpriseCatalogUrl('https://corp.example.com/'))
        .toBe('https://corp.example.com');
    });

    test('rejects credentialed and hash URLs', () => {
      expect(normalizeEnterpriseCatalogUrl('https://u:p@corp.example.com/x')).toBeNull();
      expect(normalizeEnterpriseCatalogUrl('https://corp.example.com/x#frag')).toBeNull();
      expect(normalizeEnterpriseCatalogUrl('http://')).toBeNull();
    });
  });

  describe('sanitizeEnterpriseEndpointConfig', () => {
    test('returns nothing to override for a manifest without endpoint blocks', () => {
      const sanitized = sanitizeEnterpriseEndpointConfig({
        version: '1.0.0',
        name: 'corp',
        sync: { openclaw: true },
      });
      expect(sanitized.server).toBeUndefined();
      expect(sanitized.catalogs).toBeUndefined();
      expect(sanitized.warnings).toEqual([]);
    });

    test('keeps valid blocks and reports invalid ones', () => {
      const sanitized = sanitizeEnterpriseEndpointConfig({
        server: { baseUrl: 'https://lobster.corp.example.com/' },
        catalogs: {
          skills: 'https://cdn.corp.example.com/skills.json',
          kits: 'not-a-url',
          experts: 'https://cdn.corp.example.com/experts/manifest.json',
          mcp: 'https://user:pass@cdn.corp.example.com/mcp.json',
        },
      });
      expect(sanitized.server).toEqual({ baseUrl: 'https://lobster.corp.example.com' });
      expect(sanitized.catalogs).toEqual({
        skills: 'https://cdn.corp.example.com/skills.json',
        experts: 'https://cdn.corp.example.com/experts/manifest.json',
      });
      expect(sanitized.warnings).toHaveLength(2);
      expect(sanitized.warnings[0]).toContain('catalogs.kits');
      expect(sanitized.warnings[1]).toContain('catalogs.mcp');
    });

    test('reports a malformed server block instead of using it', () => {
      const sanitized = sanitizeEnterpriseEndpointConfig({ server: 'https://corp.example.com' });
      expect(sanitized.server).toBeUndefined();
      expect(sanitized.warnings).toEqual(['server must be an object']);
    });

    test('sanitizes the optional self-hosted admin console URL', () => {
      const sanitized = sanitizeEnterpriseEndpointConfig({
        server: { baseUrl: 'https://cogwork.example.com' },
        adminConsoleUrl: 'https://admin.example.com/cogwork/',
      });
      expect(sanitized.adminConsoleUrl).toBe('https://admin.example.com/cogwork');
      expect(sanitizeEnterpriseEndpointConfig({
        adminConsoleUrl: 'https://admin.example.com/?token=secret',
      }).warnings).toContain(
        'adminConsoleUrl must be an absolute http(s) URL without credentials, query or hash',
      );
    });
  });

  describe('readEnterpriseEndpointOverrides', () => {
    test('maps the manifest blocks onto the endpoint getters', () => {
      expect(readEnterpriseEndpointOverrides({
        server: { baseUrl: 'https://lobster.corp.example.com' },
        catalogs: {
          skills: 'https://cdn.corp.example.com/skills.json',
          kits: 'https://cdn.corp.example.com/kits.json',
          experts: 'https://cdn.corp.example.com/experts/manifest.json',
          mcp: 'https://cdn.corp.example.com/mcp.json',
        },
      })).toEqual({
        serverBaseUrl: 'https://lobster.corp.example.com',
        skillStoreUrl: 'https://cdn.corp.example.com/skills.json',
        kitStoreUrl: 'https://cdn.corp.example.com/kits.json',
        expertStoreUrl: 'https://cdn.corp.example.com/experts/manifest.json',
        mcpMarketplaceUrl: 'https://cdn.corp.example.com/mcp.json',
        adminConsoleUrl: 'https://lobster.corp.example.com/admin/app',
        trustedSkillDomains: [],
        updateFeedUrl: null,
        updateManualFeedUrl: null,
      });
    });

    test('returns no overrides when the enterprise config is missing or cleared', () => {
      expect(readEnterpriseEndpointOverrides(undefined)).toEqual(EMPTY_ENTERPRISE_ENDPOINT_OVERRIDES);
      expect(readEnterpriseEndpointOverrides(null)).toEqual(EMPTY_ENTERPRISE_ENDPOINT_OVERRIDES);
      expect(readEnterpriseEndpointOverrides({})).toEqual(EMPTY_ENTERPRISE_ENDPOINT_OVERRIDES);
    });
  });

  describe('resolveServerBaseUrlWithEnterpriseOverride', () => {
    test('uses the enterprise base URL in packaged builds', () => {
      expect(resolveServerBaseUrlWithEnterpriseOverride({
        enterpriseBaseUrl: 'https://lobster.corp.example.com',
        isDev: false,
        isPackaged: true,
      })).toBe('https://lobster.corp.example.com');
    });

    test('returns null without an enterprise base URL', () => {
      expect(resolveServerBaseUrlWithEnterpriseOverride({
        enterpriseBaseUrl: null,
        isDev: false,
        isPackaged: true,
      })).toBeNull();
    });

    test('prefers the loopback development override over the enterprise base URL', () => {
      expect(resolveServerBaseUrlWithEnterpriseOverride({
        enterpriseBaseUrl: 'https://lobster.corp.example.com',
        developmentOverride: 'http://127.0.0.1:18878',
        isDev: true,
        isPackaged: false,
      })).toBe('http://127.0.0.1:18878');
    });

    test('ignores an invalid enterprise base URL', () => {
      expect(resolveServerBaseUrlWithEnterpriseOverride({
        enterpriseBaseUrl: 'not-a-url',
        isDev: false,
        isPackaged: true,
      })).toBeNull();
    });
  });

  describe('resolveEnterpriseUrl', () => {
    test('prefers the override and falls back otherwise', () => {
      expect(resolveEnterpriseUrl('https://cdn.corp.example.com/skills.json', prodSkillStoreUrl))
        .toBe('https://cdn.corp.example.com/skills.json');
      expect(resolveEnterpriseUrl(null, prodSkillStoreUrl)).toBe(prodSkillStoreUrl);
      expect(resolveEnterpriseUrl('   ', prodSkillStoreUrl)).toBe(prodSkillStoreUrl);
    });
  });
});

describe('trusted skill domains', () => {
  test('normalizes hostnames and reports invalid entries', async () => {
    const { sanitizeEnterpriseEndpointConfig } = await import('./enterpriseEndpoints');
    const sanitized = sanitizeEnterpriseEndpointConfig({
      trustedSkillDomains: ['CDN.Corp.Example.com', 'https://bad.example.com', 'ok.example.com'],
    });
    expect(sanitized.trustedSkillDomains).toEqual(['cdn.corp.example.com', 'ok.example.com']);
    expect(sanitized.warnings.join(' ')).toContain('trustedSkillDomains');
  });

  test('omits the block when nothing valid is configured', async () => {
    const { sanitizeEnterpriseEndpointConfig, readEnterpriseEndpointOverrides } =
      await import('./enterpriseEndpoints');
    expect(sanitizeEnterpriseEndpointConfig({ trustedSkillDomains: ['nope'] }).trustedSkillDomains)
      .toBeUndefined();
    expect(readEnterpriseEndpointOverrides({}).trustedSkillDomains).toEqual([]);
  });
});

describe('enterprise update feed', () => {
  test('reads feed urls and falls back to the auto feed for manual checks', async () => {
    const { readEnterpriseEndpointOverrides } = await import('./enterpriseEndpoints');
    const overrides = readEnterpriseEndpointOverrides({
      update: { feedUrl: 'https://updates.corp.example.com/latest' },
    });
    expect(overrides.updateFeedUrl).toBe('https://updates.corp.example.com/latest');
    expect(overrides.updateManualFeedUrl).toBe('https://updates.corp.example.com/latest');
  });

  test('keeps a separate manual feed when configured', async () => {
    const { readEnterpriseEndpointOverrides } = await import('./enterpriseEndpoints');
    const overrides = readEnterpriseEndpointOverrides({
      update: {
        feedUrl: 'https://updates.corp.example.com/latest',
        manualFeedUrl: 'https://updates.corp.example.com/latest?manual=1',
      },
    });
    expect(overrides.updateManualFeedUrl).toBe('https://updates.corp.example.com/latest?manual=1');
  });

  test('rejects invalid feed urls and reports them', async () => {
    const { sanitizeEnterpriseEndpointConfig, readEnterpriseEndpointOverrides } =
      await import('./enterpriseEndpoints');
    const sanitized = sanitizeEnterpriseEndpointConfig({
      update: { feedUrl: 'ftp://updates.example.com', manualFeedUrl: 'https://ok.test/manual' },
    });
    expect(sanitized.update).toEqual({ manualFeedUrl: 'https://ok.test/manual' });
    expect(sanitized.warnings.join(' ')).toContain('update.feedUrl');
    expect(readEnterpriseEndpointOverrides({ update: 'nope' }).updateFeedUrl).toBeNull();
  });
});

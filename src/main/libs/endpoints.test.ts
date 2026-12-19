import { afterEach, describe, expect, test, vi } from 'vitest';

import { isExpertAssetUrl } from '../../shared/agent/expertAssets';
import type { SqliteStore } from '../sqliteStore';

const electronState = vi.hoisted(() => ({ isPackaged: false }));

vi.mock('electron', () => ({
  app: {
    get isPackaged() {
      return electronState.isPackaged;
    },
  },
}));

import {
  getMcpMarketplaceUrl,
  getServerApiBaseUrl,
  refreshEndpointsTestMode,
  refreshEnterpriseEndpoints,
} from './endpoints';

const createMockStore = (
  enterpriseConfig?: unknown,
  testMode?: boolean,
): SqliteStore => ({
  get: (key: string) => {
    if (key === 'enterprise_config') return enterpriseConfig;
    if (key === 'app_config' && testMode !== undefined) return { app: { testMode } };
    return undefined;
  },
}) as unknown as SqliteStore;

describe('self-hosted endpoints', () => {
  afterEach(() => {
    delete process.env.LOBSTER_SERVER_BASE_URL;
    electronState.isPackaged = false;
    refreshEndpointsTestMode(createMockStore(undefined, false));
    refreshEnterpriseEndpoints(createMockStore(undefined, false));
  });

  test('requires explicit enterprise server configuration', () => {
    expect(() => getServerApiBaseUrl()).toThrow('Enterprise server is not configured');
  });

  test('uses the configured enterprise server and catalog URLs', () => {
    electronState.isPackaged = true;
    refreshEnterpriseEndpoints(createMockStore({
      server: { baseUrl: 'https://cogwork.corp.example.com' },
      catalogs: { mcp: 'https://catalog.corp.example.com/mcp.json' },
    }));

    expect(getServerApiBaseUrl()).toBe('https://cogwork.corp.example.com');
    expect(getMcpMarketplaceUrl()).toBe('https://catalog.corp.example.com/mcp.json');
  });

  test('derives catalog defaults from the configured enterprise server', () => {
    electronState.isPackaged = true;
    refreshEnterpriseEndpoints(createMockStore({
      server: { baseUrl: 'https://cogwork.corp.example.com/' },
    }));
    expect(getMcpMarketplaceUrl()).toBe('https://cogwork.corp.example.com/catalog/mcp');
  });

  test('allows the enterprise expert catalog origin in expert asset validation', () => {
    const enterpriseStore = createMockStore({
      catalogs: {
        experts: 'https://catalog.corp.example.com/catalog/experts/manifest.json',
      },
    });
    refreshEnterpriseEndpoints(enterpriseStore);
    expect(isExpertAssetUrl('https://catalog.corp.example.com/catalog/experts/catalog.json')).toBe(true);

    refreshEnterpriseEndpoints(createMockStore(undefined, false));
    expect(isExpertAssetUrl('https://catalog.corp.example.com/catalog/experts/catalog.json')).toBe(false);
  });
});

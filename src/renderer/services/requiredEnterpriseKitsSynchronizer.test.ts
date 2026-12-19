import { beforeEach, describe, expect, test, vi } from 'vitest';

import type { InstalledKit, MarketplaceKit } from '../types/kit';

const kitMocks = vi.hoisted(() => ({
  fetchMarketplaceCatalog: vi.fn(),
  getInstalledKits: vi.fn(),
  installKit: vi.fn(),
}));

vi.mock('./kit', () => ({ kitService: kitMocks }));

import {
  resetRequiredEnterpriseKitSynchronizerForTest,
  synchronizeRequiredEnterpriseKits,
} from './requiredEnterpriseKitsSynchronizer';

const requiredKit: MarketplaceKit = {
  id: 'required-kit',
  name: 'Required Kit',
  description: 'Required Kit',
  version: '2.0.0',
  installationPolicy: 'required',
  skills: {
    bundle: 'https://downloads.example.test/required-kit.zip',
    list: [{ id: 'required-skill', name: 'Required Skill' }],
  },
};

describe('required enterprise kit synchronizer', () => {
  beforeEach(() => {
    resetRequiredEnterpriseKitSynchronizerForTest();
    kitMocks.fetchMarketplaceCatalog.mockReset();
    kitMocks.getInstalledKits.mockReset();
    kitMocks.installKit.mockReset();
  });

  test('installs a missing required kit and refreshes the installed map', async () => {
    let installed: Record<string, InstalledKit> = {};
    kitMocks.fetchMarketplaceCatalog.mockResolvedValue({
      kits: [requiredKit],
      error: null,
    });
    kitMocks.getInstalledKits.mockImplementation(async () => installed);
    kitMocks.installKit.mockImplementation(async () => {
      installed = {
        'required-kit': {
          id: 'required-kit',
          version: '2.0.0',
          installedAt: 1,
          skills: { skillIds: ['required-skill'] },
          mcpServers: [],
          connectors: [],
        },
      };
      return { success: true };
    });

    const result = await synchronizeRequiredEnterpriseKits('enterprise:member');

    expect(result.changed).toBe(true);
    expect(result.installedKits?.['required-kit'].version).toBe('2.0.0');
    expect(kitMocks.installKit).toHaveBeenCalledOnce();
    expect(kitMocks.installKit).toHaveBeenCalledWith(requiredKit);
  });

  test('does nothing when enterprise installation is disabled', async () => {
    const result = await synchronizeRequiredEnterpriseKits('enterprise:member', {
      installDisabled: true,
    });
    expect(result).toEqual({ changed: false, installedKits: null });
    expect(kitMocks.fetchMarketplaceCatalog).not.toHaveBeenCalled();
    expect(kitMocks.installKit).not.toHaveBeenCalled();
  });
});

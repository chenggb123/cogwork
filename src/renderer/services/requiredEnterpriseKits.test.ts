import { describe, expect, test } from 'vitest';

import type { InstalledKit, MarketplaceKit } from '../types/kit';
import {
  findRequiredEnterpriseKitActions,
  isRequiredEnterpriseKit,
  RequiredKitActionType,
} from './requiredEnterpriseKits';

const marketplaceKit = (
  id: string,
  installationPolicy: MarketplaceKit['installationPolicy'],
  version = '2.0.0',
): MarketplaceKit => ({
  id,
  name: id,
  description: id,
  version,
  installationPolicy,
  skills: {
    bundle: `https://downloads.example.test/${id}.zip`,
    list: [{ id: `${id}-skill`, name: `${id}-skill` }],
  },
});

const installedKit = (id: string, version: string): InstalledKit => ({
  id,
  version,
  installedAt: 1,
  skills: { skillIds: [`${id}-skill`] },
  mcpServers: [],
  connectors: [],
});

describe('required enterprise kits', () => {
  test('plans installation and update only for required kits', () => {
    const marketplace = [
      marketplaceKit('required-new', 'required'),
      marketplaceKit('required-update', 'required'),
      marketplaceKit('optional-new', 'optional'),
    ];
    const installed = {
      'required-update': installedKit('required-update', '1.0.0'),
      'optional-new': installedKit('optional-new', '1.0.0'),
    };

    expect(findRequiredEnterpriseKitActions(marketplace, installed)).toEqual([
      {
        key: 'required-new:2.0.0:install',
        action: RequiredKitActionType.Install,
        kit: marketplace[0],
      },
      {
        key: 'required-update:2.0.0:update:1.0.0',
        action: RequiredKitActionType.Update,
        kit: marketplace[1],
      },
    ]);
  });

  test('treats current required kits as satisfied and ignores kits without bundles', () => {
    const marketplace = [
      marketplaceKit('current', 'required', '2.0.0'),
      { ...marketplaceKit('missing-bundle', 'required'), skills: undefined },
    ];
    expect(findRequiredEnterpriseKitActions(marketplace, {
      current: installedKit('current', '2.0.0'),
    })).toEqual([]);
    expect(isRequiredEnterpriseKit(marketplace[0])).toBe(true);
    expect(isRequiredEnterpriseKit(marketplaceKit('optional', 'optional'))).toBe(false);
  });
});

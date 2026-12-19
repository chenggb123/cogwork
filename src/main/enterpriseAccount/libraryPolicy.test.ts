import { describe, expect, test } from 'vitest';

import type { SqliteStore } from '../sqliteStore';
import { persistEnterpriseAccountContext } from './context';
import {
  getEnterpriseLibraryPolicy,
  isEnterpriseLibraryAutoCollectAllowed,
} from './libraryPolicy';

const createStore = (): SqliteStore => {
  const values = new Map<string, unknown>();
  return {
    get: (key: string) => values.get(key),
    set: (key: string, value: unknown) => values.set(key, value),
    delete: (key: string) => values.delete(key),
  } as unknown as SqliteStore;
};

const context = (libraryPolicy?: {
  autoCollectEnabled: boolean;
  manualAddEnabled: boolean;
  cloudFilesEnabled: boolean;
}) => ({
  accountMode: 'enterprise' as const,
  enterpriseId: 1001,
  memberId: 2001,
  enterpriseName: 'Example Enterprise',
  role: 'member' as const,
  permissions: {
    manageEnterprise: false,
    adjustMemberQuota: false,
    rechargeEnterprise: false,
  },
  memberQuota: { limit: 100, used: 10, remaining: 90 },
  enterprisePool: { total: 1000, used: 100, remaining: 900 },
  quotaStatus: { available: true, reason: null, errorCode: null },
  ...(libraryPolicy ? { clientPolicy: { libraryPolicy } } : {}),
});

describe('persisted enterprise library policy', () => {
  test('defaults to enabled when no organization policy is present', () => {
    const store = createStore();
    expect(getEnterpriseLibraryPolicy(store)).toEqual({
      autoCollectEnabled: true,
      manualAddEnabled: true,
      cloudFilesEnabled: true,
    });
    expect(isEnterpriseLibraryAutoCollectAllowed(store)).toBe(true);
  });

  test('returns persisted switches and gates automatic collection', () => {
    const store = createStore();
    persistEnterpriseAccountContext(store, context({
      autoCollectEnabled: false,
      manualAddEnabled: false,
      cloudFilesEnabled: false,
    }));
    expect(getEnterpriseLibraryPolicy(store)).toEqual({
      autoCollectEnabled: false,
      manualAddEnabled: false,
      cloudFilesEnabled: false,
    });
    expect(isEnterpriseLibraryAutoCollectAllowed(store)).toBe(false);
  });
});

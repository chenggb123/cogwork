import { describe, expect, test } from 'vitest';

import {
  DEFAULT_ENTERPRISE_LIBRARY_POLICY,
  normalizeEnterpriseLibraryPolicy,
} from './libraryPolicy';

describe('enterprise library policy normalization', () => {
  test('returns undefined for missing or malformed policy objects', () => {
    expect(normalizeEnterpriseLibraryPolicy(undefined)).toBeUndefined();
    expect(normalizeEnterpriseLibraryPolicy(null)).toBeUndefined();
    expect(normalizeEnterpriseLibraryPolicy('disabled')).toBeUndefined();
    expect(normalizeEnterpriseLibraryPolicy([])).toBeUndefined();
  });

  test('keeps explicit booleans and safely defaults malformed fields to enabled', () => {
    expect(normalizeEnterpriseLibraryPolicy({
      autoCollectEnabled: false,
      manualAddEnabled: false,
      cloudFilesEnabled: false,
    })).toEqual({
      autoCollectEnabled: false,
      manualAddEnabled: false,
      cloudFilesEnabled: false,
    });
    expect(normalizeEnterpriseLibraryPolicy({
      autoCollectEnabled: 'false',
      manualAddEnabled: true,
      cloudFilesEnabled: null,
    })).toEqual({
      autoCollectEnabled: true,
      manualAddEnabled: true,
      cloudFilesEnabled: true,
    });
    expect(DEFAULT_ENTERPRISE_LIBRARY_POLICY).toEqual({
      autoCollectEnabled: true,
      manualAddEnabled: true,
      cloudFilesEnabled: true,
    });
  });
});

import {
  DEFAULT_ENTERPRISE_LIBRARY_POLICY,
  type EnterpriseLibraryPolicy,
} from '../../shared/enterpriseAccount/libraryPolicy';
import type { SqliteStore } from '../sqliteStore';
import { getPersistedEnterpriseAccountContext } from './context';

export const getEnterpriseLibraryPolicy = (
  store: SqliteStore,
): EnterpriseLibraryPolicy => (
  getPersistedEnterpriseAccountContext(store)?.clientPolicy?.libraryPolicy
  ?? DEFAULT_ENTERPRISE_LIBRARY_POLICY
);

export const isEnterpriseLibraryAutoCollectAllowed = (store: SqliteStore): boolean => (
  getEnterpriseLibraryPolicy(store).autoCollectEnabled
);

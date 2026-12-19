import {
  EnterpriseClientFeature,
} from '../../shared/enterpriseAccount/clientPolicy';
import type { SqliteStore } from '../sqliteStore';
import { getPersistedEnterpriseAccountContext } from './context';

const ENTERPRISE_MANAGED_DEFAULTS: Partial<Record<EnterpriseClientFeature, boolean>> = {
  highRiskSkillInstall: false,
  customModelManagement: false,
  customMcpManagement: false,
  dshPlugins: true,
  customDshPluginManagement: false,
};

export const isEnterpriseClientFeatureAllowed = (
  store: SqliteStore,
  feature: EnterpriseClientFeature,
): boolean => {
  const context = getPersistedEnterpriseAccountContext(store);
  const explicit = context?.clientPolicy?.features?.[feature];
  if (explicit !== undefined) return explicit !== false;
  if (context?.accountMode === 'enterprise') return ENTERPRISE_MANAGED_DEFAULTS[feature] ?? true;
  return true;
};

export const isDynamicPluginInstallAllowed = (store: SqliteStore): boolean => (
  isEnterpriseClientFeatureAllowed(store, EnterpriseClientFeature.DshPlugins)
  && isEnterpriseClientFeatureAllowed(store, EnterpriseClientFeature.CustomDshPluginManagement)
);

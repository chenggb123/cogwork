import { describe, expect, test } from 'vitest';

import { EnterpriseClientFeature } from '../../shared/enterpriseAccount/clientPolicy';
import type { SqliteStore } from '../sqliteStore';
import {
  isDynamicPluginInstallAllowed,
  isEnterpriseClientFeatureAllowed,
} from './clientFeaturePolicy';
import { persistEnterpriseAccountContext } from './context';

const createStore = (): SqliteStore => {
  const values = new Map<string, unknown>();
  return {
    get: (key: string) => values.get(key),
    set: (key: string, value: unknown) => {
      values.set(key, value);
    },
    delete: (key: string) => {
      values.delete(key);
    },
  } as unknown as SqliteStore;
};

const context = (
  skillInstall?: boolean,
  browserControl?: boolean,
  computerUse?: boolean,
  customModelManagement?: boolean,
  pluginInstall?: boolean,
  cloudSharing?: boolean,
  fullAccess?: boolean,
  imChannels?: boolean,
  imWeixin?: boolean,
  imWecom?: boolean,
  imQq?: boolean,
  imDingtalk?: boolean,
  imFeishu?: boolean,
) => ({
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
  ...(skillInstall === undefined
    && browserControl === undefined
    && computerUse === undefined
    && customModelManagement === undefined
    && pluginInstall === undefined
    && cloudSharing === undefined
    && fullAccess === undefined
    && imChannels === undefined
    && imWeixin === undefined
    && imWecom === undefined
    && imQq === undefined
    && imDingtalk === undefined
    && imFeishu === undefined
    ? {}
    : {
      clientPolicy: {
        features: {
          ...(skillInstall === undefined ? {} : { skillInstall }),
          ...(browserControl === undefined ? {} : { browserControl }),
          ...(computerUse === undefined ? {} : { computerUse }),
          ...(customModelManagement === undefined ? {} : { customModelManagement }),
          ...(cloudSharing === undefined ? {} : { cloudSharing }),
          ...(fullAccess === undefined ? {} : { fullAccess }),
          ...(imChannels === undefined ? {} : { imChannels }),
          ...(imWeixin === undefined ? {} : { imWeixin }),
          ...(imWecom === undefined ? {} : { imWecom }),
          ...(imQq === undefined ? {} : { imQq }),
          ...(imDingtalk === undefined ? {} : { imDingtalk }),
          ...(imFeishu === undefined ? {} : { imFeishu }),
        },
      },
    }),
});

describe('enterprise client feature policy', () => {
  test('follows the DSH plugin enterprise policy for plugin management', () => {
    const store = createStore();
    expect(isDynamicPluginInstallAllowed(store)).toBe(true);
    persistEnterpriseAccountContext(store, context());
    expect(isDynamicPluginInstallAllowed(store)).toBe(false);
    persistEnterpriseAccountContext(store, {
      ...context(),
      clientPolicy: { features: { customDshPluginManagement: true } },
    });
    expect(isDynamicPluginInstallAllowed(store)).toBe(true);
    persistEnterpriseAccountContext(store, {
      ...context(),
      clientPolicy: { features: { dshPlugins: false, customDshPluginManagement: true } },
    });
    expect(isDynamicPluginInstallAllowed(store)).toBe(false);
    persistEnterpriseAccountContext(store, {
      ...context(),
      clientPolicy: { features: { dshPlugins: true, customDshPluginManagement: true } },
    });
    expect(isDynamicPluginInstallAllowed(store)).toBe(true);
  });

  test('applies enterprise managed defaults when the server omits a feature', () => {
    const store = createStore();

    persistEnterpriseAccountContext(store, context());

    expect(isEnterpriseClientFeatureAllowed(
      store,
      EnterpriseClientFeature.CustomModelManagement,
    )).toBe(false);
    expect(isEnterpriseClientFeatureAllowed(
      store,
      EnterpriseClientFeature.CustomMcpManagement,
    )).toBe(false);
    expect(isEnterpriseClientFeatureAllowed(
      store,
      EnterpriseClientFeature.HighRiskSkillInstall,
    )).toBe(false);
    expect(isEnterpriseClientFeatureAllowed(
      store,
      EnterpriseClientFeature.DshPlugins,
    )).toBe(true);
    expect(isEnterpriseClientFeatureAllowed(
      store,
      EnterpriseClientFeature.SkillInstall,
    )).toBe(true);

    persistEnterpriseAccountContext(store, {
      ...context(),
      clientPolicy: {
        features: {
          customModelManagement: true,
          dshPlugins: false,
        },
      },
    });
    expect(isEnterpriseClientFeatureAllowed(
      store,
      EnterpriseClientFeature.CustomModelManagement,
    )).toBe(true);
    expect(isEnterpriseClientFeatureAllowed(
      store,
      EnterpriseClientFeature.DshPlugins,
    )).toBe(false);
  });

  test('defaults to allowed and denies only when the persisted policy explicitly disables it', () => {
    const store = createStore();
    expect(isEnterpriseClientFeatureAllowed(store, EnterpriseClientFeature.SkillInstall)).toBe(true);

    persistEnterpriseAccountContext(store, context(true));
    expect(isEnterpriseClientFeatureAllowed(store, EnterpriseClientFeature.SkillInstall)).toBe(true);

    persistEnterpriseAccountContext(store, context(false));
    expect(isEnterpriseClientFeatureAllowed(store, EnterpriseClientFeature.SkillInstall)).toBe(false);
    expect(isEnterpriseClientFeatureAllowed(store, EnterpriseClientFeature.BrowserControl)).toBe(true);

    persistEnterpriseAccountContext(store, context(true, false));
    expect(isEnterpriseClientFeatureAllowed(store, EnterpriseClientFeature.SkillInstall)).toBe(true);
    expect(isEnterpriseClientFeatureAllowed(store, EnterpriseClientFeature.BrowserControl)).toBe(false);
    expect(isEnterpriseClientFeatureAllowed(store, EnterpriseClientFeature.ComputerUse)).toBe(true);

    persistEnterpriseAccountContext(store, context(true, true, false));
    expect(isEnterpriseClientFeatureAllowed(store, EnterpriseClientFeature.ComputerUse)).toBe(false);

    persistEnterpriseAccountContext(store, context(true, true, true, false));
    expect(isEnterpriseClientFeatureAllowed(
      store,
      EnterpriseClientFeature.CustomModelManagement,
    )).toBe(false);
    persistEnterpriseAccountContext(store, {
      ...context(),
      clientPolicy: { features: { customMcpManagement: false } },
    });
    expect(isEnterpriseClientFeatureAllowed(
      store,
      EnterpriseClientFeature.CustomMcpManagement,
    )).toBe(false);
    persistEnterpriseAccountContext(store, {
      ...context(),
      clientPolicy: { features: { customSkillManagement: false } },
    });
    expect(isEnterpriseClientFeatureAllowed(
      store,
      EnterpriseClientFeature.CustomSkillManagement,
    )).toBe(false);
    persistEnterpriseAccountContext(store, {
      ...context(),
      clientPolicy: { features: { terminalExecution: false } },
    });
    expect(isEnterpriseClientFeatureAllowed(
      store,
      EnterpriseClientFeature.TerminalExecution,
    )).toBe(false);
    persistEnterpriseAccountContext(store, {
      ...context(),
      clientPolicy: {
        features: {
          nodeExecution: false,
          pythonExecution: false,
        },
      },
    });
    expect(isEnterpriseClientFeatureAllowed(
      store,
      EnterpriseClientFeature.NodeExecution,
    )).toBe(false);
    expect(isEnterpriseClientFeatureAllowed(
      store,
      EnterpriseClientFeature.PythonExecution,
    )).toBe(false);

    persistEnterpriseAccountContext(store, context(true, true, true, true, true, false));
    expect(isEnterpriseClientFeatureAllowed(
      store,
      EnterpriseClientFeature.CloudSharing,
    )).toBe(false);
    persistEnterpriseAccountContext(store, {
      ...context(),
      clientPolicy: {
        features: {
          cloudSharingFiles: false,
          cloudSharingVideos: false,
          cloudSharingSites: false,
          cloudSharingPublicAccess: false,
        },
      },
    });
    expect(isEnterpriseClientFeatureAllowed(
      store,
      EnterpriseClientFeature.CloudSharingFiles,
    )).toBe(false);
    expect(isEnterpriseClientFeatureAllowed(
      store,
      EnterpriseClientFeature.CloudSharingVideos,
    )).toBe(false);
    expect(isEnterpriseClientFeatureAllowed(
      store,
      EnterpriseClientFeature.CloudSharingSites,
    )).toBe(false);
    expect(isEnterpriseClientFeatureAllowed(
      store,
      EnterpriseClientFeature.CloudSharingPublicAccess,
    )).toBe(false);
    persistEnterpriseAccountContext(
      store,
      context(true, true, true, true, true, true, false),
    );
    expect(isEnterpriseClientFeatureAllowed(
      store,
      EnterpriseClientFeature.FullAccess,
    )).toBe(false);
    persistEnterpriseAccountContext(
      store,
      context(true, true, true, true, true, true, true, false),
    );
    expect(isEnterpriseClientFeatureAllowed(
      store,
      EnterpriseClientFeature.ImChannels,
    )).toBe(false);
    persistEnterpriseAccountContext(
      store,
      context(true, true, true, true, true, true, true, true, true, true, true, true, false),
    );
    expect(isEnterpriseClientFeatureAllowed(
      store,
      EnterpriseClientFeature.ImFeishu,
    )).toBe(false);
    expect(isEnterpriseClientFeatureAllowed(
      store,
      EnterpriseClientFeature.ImWeixin,
    )).toBe(true);
  });
});

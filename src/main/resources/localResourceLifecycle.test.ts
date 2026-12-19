import Database from 'better-sqlite3';
import { afterEach, describe, expect, test } from 'vitest';

import {
  LocalResourceKind,
  LocalResourceOrigin,
  LocalResourceSecurityStatus,
  LocalResourceStatus,
} from '../../shared/resources/localInstances';
import type { SqliteStore } from '../sqliteStore';
import {
  applyCatalogPolicies,
  compareClientVersions,
  evaluateCatalogInstallPolicy,
  markAgentLocallyModified,
  recordAgentDeleted,
  recordConnectorDeleted,
  recordConnectorServer,
  recordInstalledSkills,
  recordPresetAgentInstalled,
} from './localResourceLifecycle';
import { LocalResourceStore } from './localResourceStore';

let database: Database.Database | null = null;

afterEach(() => {
  database?.close();
  database = null;
});

const createStore = (): LocalResourceStore => {
  database = new Database(':memory:');
  const sqliteStore = {
    getDatabase: () => database,
  } as unknown as SqliteStore;
  return new LocalResourceStore(sqliteStore);
};

describe('local resource lifecycle recording', () => {
  test('records enterprise and personal skills with their install path', () => {
    const store = createStore();
    const skills = [
      {
        id: 'enterprise-skill',
        version: '1.2.0',
        skillPath: '/userData/SKILLs/enterprise-skill/SKILL.md',
        isBuiltIn: false,
      },
      {
        id: 'personal-skill',
        skillPath: '/userData/SKILLs/personal-skill/SKILL.md',
        isBuiltIn: false,
      },
      {
        id: 'bundled-skill',
        version: '1.0.0',
        skillPath: '/app/SKILLs/bundled-skill/SKILL.md',
        isBuiltIn: true,
      },
    ];
    recordInstalledSkills(store, skills, ['enterprise-skill', 'bundled-skill'], { enterprise: true });
    recordInstalledSkills(store, skills, ['personal-skill'], { enterprise: false });

    expect(store.get(LocalResourceKind.Skill, 'enterprise-skill')).toMatchObject({
      origin: LocalResourceOrigin.Store,
      templateId: 'enterprise-skill',
      baseStoreVersion: '1.2.0',
      installedVersion: '1.2.0',
      installPath: '/userData/SKILLs/enterprise-skill',
    });
    expect(store.get(LocalResourceKind.Skill, 'personal-skill')).toMatchObject({
      origin: LocalResourceOrigin.Personal,
      templateId: '',
      installedVersion: '0.0.0',
    });
    expect(store.get(LocalResourceKind.Skill, 'bundled-skill')).toBeNull();
  });

  test('copy-on-write forks a modified store skill into a personal skill', () => {
    const store = createStore();
    const skills = [{
      id: 'store-skill',
      version: '2.0.0',
      skillPath: '/userData/SKILLs/store-skill/SKILL.md',
      isBuiltIn: false,
    }];
    recordInstalledSkills(store, skills, ['store-skill'], {
      enterprise: true,
      contentHash: 'store-hash',
      securityStatus: LocalResourceSecurityStatus.Safe,
    });

    recordInstalledSkills(store, [{
      ...skills[0],
      version: '2.0.0+local.1',
    }], ['store-skill'], {
      enterprise: false,
      contentHash: 'personal-hash',
      securityStatus: LocalResourceSecurityStatus.Pending,
    });

    expect(store.get(LocalResourceKind.Skill, 'store-skill')).toMatchObject({
      origin: LocalResourceOrigin.Personal,
      forkedFromStoreId: 'store-skill',
      baseStoreVersion: '2.0.0',
      contentHash: 'personal-hash',
      localModified: true,
      localRevision: 2,
      securityStatus: LocalResourceSecurityStatus.Pending,
    });

    recordInstalledSkills(store, [{
      ...skills[0],
      version: '2.1.0',
    }], ['store-skill'], {
      enterprise: true,
      contentHash: 'store-hash-2.1.0',
      securityStatus: LocalResourceSecurityStatus.Safe,
    });
    expect(store.get(LocalResourceKind.Skill, 'store-skill')).toMatchObject({
      origin: LocalResourceOrigin.Store,
      forkedFromStoreId: '',
      baseStoreVersion: '2.1.0',
      installedVersion: '2.1.0',
      contentHash: 'store-hash-2.1.0',
      localModified: false,
      securityStatus: LocalResourceSecurityStatus.Safe,
    });
  });

  test('records connectors and local agents, including modifications and removals', () => {
    const store = createStore();
    recordConnectorServer(store, {
      id: 'conn-wecom',
      registryId: 'connector-wecom',
      isBuiltIn: false,
      auth: 'api_key',
      launchResolution: {
        resolvedVersion: '1.3.4',
        installDir: '/userData/cli/wecom',
      },
    });
    expect(store.get(LocalResourceKind.Connector, 'conn-wecom')).toMatchObject({
      templateId: 'connector-wecom',
      installedVersion: '1.3.4',
      installPath: '/userData/cli/wecom',
      authMode: 'api_key',
      credentialOwner: 'member',
      credentialRef: 'local:connector:conn-wecom',
      gatewayConnectionId: '',
    });
    recordConnectorDeleted(store, 'conn-wecom');
    expect(store.get(LocalResourceKind.Connector, 'conn-wecom')).toBeNull();

    recordPresetAgentInstalled(store, {
      agentId: 'agent-writer',
      presetId: 'expert-writer',
      version: '2.1.0',
      installPath: '/userData/workspaces/agent-writer',
    });
    expect(store.get(LocalResourceKind.Agent, 'agent-writer')).toMatchObject({
      templateId: 'expert-writer',
      installedVersion: '2.1.0',
    });
    markAgentLocallyModified(store, 'agent-writer', '/userData/workspaces/agent-writer');
    expect(store.get(LocalResourceKind.Agent, 'agent-writer')).toMatchObject({
      localModified: true,
      status: LocalResourceStatus.Installed,
      localRevision: 2,
    });
    recordAgentDeleted(store, 'agent-writer');
    expect(store.get(LocalResourceKind.Agent, 'agent-writer')).toBeNull();
  });

  test('applies catalog version policies to local instances and preset agents', () => {
    const store = createStore();
    recordInstalledSkills(store, [{
      id: 'review',
      version: '1.0.0',
      skillPath: '/userData/SKILLs/review/SKILL.md',
      isBuiltIn: false,
    }], ['review'], { enterprise: true });
    applyCatalogPolicies(store, LocalResourceKind.Skill, [{
      id: 'review',
      version: '1.1.0',
      minClientVersion: '1.4.0',
      blockedVersions: ['0.9.0'],
      allowLocalModify: false,
    }]);
    expect(store.get(LocalResourceKind.Skill, 'review')).toMatchObject({
      installedVersion: '1.0.0',
      availableVersion: '1.1.0',
      minClientVersion: '1.4.0',
      allowLocalModify: false,
      status: LocalResourceStatus.UpdateAvailable,
    });

    applyCatalogPolicies(store, LocalResourceKind.Skill, [{
      id: 'review',
      version: '1.0.0',
      minClientVersion: null,
      blockedVersions: ['1.0.0'],
    }]);
    expect(store.get(LocalResourceKind.Skill, 'review')).toMatchObject({
      status: LocalResourceStatus.Blocked,
      minClientVersion: '',
      blockedVersions: ['1.0.0'],
    });

    recordPresetAgentInstalled(store, {
      agentId: 'agent-local-id',
      presetId: 'expert-preset-id',
      version: '1.0.0',
      installPath: '/userData/workspaces/agent-local-id',
    });
    applyCatalogPolicies(store, LocalResourceKind.Agent, [{
      id: 'expert-preset-id',
      version: '1.2.0',
    }]);
    expect(store.get(LocalResourceKind.Agent, 'agent-local-id')).toMatchObject({
      templateId: 'expert-preset-id',
      availableVersion: '1.2.0',
      status: LocalResourceStatus.UpdateAvailable,
    });
  });

  test('evaluates blocked versions and minimum client versions', () => {
    expect(compareClientVersions('1.10.0', '1.9.9')).toBe(1);
    expect(compareClientVersions('v1.4.0', '1.4.0')).toBe(0);
    expect(compareClientVersions('1.3.9', '1.4.0')).toBe(-1);

    expect(evaluateCatalogInstallPolicy({
      id: 'skill-a',
      version: '1.0.0',
      blockedVersions: ['1.0.0'],
    }, '1.0.0', '2.0.0')).toEqual({ allowed: false, reason: 'blocked' });

    expect(evaluateCatalogInstallPolicy({
      id: 'skill-a',
      version: '1.0.0',
      minClientVersion: '1.4.0',
    }, '1.0.0', '1.3.0')).toEqual({ allowed: false, reason: 'min_client_version' });

    expect(evaluateCatalogInstallPolicy({
      id: 'skill-a',
      version: '1.0.0',
      minClientVersion: '1.4.0',
      blockedVersions: ['0.9.0'],
    }, '1.0.0', '1.4.0')).toEqual({ allowed: true });
  });

  test('routes connector credentials between local storage and the enterprise gateway', () => {
    const store = createStore();
    recordConnectorServer(store, {
      id: 'conn-gateway',
      registryId: 'connector-gateway',
      isBuiltIn: false,
      auth: 'none',
    });
    expect(store.get(LocalResourceKind.Connector, 'conn-gateway')).toMatchObject({
      credentialOwner: 'member',
      credentialRef: 'local:connector:conn-gateway',
      gatewayConnectionId: '',
    });

    applyCatalogPolicies(store, LocalResourceKind.Connector, [{
      id: 'connector-gateway',
      version: '1.0.0',
      credentialOwner: 'enterprise',
    }]);
    expect(store.get(LocalResourceKind.Connector, 'conn-gateway')).toMatchObject({
      credentialOwner: 'enterprise',
      credentialRef: '',
      gatewayConnectionId: 'gateway:conn-gateway',
    });

    applyCatalogPolicies(store, LocalResourceKind.Connector, [{
      id: 'connector-gateway',
      version: '1.0.0',
      credentialOwner: 'member',
    }]);
    expect(store.get(LocalResourceKind.Connector, 'conn-gateway')).toMatchObject({
      credentialOwner: 'member',
      credentialRef: 'local:connector:conn-gateway',
      gatewayConnectionId: '',
    });
  });
});

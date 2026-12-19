import Database from 'better-sqlite3';
import { afterEach, describe, expect, test } from 'vitest';

import {
  LocalCredentialOwner,
  LocalResourceKind,
  LocalResourceOrigin,
  LocalResourceSecurityStatus,
  LocalResourceStatus,
} from '../../shared/resources/localInstances';
import type { SqliteStore } from '../sqliteStore';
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

describe('LocalResourceStore', () => {
  test('registers and updates an installed local version', () => {
    const store = createStore();
    const first = store.registerInstalled({
      kind: LocalResourceKind.Skill,
      id: 'code-review',
      templateId: 'skill-code-review',
      templateVersion: '1.0.0',
      installedVersion: '1.0.0',
      contentHash: 'hash-v1',
      installPath: '/skills/code-review/v1',
    });
    expect(first).toMatchObject({
      kind: LocalResourceKind.Skill,
      id: 'code-review',
      installedVersion: '1.0.0',
      localRevision: 1,
      localModified: false,
      status: LocalResourceStatus.Installed,
      credentialOwner: LocalCredentialOwner.Member,
    });
    expect(store.list(LocalResourceKind.Skill)).toHaveLength(1);
    expect(store.get(LocalResourceKind.Connector, 'code-review')).toBeNull();

    const updated = store.registerInstalled({
      kind: LocalResourceKind.Skill,
      id: 'code-review',
      templateId: 'skill-code-review',
      templateVersion: '1.1.0',
      installedVersion: '1.1.0',
      contentHash: 'hash-v2',
      installPath: '/skills/code-review/v2',
    });
    expect(updated).toMatchObject({
      installedVersion: '1.1.0',
      localRevision: 2,
    });
  });

  test('remote policy marks updates and blocked versions without clobbering local edits', () => {
    const store = createStore();
    store.registerInstalled({
      kind: LocalResourceKind.Agent,
      id: 'agent-writer',
      templateId: 'expert-writer',
      templateVersion: '1.0.0',
      installedVersion: '1.0.0',
      installPath: '/agents/writer',
    });
    const modified = store.markLocalModified(LocalResourceKind.Agent, 'agent-writer');
    expect(modified).toMatchObject({ localModified: true, localRevision: 2 });

    const updateAvailable = store.applyRemotePolicy(
      LocalResourceKind.Agent,
      'agent-writer',
      {
        templateId: 'expert-writer',
        templateVersion: '1.2.0',
        minClientVersion: '1.5.0',
        allowLocalModify: false,
      },
    );
    expect(updateAvailable).toMatchObject({
      availableVersion: '1.2.0',
      minClientVersion: '1.5.0',
      allowLocalModify: false,
      status: LocalResourceStatus.UpdateAvailable,
      localModified: true,
    });

    expect(() => store.markUpdateApplied(
      LocalResourceKind.Agent,
      'agent-writer',
      { version: '1.2.0' },
    )).toThrow(/local modifications/u);

    const applied = store.markUpdateApplied(
      LocalResourceKind.Agent,
      'agent-writer',
      { version: '1.2.0', clearLocalModification: true },
    );
    expect(applied).toMatchObject({
      installedVersion: '1.2.0',
      localModified: false,
      status: LocalResourceStatus.Installed,
    });

    const blocked = store.applyRemotePolicy(
      LocalResourceKind.Agent,
      'agent-writer',
      {
        templateId: 'expert-writer',
        templateVersion: '1.2.0',
        blockedVersions: ['1.2.0'],
      },
    );
    expect(blocked).toMatchObject({
      status: LocalResourceStatus.Blocked,
      blockedVersions: ['1.2.0'],
    });
  });

  test('personal connectors default to member-owned local credentials', () => {
    const store = createStore();
    const personal = store.registerInstalled({
      kind: LocalResourceKind.Connector,
      id: 'my-local-mcp',
      installedVersion: '0.1.0',
      installPath: '/mcp/my-local-mcp',
      authMode: 'oauth2',
      credentialRef: 'local-keychain:my-local-mcp',
      credentialOwner: LocalCredentialOwner.Member,
    });
    expect(personal).toMatchObject({
      credentialOwner: LocalCredentialOwner.Member,
      credentialRef: 'local-keychain:my-local-mcp',
      gatewayConnectionId: '',
    });

    const enterprise = store.registerInstalled({
      kind: LocalResourceKind.Connector,
      id: 'github-enterprise',
      templateId: 'connector-github',
      templateVersion: '2.0.0',
      installedVersion: '2.0.0',
      installPath: '/mcp/github',
    });
    const governed = store.applyRemotePolicy(
      LocalResourceKind.Connector,
      enterprise.id,
      {
        templateId: 'connector-github',
        templateVersion: '2.0.0',
        credentialOwner: LocalCredentialOwner.Enterprise,
      },
    );
    expect(governed?.credentialOwner).toBe(LocalCredentialOwner.Enterprise);

    expect(store.setEnabled(LocalResourceKind.Connector, 'my-local-mcp', false)?.enabled).toBe(false);
    expect(store.remove(LocalResourceKind.Connector, 'my-local-mcp')).toBe(true);
    expect(store.get(LocalResourceKind.Connector, 'my-local-mcp')).toBeNull();
  });

  test('tracks skill provenance, copy-on-write fork and security state', () => {
    const store = createStore();
    const installed = store.registerInstalled({
      kind: LocalResourceKind.Skill,
      id: 'store-skill',
      origin: LocalResourceOrigin.Store,
      templateId: 'store-skill',
      templateVersion: '1.2.0',
      installedVersion: '1.2.0',
      contentHash: 'hash-store',
      installPath: '/skills/store-skill',
      securityStatus: LocalResourceSecurityStatus.Safe,
    });
    expect(installed).toMatchObject({
      origin: LocalResourceOrigin.Store,
      baseStoreVersion: '1.2.0',
      forkedFromStoreId: '',
      securityStatus: LocalResourceSecurityStatus.Safe,
    });

    const forked = store.forkStoreSkillToPersonal('store-skill', {
      contentHash: 'hash-personal',
    });
    expect(forked).toMatchObject({
      origin: LocalResourceOrigin.Personal,
      forkedFromStoreId: 'store-skill',
      baseStoreVersion: '1.2.0',
      contentHash: 'hash-personal',
      localModified: true,
      localRevision: 2,
      securityStatus: LocalResourceSecurityStatus.Pending,
    });

    const scanned = store.setSecurityStatus(
      LocalResourceKind.Skill,
      'store-skill',
      LocalResourceSecurityStatus.Warning,
      '{"riskLevel":"medium"}',
    );
    expect(scanned).toMatchObject({
      origin: LocalResourceOrigin.Personal,
      securityStatus: LocalResourceSecurityStatus.Warning,
    });

    const reopened = new LocalResourceStore({
      getDatabase: () => database,
    } as unknown as SqliteStore);
    expect(reopened.get(LocalResourceKind.Skill, 'store-skill')).toMatchObject({
      origin: LocalResourceOrigin.Personal,
      forkedFromStoreId: 'store-skill',
    });
  });
});

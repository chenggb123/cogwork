import { describe, expect, test } from 'vitest';

import {
  type LocalResourceInstance,
  LocalResourceOrigin,
  LocalResourceSecurityStatus,
  LocalResourceStatus,
} from '../../shared/resources/localInstances';
import { localResourceCardBadges, presentLocalResource } from './localResources';

const instance: LocalResourceInstance = {
  kind: 'skill',
  id: 'skill-a',
  origin: LocalResourceOrigin.Personal,
  forkedFromStoreId: '',
  baseStoreVersion: '',
  templateId: 'skill-a',
  templateVersion: '1.0.0',
  installedVersion: '1.0.0',
  availableVersion: '1.1.0',
  localRevision: 2,
  contentHash: 'hash',
  installPath: '/skills/a',
  localModified: true,
  enabled: true,
  status: LocalResourceStatus.UpdateAvailable,
  credentialOwner: 'member',
  authMode: 'none',
  credentialRef: 'local:connector:skill-a',
  gatewayConnectionId: '',
  minClientVersion: '',
  blockedVersions: [],
  allowLocalModify: true,
  securityStatus: LocalResourceSecurityStatus.Unverified,
  lastCheckedAt: null,
  installedAt: 1,
  updatedAt: 2,
};

describe('presentLocalResource', () => {
  test('describes update, local modification and rollback state', () => {
    expect(presentLocalResource({ ...instance })).toEqual({
      status: LocalResourceStatus.UpdateAvailable,
      route: 'local',
      hasUpdate: true,
      requiresLocalModificationDecision: true,
    });
    expect(presentLocalResource({
      ...instance,
      credentialOwner: 'enterprise',
      status: LocalResourceStatus.Installed,
    })).toMatchObject({
      route: 'enterprise',
      hasUpdate: false,
      requiresLocalModificationDecision: false,
    });
  });

  test('builds card badges for updates, local edits and credential routing', () => {
    expect(localResourceCardBadges({ ...instance })).toEqual([
      'origin_personal',
      'update_available',
      'local_modified',
      'route_local',
    ]);
    expect(localResourceCardBadges({
      ...instance,
      localModified: false,
      origin: LocalResourceOrigin.Store,
      status: LocalResourceStatus.Blocked,
      credentialOwner: 'enterprise',
    })).toEqual(['origin_store', 'blocked', 'route_enterprise']);
    expect(localResourceCardBadges({
      ...instance,
      origin: LocalResourceOrigin.Personal,
      forkedFromStoreId: 'skill-a',
      securityStatus: LocalResourceSecurityStatus.Warning,
      localModified: false,
      status: LocalResourceStatus.Installed,
    })).toEqual([
      'origin_personal',
      'forked_store',
      'security_warning',
      'route_local',
    ]);
  });

  test('marks resources whose security scan passed', () => {
    const badges = localResourceCardBadges({
      ...instance,
      origin: LocalResourceOrigin.Store,
      localModified: false,
      status: LocalResourceStatus.Installed,
      securityStatus: LocalResourceSecurityStatus.Safe,
    });

    expect(badges).toContain('security_safe');
  });
});

import {
  type LocalResourceInstance,
  LocalResourceKind,
  LocalResourceOrigin,
  LocalResourceSecurityStatus,
  LocalResourceStatus,
} from '../../shared/resources/localInstances';

export const LocalResourceRoute = {
  Local: 'local',
  Enterprise: 'enterprise',
  Platform: 'platform',
  None: 'none',
} as const;
export type LocalResourceRoute =
  typeof LocalResourceRoute[keyof typeof LocalResourceRoute];

export interface LocalResourcePresentation {
  status: LocalResourceStatus;
  route: LocalResourceRoute;
  hasUpdate: boolean;
  requiresLocalModificationDecision: boolean;
}

export type LocalResourceCardBadge =
  | 'origin_builtin'
  | 'origin_store'
  | 'origin_personal'
  | 'forked_store'
  | 'security_safe'
  | 'security_pending'
  | 'security_warning'
  | 'security_blocked'
  | 'update_available'
  | 'blocked'
  | 'local_modified'
  | 'route_local'
  | 'route_enterprise'
  | 'route_platform';

export const localResourceCardBadges = (
  instance: LocalResourceInstance,
  isBuiltIn = false,
): LocalResourceCardBadge[] => {
  const presentation = presentLocalResource(instance);
  const badges: LocalResourceCardBadge[] = [];
  if (isBuiltIn || instance.origin === LocalResourceOrigin.Builtin) {
    badges.push('origin_builtin');
  } else if (instance.forkedFromStoreId || instance.origin === LocalResourceOrigin.Personal) {
    badges.push('origin_personal');
    if (instance.forkedFromStoreId) badges.push('forked_store');
  } else if (instance.origin === LocalResourceOrigin.Store) {
    badges.push('origin_store');
  }
  if (instance.securityStatus === LocalResourceSecurityStatus.Safe) {
    badges.push('security_safe');
  } else if (instance.securityStatus === LocalResourceSecurityStatus.Pending) {
    badges.push('security_pending');
  } else if (instance.securityStatus === LocalResourceSecurityStatus.Warning) {
    badges.push('security_warning');
  } else if (instance.securityStatus === LocalResourceSecurityStatus.Blocked) {
    badges.push('security_blocked');
  }
  if (presentation.hasUpdate) badges.push('update_available');
  if (presentation.status === LocalResourceStatus.Blocked) badges.push('blocked');
  if (instance.localModified) badges.push('local_modified');
  if (presentation.route === LocalResourceRoute.Enterprise) badges.push('route_enterprise');
  else if (presentation.route === LocalResourceRoute.Platform) badges.push('route_platform');
  else if (presentation.route === LocalResourceRoute.Local) badges.push('route_local');
  return badges;
};

export const presentLocalResource = (
  instance: LocalResourceInstance,
): LocalResourcePresentation => {
  const route = instance.credentialOwner === 'enterprise'
    ? LocalResourceRoute.Enterprise
    : instance.credentialOwner === 'platform'
      ? LocalResourceRoute.Platform
      : instance.credentialOwner === 'none'
        ? LocalResourceRoute.None
        : LocalResourceRoute.Local;
  return {
    status: instance.status,
    route,
    hasUpdate: instance.status === LocalResourceStatus.UpdateAvailable
      && Boolean(instance.availableVersion)
      && instance.availableVersion !== instance.installedVersion,
    requiresLocalModificationDecision: instance.localModified
      && instance.status === LocalResourceStatus.UpdateAvailable,
  };
};

export const listLocalResources = async (
  kind?: LocalResourceKind,
): Promise<LocalResourceInstance[]> => {
  const result = await window.electron.localResources.list(kind);
  if (!result.success) throw new Error(result.error || 'Failed to load local resources');
  return result.instances ?? [];
};

export const findLocalResource = async (
  kind: LocalResourceKind,
  id: string,
): Promise<LocalResourceInstance | null> => (
  (await listLocalResources(kind)).find(instance => instance.id === id) ?? null
);

export const onLocalResourcesChanged = (callback: () => void): (() => void) => (
  window.electron.localResources.onChanged(callback)
);

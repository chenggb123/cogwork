import path from 'node:path';

import {
  type LocalCredentialOwner,
  LocalCredentialOwner as LocalCredentialOwnerValues,
  LocalResourceKind,
  LocalResourceOrigin,
  type LocalResourceSecurityStatus,
} from '../../shared/resources/localInstances';
import type { LocalResourceStore } from './localResourceStore';
import { computeSkillContentHash } from './skillLocalInstanceSync';

export interface LocalSkillLike {
  id: string;
  version?: string;
  skillPath: string;
  isBuiltIn: boolean;
}

export interface LocalConnectorLike {
  id: string;
  url?: string;
  command?: string;
  isBuiltIn: boolean;
  auth?: string;
  registryId?: string;
  launchResolution?: {
    resolvedVersion?: string | null;
    installDir?: string | null;
  };
}

export const recordInstalledSkills = (
  store: LocalResourceStore,
  skills: LocalSkillLike[],
  installedIds: string[],
  options: {
    enterprise: boolean;
    contentHash?: string;
    localModified?: boolean;
    securityStatus?: LocalResourceSecurityStatus;
  },
): void => {
  const byId = new Map(skills.map(skill => [skill.id, skill]));
  for (const id of installedIds) {
    const skill = byId.get(id);
    if (!skill || skill.isBuiltIn) continue;
    const existing = store.get(LocalResourceKind.Skill, id);
    const version = skill.version || existing?.installedVersion || '0.0.0';
    const installPath = path.dirname(skill.skillPath);
    let contentHash = options.contentHash ?? existing?.contentHash ?? '';
    if (!contentHash) {
      try {
        contentHash = computeSkillContentHash(installPath);
      } catch {
        contentHash = '';
      }
    }
    if (!options.enterprise && existing?.origin === LocalResourceOrigin.Store) {
      store.forkStoreSkillToPersonal(id, {
        contentHash,
        securityStatus: options.securityStatus,
      });
      continue;
    }
    store.registerInstalled({
      kind: LocalResourceKind.Skill,
      id,
      origin: options.enterprise
        ? LocalResourceOrigin.Store
        : LocalResourceOrigin.Personal,
      forkedFromStoreId: options.enterprise ? '' : undefined,
      templateId: options.enterprise ? id : (existing?.templateId ?? ''),
      templateVersion: version,
      installedVersion: version,
      baseStoreVersion: options.enterprise ? version : '',
      contentHash,
      installPath,
      localModified: options.localModified ?? false,
      securityStatus: options.securityStatus,
    });
  }
};

export const recordSkillDeleted = (store: LocalResourceStore, id: string): void => {
  store.remove(LocalResourceKind.Skill, id);
};

export const recordSkillEnabled = (
  store: LocalResourceStore,
  id: string,
  enabled: boolean,
): void => {
  if (store.get(LocalResourceKind.Skill, id)) {
    store.setEnabled(LocalResourceKind.Skill, id, enabled);
  }
};

export const connectorCredentialRouting = (
  connectorId: string,
  owner: LocalCredentialOwner,
): { credentialRef: string; gatewayConnectionId: string } => {
  if (owner === LocalCredentialOwnerValues.Enterprise
    || owner === LocalCredentialOwnerValues.Platform) {
    return {
      credentialRef: '',
      gatewayConnectionId: `gateway:${connectorId}`,
    };
  }
  if (owner === LocalCredentialOwnerValues.Member) {
    return {
      credentialRef: `local:connector:${connectorId}`,
      gatewayConnectionId: '',
    };
  }
  return { credentialRef: '', gatewayConnectionId: '' };
};

export const recordConnectorServer = (
  store: LocalResourceStore,
  server: LocalConnectorLike,
  options: {
    credentialOwner?: LocalCredentialOwner;
    contentHash?: string;
    localModified?: boolean;
  } = {},
): void => {
  if (server.isBuiltIn) return;
  const existing = store.get(LocalResourceKind.Connector, server.id);
  const version = server.launchResolution?.resolvedVersion
    || existing?.installedVersion
    || '0.0.0';
  const credentialOwner = options.credentialOwner
    ?? existing?.credentialOwner
    ?? LocalCredentialOwnerValues.Member;
  const routing = connectorCredentialRouting(server.id, credentialOwner);
  store.registerInstalled({
    kind: LocalResourceKind.Connector,
    id: server.id,
    templateId: server.registryId || existing?.templateId || '',
    templateVersion: existing?.templateVersion || version,
    installedVersion: version,
    contentHash: options.contentHash ?? existing?.contentHash ?? '',
    installPath: server.launchResolution?.installDir
      || server.url
      || server.command
      || existing?.installPath
      || '',
    localModified: options.localModified ?? false,
    authMode: server.auth || existing?.authMode || 'none',
    credentialOwner,
    credentialRef: routing.credentialRef,
    gatewayConnectionId: routing.gatewayConnectionId,
  });
};

export const recordConnectorDeleted = (store: LocalResourceStore, id: string): void => {
  store.remove(LocalResourceKind.Connector, id);
};

export const recordLocalAgentCreated = (
  store: LocalResourceStore,
  agentId: string,
  installPath: string,
): void => {
  store.registerInstalled({
    kind: LocalResourceKind.Agent,
    id: agentId,
    templateId: '',
    templateVersion: '',
    installedVersion: '1.0.0',
    installPath,
  });
};

export const recordPresetAgentInstalled = (
  store: LocalResourceStore,
  input: {
    agentId: string;
    presetId: string;
    version?: string;
    installPath: string;
    contentHash?: string;
    localModified?: boolean;
  },
): void => {
  const version = input.version || '1.0.0';
  store.registerInstalled({
    kind: LocalResourceKind.Agent,
    id: input.agentId,
    templateId: input.presetId,
    templateVersion: version,
    installedVersion: version,
    installPath: input.installPath,
    contentHash: input.contentHash,
    localModified: input.localModified ?? false,
  });
};

export const markAgentLocallyModified = (
  store: LocalResourceStore,
  agentId: string,
  installPath: string,
): void => {
  if (!store.get(LocalResourceKind.Agent, agentId)) {
    recordLocalAgentCreated(store, agentId, installPath);
  }
  store.markLocalModified(LocalResourceKind.Agent, agentId, true);
};

export const recordAgentDeleted = (store: LocalResourceStore, agentId: string): void => {
  store.remove(LocalResourceKind.Agent, agentId);
};

export interface RemoteCatalogPolicyItem {
  id: string;
  version?: string;
  cliVersion?: string;
  url?: string;
  minClientVersion?: string | null;
  blockedVersions?: unknown;
  allowLocalModify?: unknown;
  credentialOwner?: unknown;
  authModes?: unknown;
}

const stringArray = (value: unknown): string[] => (
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : []
);

const parseCredentialOwner = (value: unknown): LocalCredentialOwner | undefined => {
  if (typeof value !== 'string') return undefined;
  return (Object.values(LocalCredentialOwnerValues) as string[]).includes(value)
    ? value as LocalCredentialOwner
    : undefined;
};

/**
 * Applies version/credential policies from a fetched catalog to locally
 * installed instances. Templates are matched by local id or source template id
 * (preset agents use their own local id while retaining the preset template id).
 */
export const applyCatalogPolicies = (
  store: LocalResourceStore,
  kind: LocalResourceKind,
  items: RemoteCatalogPolicyItem[],
): void => {
  const instances = store.list(kind);
  for (const item of items) {
    if (!item || typeof item.id !== 'string' || !item.id.trim()) continue;
    const templateId = item.id.trim();
    const matches = instances.filter(instance => (
      instance.id === templateId
      || (instance.templateId && instance.templateId === templateId)
    ));
    for (const instance of matches) {
      const credentialOwner = parseCredentialOwner(item.credentialOwner);
      store.applyRemotePolicy(kind, instance.id, {
        templateId: instance.templateId || templateId,
        templateVersion: typeof item.version === 'string' && item.version.trim()
          ? item.version.trim()
          : (instance.templateVersion || instance.installedVersion),
        ...(item.minClientVersion !== undefined
          ? { minClientVersion: item.minClientVersion }
          : {}),
        ...(Array.isArray(item.blockedVersions)
          ? { blockedVersions: stringArray(item.blockedVersions) }
          : {}),
        ...(typeof item.allowLocalModify === 'boolean'
          ? { allowLocalModify: item.allowLocalModify }
          : {}),
        ...(credentialOwner ? { credentialOwner } : {}),
      });
      if (kind === LocalResourceKind.Connector && credentialOwner) {
        store.setCredentialRouting(
          kind,
          instance.id,
          {
            credentialOwner,
            ...connectorCredentialRouting(instance.id, credentialOwner),
          },
        );
      }
    }
  }
};

export const compareClientVersions = (left: string, right: string): number => {
  const normalize = (value: string): number[] => (
    value.trim().replace(/^v/iu, '').split(/[.+-]/u).slice(0, 3).map(part => {
      const parsed = Number.parseInt(part, 10);
      return Number.isFinite(parsed) ? parsed : 0;
    })
  );
  const a = normalize(left);
  const b = normalize(right);
  for (let index = 0; index < 3; index += 1) {
    const diff = (a[index] ?? 0) - (b[index] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
};

export const evaluateCatalogInstallPolicy = (
  policy: RemoteCatalogPolicyItem | undefined,
  targetVersion: string | undefined,
  clientVersion?: string,
): { allowed: true } | { allowed: false; reason: 'blocked' | 'min_client_version' } => {
  if (!policy) return { allowed: true };
  const blockedVersions = stringArray(policy.blockedVersions);
  if (targetVersion && blockedVersions.includes(targetVersion)) {
    return { allowed: false, reason: 'blocked' };
  }
  const minClientVersion = typeof policy.minClientVersion === 'string'
    ? policy.minClientVersion.trim()
    : '';
  if (
    minClientVersion
    && clientVersion
    && compareClientVersions(clientVersion, minClientVersion) < 0
  ) {
    return { allowed: false, reason: 'min_client_version' };
  }
  return { allowed: true };
};

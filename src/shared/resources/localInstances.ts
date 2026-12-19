export const LocalResourceKind = {
  Skill: 'skill',
  Kit: 'kit',
  Connector: 'connector',
  Agent: 'agent',
} as const;
export type LocalResourceKind = typeof LocalResourceKind[keyof typeof LocalResourceKind];

export const LocalResourceStatus = {
  Installed: 'installed',
  UpdateAvailable: 'update_available',
  Blocked: 'blocked',
  Error: 'error',
} as const;
export type LocalResourceStatus = typeof LocalResourceStatus[keyof typeof LocalResourceStatus];

export const LocalCredentialOwner = {
  Member: 'member',
  Enterprise: 'enterprise',
  Platform: 'platform',
  None: 'none',
} as const;
export type LocalCredentialOwner = typeof LocalCredentialOwner[keyof typeof LocalCredentialOwner];

export const LocalResourceOrigin = {
  Builtin: 'builtin',
  Store: 'store',
  Personal: 'personal',
} as const;
export type LocalResourceOrigin = typeof LocalResourceOrigin[keyof typeof LocalResourceOrigin];

export const LocalResourceSecurityStatus = {
  Unverified: 'unverified',
  Pending: 'pending',
  Safe: 'safe',
  Warning: 'warning',
  Blocked: 'blocked',
} as const;
export type LocalResourceSecurityStatus = (
  typeof LocalResourceSecurityStatus
)[keyof typeof LocalResourceSecurityStatus];

export interface LocalResourceInstance {
  kind: LocalResourceKind;
  id: string;
  origin: LocalResourceOrigin;
  forkedFromStoreId: string;
  baseStoreVersion: string;
  templateId: string;
  templateVersion: string;
  installedVersion: string;
  availableVersion: string;
  localRevision: number;
  contentHash: string;
  installPath: string;
  localModified: boolean;
  enabled: boolean;
  status: LocalResourceStatus;
  credentialOwner: LocalCredentialOwner;
  authMode: string;
  credentialRef: string;
  gatewayConnectionId: string;
  minClientVersion: string;
  blockedVersions: string[];
  allowLocalModify: boolean;
  securityStatus: LocalResourceSecurityStatus;
  lastCheckedAt: number | null;
  installedAt: number;
  updatedAt: number;
}

export interface RegisterLocalResourceInput {
  kind: LocalResourceKind;
  id: string;
  templateId?: string;
  templateVersion?: string;
  installedVersion: string;
  contentHash?: string;
  installPath: string;
  localModified?: boolean;
  origin?: LocalResourceOrigin;
  forkedFromStoreId?: string;
  baseStoreVersion?: string;
  securityStatus?: LocalResourceSecurityStatus;
  credentialOwner?: LocalCredentialOwner;
  authMode?: string;
  credentialRef?: string;
  gatewayConnectionId?: string;
}

export interface RemoteResourcePolicy {
  templateId: string;
  templateVersion: string;
  minClientVersion?: string | null;
  blockedVersions?: string[];
  allowLocalModify?: boolean;
  credentialOwner?: LocalCredentialOwner;
  authModes?: string[];
}

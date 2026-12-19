import {
  LocalCredentialOwner,
  type LocalResourceInstance,
  LocalResourceKind,
  LocalResourceOrigin,
  LocalResourceSecurityStatus,
  LocalResourceStatus,
  type RegisterLocalResourceInput,
  type RemoteResourcePolicy,
} from '../../shared/resources/localInstances';
import type { SqliteStore } from '../sqliteStore';

interface LocalResourceRow {
  kind: string;
  id: string;
  origin: string;
  forked_from_store_id: string;
  base_store_version: string;
  template_id: string;
  template_version: string;
  installed_version: string;
  available_version: string;
  local_revision: number;
  content_hash: string;
  install_path: string;
  local_modified: number;
  enabled: number;
  status: string;
  credential_owner: string;
  auth_mode: string;
  credential_ref: string;
  gateway_connection_id: string;
  min_client_version: string;
  blocked_versions_json: string;
  allow_local_modify: number;
  security_status: string;
  security_report_json: string;
  last_checked_at: number | null;
  installed_at: number;
  updated_at: number;
}

const parseBlockedVersions = (raw: string): string[] => {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : [];
  } catch {
    return [];
  }
};

const toKind = (value: string): LocalResourceKind => (
  value === LocalResourceKind.Skill
  || value === LocalResourceKind.Kit
  || value === LocalResourceKind.Connector
  || value === LocalResourceKind.Agent
    ? value
    : LocalResourceKind.Skill
);

const toStatus = (value: string): LocalResourceStatus => (
  value === LocalResourceStatus.UpdateAvailable
  || value === LocalResourceStatus.Blocked
  || value === LocalResourceStatus.Error
    ? value
    : LocalResourceStatus.Installed
);

const toCredentialOwner = (value: string): LocalCredentialOwner => (
  value === LocalCredentialOwner.Enterprise
  || value === LocalCredentialOwner.Platform
  || value === LocalCredentialOwner.None
    ? value
    : LocalCredentialOwner.Member
);

const toOrigin = (value: string, row: LocalResourceRow): LocalResourceOrigin => (
  value === LocalResourceOrigin.Builtin
  || value === LocalResourceOrigin.Store
  || value === LocalResourceOrigin.Personal
    ? value
    : (row.template_id ? LocalResourceOrigin.Store : LocalResourceOrigin.Personal)
);

const toSecurityStatus = (value: string): LocalResourceSecurityStatus => (
  value === LocalResourceSecurityStatus.Pending
  || value === LocalResourceSecurityStatus.Safe
  || value === LocalResourceSecurityStatus.Warning
  || value === LocalResourceSecurityStatus.Blocked
    ? value
    : LocalResourceSecurityStatus.Unverified
);

const toInstance = (row: LocalResourceRow): LocalResourceInstance => ({
  kind: toKind(row.kind),
  id: row.id,
  origin: toOrigin(row.origin, row),
  forkedFromStoreId: row.forked_from_store_id,
  baseStoreVersion: row.base_store_version,
  templateId: row.template_id,
  templateVersion: row.template_version,
  installedVersion: row.installed_version,
  availableVersion: row.available_version,
  localRevision: Number(row.local_revision) || 0,
  contentHash: row.content_hash,
  installPath: row.install_path,
  localModified: Boolean(row.local_modified),
  enabled: Boolean(row.enabled),
  status: toStatus(row.status),
  credentialOwner: toCredentialOwner(row.credential_owner),
  authMode: row.auth_mode,
  credentialRef: row.credential_ref,
  gatewayConnectionId: row.gateway_connection_id,
  minClientVersion: row.min_client_version,
  blockedVersions: parseBlockedVersions(row.blocked_versions_json),
  allowLocalModify: Boolean(row.allow_local_modify),
  securityStatus: toSecurityStatus(row.security_status),
  lastCheckedAt: row.last_checked_at === null ? null : Number(row.last_checked_at),
  installedAt: Number(row.installed_at) || 0,
  updatedAt: Number(row.updated_at) || 0,
});

const ensureColumn = (
  database: ReturnType<SqliteStore['getDatabase']>,
  table: string,
  column: string,
  definition: string,
): void => {
  const columns = database.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!columns.some(item => item.name === column)) {
    database.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
  }
};

/**
 * Local resource instance registry. Unlike the enterprise catalog, these rows
 * describe what is installed on this device: the source template/version, the
 * active local version, local modifications and update state.
 */
export class LocalResourceStore {
  private readonly store: SqliteStore;

  constructor(store: SqliteStore) {
    this.store = store;
    const database = store.getDatabase();
    database.exec(`
      CREATE TABLE IF NOT EXISTS local_resource_instances (
        kind TEXT NOT NULL,
        id TEXT NOT NULL,
        origin TEXT NOT NULL DEFAULT 'personal',
        forked_from_store_id TEXT NOT NULL DEFAULT '',
        base_store_version TEXT NOT NULL DEFAULT '',
        template_id TEXT NOT NULL DEFAULT '',
        template_version TEXT NOT NULL DEFAULT '',
        installed_version TEXT NOT NULL DEFAULT '',
        available_version TEXT NOT NULL DEFAULT '',
        local_revision INTEGER NOT NULL DEFAULT 0,
        content_hash TEXT NOT NULL DEFAULT '',
        install_path TEXT NOT NULL DEFAULT '',
        local_modified INTEGER NOT NULL DEFAULT 0,
        enabled INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'installed',
        credential_owner TEXT NOT NULL DEFAULT 'member',
        auth_mode TEXT NOT NULL DEFAULT '',
        credential_ref TEXT NOT NULL DEFAULT '',
        gateway_connection_id TEXT NOT NULL DEFAULT '',
        min_client_version TEXT NOT NULL DEFAULT '',
        blocked_versions_json TEXT NOT NULL DEFAULT '[]',
        allow_local_modify INTEGER NOT NULL DEFAULT 1,
        security_status TEXT NOT NULL DEFAULT 'unverified',
        security_report_json TEXT NOT NULL DEFAULT '',
        last_checked_at INTEGER,
        installed_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (kind, id)
      );
      CREATE INDEX IF NOT EXISTS idx_local_resource_instances_kind_updated
        ON local_resource_instances (kind, updated_at DESC);
    `);
    ensureColumn(database, 'local_resource_instances', 'origin', "origin TEXT NOT NULL DEFAULT 'personal'");
    ensureColumn(
      database,
      'local_resource_instances',
      'forked_from_store_id',
      "forked_from_store_id TEXT NOT NULL DEFAULT ''",
    );
    ensureColumn(
      database,
      'local_resource_instances',
      'base_store_version',
      "base_store_version TEXT NOT NULL DEFAULT ''",
    );
    ensureColumn(
      database,
      'local_resource_instances',
      'security_status',
      "security_status TEXT NOT NULL DEFAULT 'unverified'",
    );
    ensureColumn(
      database,
      'local_resource_instances',
      'security_report_json',
      "security_report_json TEXT NOT NULL DEFAULT ''",
    );
    database.exec(`
      UPDATE local_resource_instances
      SET origin = 'store'
      WHERE origin = 'personal' AND template_id <> '' AND forked_from_store_id = ''
    `);
  }

  list(kind?: LocalResourceKind): LocalResourceInstance[] {
    const database = this.store.getDatabase();
    const rows = kind
      ? database.prepare(
        'SELECT * FROM local_resource_instances WHERE kind = ? ORDER BY updated_at DESC',
      ).all(kind) as LocalResourceRow[]
      : database.prepare(
        'SELECT * FROM local_resource_instances ORDER BY updated_at DESC',
      ).all() as LocalResourceRow[];
    return rows.map(toInstance);
  }

  get(kind: LocalResourceKind, id: string): LocalResourceInstance | null {
    const row = this.store.getDatabase().prepare(
      'SELECT * FROM local_resource_instances WHERE kind = ? AND id = ? LIMIT 1',
    ).get(kind, id) as LocalResourceRow | undefined;
    return row ? toInstance(row) : null;
  }

  registerInstalled(input: RegisterLocalResourceInput): LocalResourceInstance {
    const database = this.store.getDatabase();
    const now = Date.now();
    const existing = this.get(input.kind, input.id);
    if (existing) {
      const origin = input.origin ?? existing.origin;
      database.prepare(`
        UPDATE local_resource_instances
        SET origin = ?, forked_from_store_id = ?, base_store_version = ?,
            template_id = ?, template_version = ?,
            installed_version = ?, available_version = '',
            local_revision = ?, content_hash = ?, install_path = ?,
            local_modified = ?, enabled = 1, status = ?,
            credential_owner = ?, auth_mode = ?, credential_ref = ?,
            gateway_connection_id = ?, security_status = ?, updated_at = ?
        WHERE kind = ? AND id = ?
      `).run(
        origin,
        input.forkedFromStoreId ?? existing.forkedFromStoreId,
        input.baseStoreVersion ?? existing.baseStoreVersion,
        input.templateId ?? existing.templateId,
        input.templateVersion ?? existing.templateVersion,
        input.installedVersion,
        existing.localRevision + 1,
        input.contentHash ?? '',
        input.installPath,
        input.localModified ? 1 : 0,
        LocalResourceStatus.Installed,
        input.credentialOwner ?? existing.credentialOwner,
        input.authMode ?? existing.authMode,
        input.credentialRef ?? existing.credentialRef,
        input.gatewayConnectionId ?? existing.gatewayConnectionId,
        input.securityStatus ?? existing.securityStatus,
        now,
        input.kind,
        input.id,
      );
      return this.get(input.kind, input.id)!;
    }
    const origin = input.origin
      ?? (input.templateId ? LocalResourceOrigin.Store : LocalResourceOrigin.Personal);
    const baseStoreVersion = input.baseStoreVersion
      ?? (origin === LocalResourceOrigin.Store ? input.installedVersion : '');
    database.prepare(`
      INSERT INTO local_resource_instances
        (kind, id, origin, forked_from_store_id, base_store_version,
         template_id, template_version, installed_version,
         available_version, local_revision, content_hash, install_path,
         local_modified, enabled,
         status, credential_owner, auth_mode, credential_ref,
         gateway_connection_id, min_client_version, blocked_versions_json,
         allow_local_modify, security_status, security_report_json,
         last_checked_at, installed_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', 1, ?, ?, ?, 1, ?, ?, ?, ?, ?,
              '', '[]', 1, ?, '', NULL, ?, ?)
    `).run(
      input.kind,
      input.id,
      origin,
      input.forkedFromStoreId ?? '',
      baseStoreVersion,
      input.templateId ?? '',
      input.templateVersion ?? input.installedVersion,
      input.installedVersion,
      input.contentHash ?? '',
      input.installPath,
      input.localModified ? 1 : 0,
      LocalResourceStatus.Installed,
      input.credentialOwner ?? LocalCredentialOwner.Member,
      input.authMode ?? '',
      input.credentialRef ?? '',
      input.gatewayConnectionId ?? '',
      input.securityStatus ?? LocalResourceSecurityStatus.Unverified,
      now,
      now,
    );
    return this.get(input.kind, input.id)!;
  }

  markLocalModified(kind: LocalResourceKind, id: string, modified = true): LocalResourceInstance | null {
    const existing = this.get(kind, id);
    if (!existing) return null;
    this.store.getDatabase().prepare(`
      UPDATE local_resource_instances
      SET local_modified = ?, local_revision = local_revision + 1, updated_at = ?
      WHERE kind = ? AND id = ?
    `).run(modified ? 1 : 0, Date.now(), kind, id);
    return this.get(kind, id);
  }

  /**
   * Records a content change for an already personal resource. Store-owned
   * resources use forkStoreSkillToPersonal so the store baseline is preserved.
   */
  recordContentModified(
    kind: LocalResourceKind,
    id: string,
    contentHash: string,
    securityStatus: LocalResourceSecurityStatus = LocalResourceSecurityStatus.Pending,
  ): LocalResourceInstance | null {
    const existing = this.get(kind, id);
    if (!existing) return null;
    this.store.getDatabase().prepare(`
      UPDATE local_resource_instances
      SET content_hash = ?, local_modified = 1,
          local_revision = local_revision + 1,
          security_status = ?, security_report_json = '', updated_at = ?
      WHERE kind = ? AND id = ?
    `).run(contentHash, securityStatus, Date.now(), kind, id);
    return this.get(kind, id);
  }

  setContentHash(
    kind: LocalResourceKind,
    id: string,
    contentHash: string,
    securityStatus?: LocalResourceSecurityStatus,
  ): LocalResourceInstance | null {
    const existing = this.get(kind, id);
    if (!existing) return null;
    this.store.getDatabase().prepare(`
      UPDATE local_resource_instances
      SET content_hash = ?, security_status = ?, updated_at = ?
      WHERE kind = ? AND id = ?
    `).run(
      contentHash,
      securityStatus ?? existing.securityStatus,
      Date.now(),
      kind,
      id,
    );
    return this.get(kind, id);
  }

  /**
   * Copy-on-write split: a modified store skill becomes a personal skill while
   * retaining the store id/version it was forked from.
   */
  forkStoreSkillToPersonal(
    id: string,
    input: {
      contentHash: string;
      securityStatus?: LocalResourceSecurityStatus;
    },
  ): LocalResourceInstance | null {
    const kind = LocalResourceKind.Skill;
    const existing = this.get(kind, id);
    if (!existing) return null;
    const now = Date.now();
    this.store.getDatabase().prepare(`
      UPDATE local_resource_instances
      SET origin = ?, forked_from_store_id = ?, base_store_version = ?,
          content_hash = ?, local_modified = 1,
          local_revision = local_revision + 1,
          security_status = ?, security_report_json = '', updated_at = ?
      WHERE kind = ? AND id = ?
    `).run(
      LocalResourceOrigin.Personal,
      existing.forkedFromStoreId || existing.templateId || id,
      existing.baseStoreVersion || existing.templateVersion || existing.installedVersion,
      input.contentHash,
      input.securityStatus ?? LocalResourceSecurityStatus.Pending,
      now,
      kind,
      id,
    );
    return this.get(kind, id);
  }

  setSecurityStatus(
    kind: LocalResourceKind,
    id: string,
    status: LocalResourceSecurityStatus,
    reportJson = '',
  ): LocalResourceInstance | null {
    const existing = this.get(kind, id);
    if (!existing) return null;
    this.store.getDatabase().prepare(`
      UPDATE local_resource_instances
      SET security_status = ?, security_report_json = ?, updated_at = ?
      WHERE kind = ? AND id = ?
    `).run(status, reportJson, Date.now(), kind, id);
    return this.get(kind, id);
  }

  /**
   * Applied after an administrator approves an update submission from this
   * device. The local files already match the approved content, so the fork
   * becomes a store-owned instance again.
   */
  applyApprovedStoreVersion(
    id: string,
    version: string,
    contentHash?: string,
  ): LocalResourceInstance | null {
    const kind = LocalResourceKind.Skill;
    const existing = this.get(kind, id);
    if (!existing) return null;
    this.store.getDatabase().prepare(`
      UPDATE local_resource_instances
      SET origin = ?, forked_from_store_id = '', base_store_version = ?,
          template_id = ?, template_version = ?, installed_version = ?,
          available_version = '', content_hash = ?,
          local_modified = 0, status = ?,
          security_status = ?, security_report_json = '', updated_at = ?
      WHERE kind = ? AND id = ?
    `).run(
      LocalResourceOrigin.Store,
      version,
      id,
      version,
      version,
      contentHash ?? existing.contentHash,
      LocalResourceStatus.Installed,
      LocalResourceSecurityStatus.Safe,
      Date.now(),
      kind,
      id,
    );
    return this.get(kind, id);
  }

  setEnabled(kind: LocalResourceKind, id: string, enabled: boolean): LocalResourceInstance | null {
    const existing = this.get(kind, id);
    if (!existing) return null;
    this.store.getDatabase().prepare(`
      UPDATE local_resource_instances
      SET enabled = ?, updated_at = ? WHERE kind = ? AND id = ?
    `).run(enabled ? 1 : 0, Date.now(), kind, id);
    return this.get(kind, id);
  }

  setCredentialRouting(
    kind: LocalResourceKind,
    id: string,
    input: {
      credentialOwner: LocalCredentialOwner;
      credentialRef: string;
      gatewayConnectionId: string;
    },
  ): LocalResourceInstance | null {
    const existing = this.get(kind, id);
    if (!existing) return null;
    this.store.getDatabase().prepare(`
      UPDATE local_resource_instances
      SET credential_owner = ?, credential_ref = ?,
          gateway_connection_id = ?, updated_at = ?
      WHERE kind = ? AND id = ?
    `).run(
      input.credentialOwner,
      input.credentialRef,
      input.gatewayConnectionId,
      Date.now(),
      kind,
      id,
    );
    return this.get(kind, id);
  }

  applyRemotePolicy(
    kind: LocalResourceKind,
    id: string,
    policy: RemoteResourcePolicy,
  ): LocalResourceInstance | null {
    const existing = this.get(kind, id);
    if (!existing) return null;
    const blockedVersions = [...new Set(
      policy.blockedVersions === undefined ? existing.blockedVersions : policy.blockedVersions,
    )];
    const status = blockedVersions.includes(existing.installedVersion)
      ? LocalResourceStatus.Blocked
      : policy.templateVersion && policy.templateVersion !== existing.installedVersion
        ? LocalResourceStatus.UpdateAvailable
        : LocalResourceStatus.Installed;
    const now = Date.now();
    this.store.getDatabase().prepare(`
      UPDATE local_resource_instances
      SET template_id = ?, template_version = ?, available_version = ?,
          min_client_version = ?, blocked_versions_json = ?,
          allow_local_modify = ?, credential_owner = ?, status = ?,
          last_checked_at = ?, updated_at = ?
      WHERE kind = ? AND id = ?
    `).run(
      policy.templateId || existing.templateId,
      policy.templateVersion || existing.templateVersion,
      policy.templateVersion || existing.availableVersion,
      policy.minClientVersion === undefined
        ? existing.minClientVersion
        : (policy.minClientVersion ?? ''),
      JSON.stringify(blockedVersions),
      policy.allowLocalModify === undefined
        ? (existing.allowLocalModify ? 1 : 0)
        : (policy.allowLocalModify ? 1 : 0),
      policy.credentialOwner ?? existing.credentialOwner,
      status,
      now,
      now,
      kind,
      id,
    );
    return this.get(kind, id);
  }

  markUpdateApplied(
    kind: LocalResourceKind,
    id: string,
    input: {
      version: string;
      installPath?: string;
      contentHash?: string;
      clearLocalModification?: boolean;
    },
  ): LocalResourceInstance | null {
    const existing = this.get(kind, id);
    if (!existing) return null;
    if (existing.localModified && !input.clearLocalModification) {
      throw new Error('local resource has local modifications that must be resolved before updating');
    }
    const now = Date.now();
    this.store.getDatabase().prepare(`
      UPDATE local_resource_instances
      SET template_version = ?, installed_version = ?, available_version = '',
          content_hash = ?, install_path = ?, local_modified = ?, status = ?, updated_at = ?
      WHERE kind = ? AND id = ?
    `).run(
      input.version,
      input.version,
      input.contentHash ?? existing.contentHash,
      input.installPath ?? existing.installPath,
      input.clearLocalModification ? 0 : (existing.localModified ? 1 : 0),
      LocalResourceStatus.Installed,
      now,
      kind,
      id,
    );
    return this.get(kind, id);
  }

  remove(kind: LocalResourceKind, id: string): boolean {
    const result = this.store.getDatabase().prepare(
      'DELETE FROM local_resource_instances WHERE kind = ? AND id = ?',
    ).run(kind, id);
    return result.changes > 0;
  }
}

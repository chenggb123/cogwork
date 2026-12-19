import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, describe, expect, test, vi } from 'vitest';

import {
  LocalResourceKind,
  LocalResourceOrigin,
  LocalResourceSecurityStatus,
} from '../../shared/resources/localInstances';
import type { SkillSecurityReport } from '../libs/skillSecurity/skillSecurityTypes';
import type { SqliteStore } from '../sqliteStore';
import { recordInstalledSkills } from './localResourceLifecycle';
import { LocalResourceStore } from './localResourceStore';
import {
  computeSkillContentHash,
  reconcileApprovedSkillSubmissions,
  SkillLocalInstanceReconciler,
} from './skillLocalInstanceSync';

const tempDirs: string[] = [];
let database: Database.Database | null = null;

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
  database?.close();
  database = null;
});

const createStore = (): LocalResourceStore => {
  database = new Database(':memory:');
  return new LocalResourceStore({
    getDatabase: () => database,
  } as unknown as SqliteStore);
};

const createSkillDir = (content: string) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'local-skill-sync-'));
  tempDirs.push(root);
  const skillDir = path.join(root, 'writer');
  fs.mkdirSync(skillDir, { recursive: true });
  fs.writeFileSync(path.join(skillDir, 'SKILL.md'), content);
  return { root, skillDir, skillPath: path.join(skillDir, 'SKILL.md') };
};

const report = (
  riskLevel: SkillSecurityReport['riskLevel'],
): SkillSecurityReport => ({
  scannedAt: 0,
  skillName: 'writer',
  riskLevel,
  riskScore: riskLevel === 'safe' ? 0 : 70,
  findings: [],
  dimensionSummary: {},
  scanDurationMs: 1,
});

describe('SkillLocalInstanceReconciler', () => {
  test('registers a new personal skill, hashes its directory and stores scan status', async () => {
    const store = createStore();
    const skill = createSkillDir('# writer\n');
    const reconciler = new SkillLocalInstanceReconciler(store, {
      scan: vi.fn().mockResolvedValue(report('safe')),
    });

    await reconciler.reconcile([{
      id: 'writer',
      version: '1.0.0',
      skillPath: skill.skillPath,
      isBuiltIn: false,
    }]);

    expect(store.get(LocalResourceKind.Skill, 'writer')).toMatchObject({
      origin: LocalResourceOrigin.Personal,
      forkedFromStoreId: '',
      installedVersion: '1.0.0',
      contentHash: computeSkillContentHash(skill.skillDir),
      securityStatus: LocalResourceSecurityStatus.Safe,
    });
  });

  test('copy-on-write forks a modified store skill and rescans it', async () => {
    const store = createStore();
    const skill = createSkillDir('# store writer\n');
    recordInstalledSkills(store, [{
      id: 'writer',
      version: '1.2.0',
      skillPath: skill.skillPath,
      isBuiltIn: false,
    }], ['writer'], {
      enterprise: true,
      securityStatus: LocalResourceSecurityStatus.Safe,
    });
    expect(store.get(LocalResourceKind.Skill, 'writer')?.origin).toBe(LocalResourceOrigin.Store);

    fs.writeFileSync(path.join(skill.skillDir, 'SKILL.md'), '# locally changed\n');
    const reconciler = new SkillLocalInstanceReconciler(store, {
      scan: vi.fn().mockResolvedValue(report('medium')),
    });
    await reconciler.reconcile([{
      id: 'writer',
      version: '1.2.0',
      skillPath: skill.skillPath,
      isBuiltIn: false,
    }]);

    expect(store.get(LocalResourceKind.Skill, 'writer')).toMatchObject({
      origin: LocalResourceOrigin.Personal,
      forkedFromStoreId: 'writer',
      baseStoreVersion: '1.2.0',
      localModified: true,
      localRevision: 2,
      contentHash: computeSkillContentHash(skill.skillDir),
      securityStatus: LocalResourceSecurityStatus.Warning,
    });
  });

  test('unchanged store skills stay store-owned and high risk skills notify the caller', async () => {
    const store = createStore();
    const skill = createSkillDir('# store writer\n');
    recordInstalledSkills(store, [{
      id: 'writer',
      version: '1.2.0',
      skillPath: skill.skillPath,
      isBuiltIn: false,
    }], ['writer'], {
      enterprise: true,
      securityStatus: LocalResourceSecurityStatus.Safe,
    });
    const onBlocked = vi.fn();
    const reconciler = new SkillLocalInstanceReconciler(store, {
      scan: vi.fn().mockResolvedValue(report('high')),
      onBlocked,
    });
    await reconciler.reconcile([{
      id: 'writer',
      version: '1.2.0',
      skillPath: skill.skillPath,
      isBuiltIn: false,
    }]);
    expect(store.get(LocalResourceKind.Skill, 'writer')?.origin).toBe(LocalResourceOrigin.Store);

    fs.writeFileSync(path.join(skill.skillDir, 'SKILL.md'), '# risky edit\n');
    await reconciler.reconcile([{
      id: 'writer',
      version: '1.2.0',
      skillPath: skill.skillPath,
      isBuiltIn: false,
    }]);
    expect(store.get(LocalResourceKind.Skill, 'writer')?.securityStatus).toBe(
      LocalResourceSecurityStatus.Blocked,
    );
    expect(onBlocked).toHaveBeenCalledOnce();
  });

  test('approved update submissions convert the unchanged local fork back to a store instance', () => {
    const store = createStore();
    const skill = createSkillDir('# store writer\n');
    recordInstalledSkills(store, [{
      id: 'writer',
      version: '1.2.0',
      skillPath: skill.skillPath,
      isBuiltIn: false,
    }], ['writer'], {
      enterprise: true,
      securityStatus: LocalResourceSecurityStatus.Safe,
    });
    recordInstalledSkills(store, [{
      id: 'writer',
      version: '1.2.0+local.1',
      skillPath: skill.skillPath,
      isBuiltIn: false,
    }], ['writer'], {
      enterprise: false,
      contentHash: 'local-hash',
    });
    const forked = store.get(LocalResourceKind.Skill, 'writer')!;
    expect(forked.localRevision).toBe(2);

    const submission = {
      id: 'sub-1',
      requestId: 'req-1',
      mode: 'update',
      sourceSkillId: 'writer',
      requestedName: 'Writer',
      requestedNameEn: null,
      description: '',
      descriptionEn: null,
      submitterNote: '',
      baseVersion: '1.2.0',
      localVersion: '1.2.0+local.1',
      localRevision: 2,
      contentSha256: 'zip-hash',
      sizeBytes: 1,
      scanStatus: 'passed',
      status: 'approved',
      reviewAction: 'update',
      approvedSkillId: 'writer',
      approvedVersion: '1.3.0',
      reviewNote: null,
      createdAt: '',
      updatedAt: '',
    } as const;
    expect(reconcileApprovedSkillSubmissions(store, [{
      ...submission,
      scanStatus: 'passed',
      status: 'approved',
      reviewAction: 'update',
    }])).toBe(true);
    expect(store.get(LocalResourceKind.Skill, 'writer')).toMatchObject({
      origin: LocalResourceOrigin.Store,
      forkedFromStoreId: '',
      installedVersion: '1.3.0',
      baseStoreVersion: '1.3.0',
      localModified: false,
      securityStatus: LocalResourceSecurityStatus.Safe,
    });
  });

  test('removes registry rows whose skill directories are no longer installed', async () => {
    const store = createStore();
    const first = createSkillDir('# first\n');
    const second = createSkillDir('# second\n');
    const reconciler = new SkillLocalInstanceReconciler(store, {
      scan: vi.fn().mockResolvedValue(report('safe')),
    });
    await reconciler.reconcile([
      { id: 'first', version: '1.0.0', skillPath: first.skillPath, isBuiltIn: false },
      { id: 'second', version: '1.0.0', skillPath: second.skillPath, isBuiltIn: false },
    ]);
    expect(store.list(LocalResourceKind.Skill)).toHaveLength(2);

    await reconciler.reconcile([
      { id: 'first', version: '1.0.0', skillPath: first.skillPath, isBuiltIn: false },
    ]);
    expect(store.list(LocalResourceKind.Skill).map(item => item.id)).toEqual(['first']);
  });
});

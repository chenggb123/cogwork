import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import {
  LocalResourceKind,
  LocalResourceOrigin,
  LocalResourceSecurityStatus,
} from '../../shared/resources/localInstances';
import type { SkillSubmissionRecord } from '../../shared/skills/constants';
import { scanSkillSecurity } from '../libs/skillSecurity/skillSecurityScanner';
import type { SkillSecurityReport } from '../libs/skillSecurity/skillSecurityTypes';
import type { LocalResourceStore } from './localResourceStore';

export interface SkillInstanceLike {
  id: string;
  version?: string;
  skillPath: string;
  isBuiltIn: boolean;
}

const IGNORED_DIRECTORIES = new Set(['.git', 'node_modules']);
const IGNORED_FILES = new Set(['.DS_Store', 'Thumbs.db']);

const hashFile = (hash: ReturnType<typeof createHash>, filePath: string): void => {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buffer = Buffer.allocUnsafe(64 * 1024);
    while (true) {
      const read = fs.readSync(fd, buffer, 0, buffer.length, null);
      if (read === 0) break;
      hash.update(buffer.subarray(0, read));
    }
  } finally {
    fs.closeSync(fd);
  }
};

/**
 * Stable content hash for a skill directory. Excludes VCS/dependency caches
 * and symlinks so links cannot pull arbitrary machine files into the digest.
 */
export const computeSkillContentHash = (skillDir: string): string => {
  const hash = createHash('sha256');
  const visit = (dir: string, relativeDir: string): void => {
    const entries = fs.readdirSync(dir, { withFileTypes: true })
      .sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      if (IGNORED_FILES.has(entry.name) || entry.isSymbolicLink()) continue;
      const relative = relativeDir ? `${relativeDir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (IGNORED_DIRECTORIES.has(entry.name)) continue;
        hash.update(`D:${relative}\0`);
        visit(path.join(dir, entry.name), relative);
        continue;
      }
      if (!entry.isFile()) continue;
      hash.update(`F:${relative}\0`);
      hashFile(hash, path.join(dir, entry.name));
      hash.update('\0');
    }
  };
  visit(skillDir, '');
  return hash.digest('hex');
};

export const securityStatusFromRisk = (
  riskLevel?: SkillSecurityReport['riskLevel'],
): LocalResourceSecurityStatus => {
  if (riskLevel === 'safe') return LocalResourceSecurityStatus.Safe;
  if (riskLevel === 'low' || riskLevel === 'medium') {
    return LocalResourceSecurityStatus.Warning;
  }
  if (riskLevel === 'high' || riskLevel === 'critical') {
    return LocalResourceSecurityStatus.Blocked;
  }
  return LocalResourceSecurityStatus.Unverified;
};

export interface SkillLocalInstanceReconcilerOptions {
  scan?: (skillDir: string) => Promise<SkillSecurityReport>;
  onBlocked?: (skillId: string, report: SkillSecurityReport) => void;
}

/**
 * Reconciles the skill manager's directories with the local resource registry:
 * detects new personal skills, copy-on-write forks modified store skills, and
 * refreshes security status after content changes.
 */
export class SkillLocalInstanceReconciler {
  private readonly inFlight = new Map<string, { hash: string; promise: Promise<void> }>();

  constructor(
    private readonly store: LocalResourceStore,
    private readonly options: SkillLocalInstanceReconcilerOptions = {},
  ) {}

  async reconcile(skills: SkillInstanceLike[]): Promise<void> {
    const jobs: Promise<void>[] = [];
    const seen = new Set<string>();
    for (const skill of skills) {
      if (skill.isBuiltIn) {
        if (this.store.get(LocalResourceKind.Skill, skill.id)) {
          this.store.remove(LocalResourceKind.Skill, skill.id);
        }
        continue;
      }
      seen.add(skill.id);
      const skillDir = path.dirname(skill.skillPath);
      let contentHash: string;
      try {
        contentHash = computeSkillContentHash(skillDir);
      } catch {
        // A transiently unreadable directory must not mark the skill modified.
        continue;
      }
      const existing = this.store.get(LocalResourceKind.Skill, skill.id);
      if (!existing) {
        this.store.registerInstalled({
          kind: LocalResourceKind.Skill,
          id: skill.id,
          origin: LocalResourceOrigin.Personal,
          installedVersion: skill.version || '1.0.0',
          contentHash,
          installPath: skillDir,
          securityStatus: LocalResourceSecurityStatus.Pending,
        });
        jobs.push(this.scan(skill.id, skillDir, contentHash));
        continue;
      }
      if (existing.origin === LocalResourceOrigin.Store) {
        if (existing.contentHash && existing.contentHash !== contentHash) {
          this.store.forkStoreSkillToPersonal(skill.id, {
            contentHash,
            securityStatus: LocalResourceSecurityStatus.Pending,
          });
          jobs.push(this.scan(skill.id, skillDir, contentHash));
          continue;
        }
        if (!existing.contentHash) {
          const nextStatus = existing.securityStatus === LocalResourceSecurityStatus.Unverified
            ? LocalResourceSecurityStatus.Pending
            : existing.securityStatus;
          this.store.setContentHash(LocalResourceKind.Skill, skill.id, contentHash, nextStatus);
        }
      } else {
        if (existing.contentHash && existing.contentHash !== contentHash) {
          this.store.recordContentModified(
            LocalResourceKind.Skill,
            skill.id,
            contentHash,
            LocalResourceSecurityStatus.Pending,
          );
        } else if (!existing.contentHash) {
          this.store.setContentHash(LocalResourceKind.Skill, skill.id, contentHash);
        }
      }
      const current = this.store.get(LocalResourceKind.Skill, skill.id);
      if (
        current
        && (
          current.securityStatus === LocalResourceSecurityStatus.Pending
          || current.securityStatus === LocalResourceSecurityStatus.Unverified
        )
      ) {
        jobs.push(this.scan(skill.id, skillDir, contentHash));
      }
    }
    for (const instance of this.store.list(LocalResourceKind.Skill)) {
      if (!seen.has(instance.id)) {
        this.store.remove(LocalResourceKind.Skill, instance.id);
      }
    }
    await Promise.all(jobs);
  }

  private scan(skillId: string, skillDir: string, hash: string): Promise<void> {
    const active = this.inFlight.get(skillId);
    if (active?.hash === hash) return active.promise;
    const scan = this.options.scan ?? scanSkillSecurity;
    const promise = (async () => {
      try {
        const report = await scan(skillDir);
        const status = securityStatusFromRisk(report.riskLevel);
        this.store.setSecurityStatus(
          LocalResourceKind.Skill,
          skillId,
          status,
          JSON.stringify(report),
        );
        if (status === LocalResourceSecurityStatus.Blocked) {
          this.options.onBlocked?.(skillId, report);
        }
      } catch (error) {
        console.warn('[LocalResources] Skill security scan failed:', error);
        this.store.setSecurityStatus(
          LocalResourceKind.Skill,
          skillId,
          LocalResourceSecurityStatus.Unverified,
        );
      } finally {
        this.inFlight.delete(skillId);
      }
    })();
    this.inFlight.set(skillId, { hash, promise });
    return promise;
  }
}

/**
 * Converts a locally forked store skill back to store ownership after an
 * administrator approves an update submission, but only while the local
 * instance has not been edited again since the snapshot was submitted.
 */
export const reconcileApprovedSkillSubmissions = (
  store: LocalResourceStore,
  submissions: readonly SkillSubmissionRecord[],
): boolean => {
  let changed = false;
  for (const submission of submissions) {
    if (
      submission.status !== 'approved'
      || submission.reviewAction !== 'update'
      || !submission.approvedSkillId
      || !submission.approvedVersion
    ) {
      continue;
    }
    const instance = store.get(LocalResourceKind.Skill, submission.approvedSkillId);
    if (
      !instance
      || instance.origin !== LocalResourceOrigin.Personal
      || instance.forkedFromStoreId !== submission.approvedSkillId
      || instance.localRevision !== submission.localRevision
    ) {
      continue;
    }
    const applied = store.applyApprovedStoreVersion(
      submission.approvedSkillId,
      submission.approvedVersion,
    );
    if (applied) changed = true;
  }
  return changed;
};

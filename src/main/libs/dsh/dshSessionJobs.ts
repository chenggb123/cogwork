import type Database from 'better-sqlite3';

import {
  type DshJobKillResult,
  type DshJobSummary,
} from '../../../shared/cowork/jobs';
import {
  isDshBackedSessionId,
  stripDshSessionPrefix,
} from '../agentEngine/dshRuntimeAdapter';
import type { DshHostManager } from './dshHostManager';
import type { DshJobWire, DshTypertClient } from './dshTypertClient';

interface SessionRow {
  storedId: string | null;
}

type SessionJobsHost = Pick<DshHostManager, 'start' | 'getClient'> & {
  getClient(): Pick<DshTypertClient, 'listJobs' | 'killJob'>;
};

export function mapDshJob(job: DshJobWire): DshJobSummary {
  return {
    id: job.id,
    kind: job.kind,
    label: job.label,
    status: job.status,
    startedAt: job.startedAt,
    outputBytes: job.output.total,
    ...(job.progress ? { progress: job.progress } : {}),
    ...(job.detail ? { detail: job.detail } : {}),
    ...(job.finishedAt !== undefined ? { finishedAt: job.finishedAt } : {}),
  };
}

export class DshSessionJobs {
  constructor(
    private readonly db: Database.Database,
    private readonly host: SessionJobsHost,
  ) {}

  private resolveDshSessionId(coworkSessionId: string): string | null {
    const row = this.db.prepare(
      'SELECT claude_session_id AS storedId FROM cowork_sessions WHERE id = ? LIMIT 1',
    ).get(coworkSessionId) as SessionRow | undefined;
    if (!isDshBackedSessionId(row?.storedId)) return null;
    return stripDshSessionPrefix(row!.storedId!).trim() || null;
  }

  async listJobs(coworkSessionId: string): Promise<DshJobSummary[]> {
    const dshSessionId = this.resolveDshSessionId(coworkSessionId);
    if (!dshSessionId) return [];

    await this.host.start();
    const client = this.host.getClient();
    for await (const frame of client.listJobs(dshSessionId)) {
      return frame.jobs.map(mapDshJob);
    }
    return [];
  }

  async killJob(coworkSessionId: string, jobId: string): Promise<DshJobKillResult> {
    const dshSessionId = this.resolveDshSessionId(coworkSessionId);
    if (!dshSessionId) {
      throw new Error('Current session is not backed by DSH');
    }

    await this.host.start();
    const result = await this.host.getClient().killJob(dshSessionId, jobId);
    return { success: true, outcome: result.outcome };
  }
}

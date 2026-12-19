import type Database from 'better-sqlite3';
import { describe, expect, it, vi } from 'vitest';

import { DshSessionJobs,mapDshJob } from './dshSessionJobs';

const makeDb = (storedId: string | null) => ({
  prepare: vi.fn(() => ({
    get: vi.fn(() => ({ storedId })),
  })),
}) as unknown as Database.Database;

describe('DshSessionJobs', () => {
  it('maps DSH job records to the renderer summary shape', () => {
    expect(mapDshJob({
      id: 'pwsh-1',
      kind: 'pwsh',
      label: 'Run build',
      status: 'running',
      progress: '2/4',
      startedAt: 100,
      output: { total: 42, earliest: 0 },
    })).toEqual({
      id: 'pwsh-1',
      kind: 'pwsh',
      label: 'Run build',
      status: 'running',
      progress: '2/4',
      startedAt: 100,
      outputBytes: 42,
    });
  });

  it('reads the first roster frame and stops following the stream', async () => {
    const started = vi.fn(async () => undefined);
    const listJobs = vi.fn(async function* () {
      yield {
        type: 'rows' as const,
        jobs: [{
          id: 'pwsh-1',
          kind: 'pwsh',
          label: 'Run build',
          status: 'running' as const,
          startedAt: 100,
          output: { total: 10, earliest: 0 },
        }],
      };
      throw new Error('stream should not advance after the first roster frame');
    });
    const service = new DshSessionJobs(makeDb('dsh:session-1'), {
      start: started,
      getClient: () => ({ listJobs, killJob: vi.fn() }),
    } as never);

    await expect(service.listJobs('cowork-1')).resolves.toMatchObject([
      { id: 'pwsh-1', status: 'running', outputBytes: 10 },
    ]);
    expect(started).toHaveBeenCalledOnce();
    expect(listJobs).toHaveBeenCalledWith('session-1');
  });

  it('returns no jobs for a non-DSH session', async () => {
    const started = vi.fn(async () => undefined);
    const service = new DshSessionJobs(makeDb('legacy-session'), {
      start: started,
      getClient: vi.fn(),
    } as never);

    await expect(service.listJobs('cowork-1')).resolves.toEqual([]);
    expect(started).not.toHaveBeenCalled();
  });

  it('kills a job through the owning DSH session', async () => {
    const killJob = vi.fn(async () => ({ outcome: 'requested' as const }));
    const service = new DshSessionJobs(makeDb('dsh:session-1'), {
      start: vi.fn(async () => undefined),
      getClient: () => ({ listJobs: vi.fn(), killJob }),
    } as never);

    await expect(service.killJob('cowork-1', 'pwsh-1')).resolves.toEqual({
      success: true,
      outcome: 'requested',
    });
    expect(killJob).toHaveBeenCalledWith('session-1', 'pwsh-1');
  });
});

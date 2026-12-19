import { describe, expect, it } from 'vitest';

import { DshJobStatus, type DshJobSummary } from '../../../shared/cowork/jobs';
import { SubagentSessionStatus, type SubagentSessionSummary } from '../../types/cowork';
import {
  formatSessionOverviewDuration,
  getSessionOverviewActiveCount,
  groupSessionSubagents,
  sortDshJobsForOverview,
} from './sessionOverviewModel';

const job = (
  id: string,
  status: DshJobSummary['status'],
  startedAt: number,
): DshJobSummary => ({
  id,
  kind: 'pwsh',
  label: id,
  status,
  startedAt,
});

const subagent = (
  id: string,
  status: SubagentSessionSummary['status'],
): SubagentSessionSummary => ({
  id,
  agentId: 'main',
  task: null,
  label: null,
  sessionKey: id,
  childCoworkSessionId: null,
  parentSessionId: 'parent',
  status,
  createdAt: 1,
  endedAt: status === SubagentSessionStatus.Running ? null : 2,
});

describe('session overview model', () => {
  it('sorts active jobs first, then newest first', () => {
    expect(sortDshJobsForOverview([
      job('done-old', DshJobStatus.Completed, 10),
      job('running-new', DshJobStatus.Running, 30),
      job('failed-newer', DshJobStatus.Failed, 40),
      job('stopping', DshJobStatus.Stopping, 20),
    ]).map(item => item.id)).toEqual([
      'running-new',
      'stopping',
      'failed-newer',
      'done-old',
    ]);
  });

  it('counts running subagents and active jobs as active overview items', () => {
    expect(getSessionOverviewActiveCount([
      subagent('running', SubagentSessionStatus.Running),
      subagent('done', SubagentSessionStatus.Done),
    ], [
      job('job-running', DshJobStatus.Running, 1),
      job('job-done', DshJobStatus.Completed, 2),
    ])).toBe(2);
  });

  it('groups subagents by renderer status', () => {
    const groups = groupSessionSubagents([
      subagent('one', SubagentSessionStatus.Running),
      subagent('two', SubagentSessionStatus.Done),
      subagent('three', SubagentSessionStatus.Error),
    ]);
    expect(groups.running.map(item => item.id)).toEqual(['one']);
    expect(groups.done.map(item => item.id)).toEqual(['two']);
    expect(groups.error.map(item => item.id)).toEqual(['three']);
  });

  it('formats compact elapsed durations', () => {
    expect(formatSessionOverviewDuration(0, 49_000, 999_999)).toBe('49s');
    expect(formatSessionOverviewDuration(0, 125_000, 999_999)).toBe('2m');
    expect(formatSessionOverviewDuration(0, 3_725_000, 999_999_999)).toBe('1h');
  });
});

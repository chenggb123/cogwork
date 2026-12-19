import { DshJobStatus, type DshJobSummary } from '../../../shared/cowork/jobs';
import { SubagentSessionStatus, type SubagentSessionSummary } from '../../types/cowork';

export function groupSessionSubagents(subagents: SubagentSessionSummary[]) {
  return {
    running: subagents.filter(subagent => subagent.status === SubagentSessionStatus.Running),
    done: subagents.filter(subagent => subagent.status === SubagentSessionStatus.Done),
    error: subagents.filter(subagent => subagent.status === SubagentSessionStatus.Error),
  };
}

export function isActiveDshJob(job: DshJobSummary): boolean {
  return job.status === DshJobStatus.Running || job.status === DshJobStatus.Stopping;
}

export function sortDshJobsForOverview(jobs: DshJobSummary[]): DshJobSummary[] {
  return [...jobs].sort((left, right) => {
    const activeOrder = Number(isActiveDshJob(right)) - Number(isActiveDshJob(left));
    if (activeOrder !== 0) return activeOrder;
    return right.startedAt - left.startedAt;
  });
}

export function getSessionOverviewActiveCount(
  subagents: SubagentSessionSummary[],
  jobs: DshJobSummary[],
): number {
  return subagents.filter(subagent => subagent.status === SubagentSessionStatus.Running).length
    + jobs.filter(isActiveDshJob).length;
}

export function formatSessionOverviewDuration(
  startedAt: number,
  finishedAt?: number | null,
  now = Date.now(),
): string {
  const elapsed = Math.max(0, (finishedAt ?? now) - startedAt);
  const seconds = Math.floor(elapsed / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

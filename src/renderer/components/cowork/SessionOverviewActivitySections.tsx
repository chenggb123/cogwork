import { CommandLineIcon } from '@heroicons/react/24/outline';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';

import { DshJobStatus, type DshJobSummary } from '../../../shared/cowork/jobs';
import { i18nService } from '../../services/i18n';
import type { RootState } from '../../store';
import {
  SubagentSessionStatus,
  type SubagentSessionSummary,
} from '../../types/cowork';
import {
  getSubagentDisplayInitial,
  getSubagentDisplayName,
  getSubagentTargetAgentName,
} from '../../utils/subagentDisplay';
import SubagentIcon from '../icons/SubagentIcon';
import {
  formatSessionOverviewDuration,
  groupSessionSubagents,
  isActiveDshJob,
  sortDshJobsForOverview,
} from './sessionOverviewModel';

const JOB_STATUS_LABEL_KEYS: Record<DshJobStatus, string> = {
  [DshJobStatus.Running]: 'sessionOverviewJobRunning',
  [DshJobStatus.Stopping]: 'sessionOverviewJobStopping',
  [DshJobStatus.Completed]: 'sessionOverviewJobCompleted',
  [DshJobStatus.Killed]: 'sessionOverviewJobKilled',
  [DshJobStatus.Failed]: 'sessionOverviewJobFailed',
};

const jobStatusTone = (status: DshJobStatus): string => {
  if (status === DshJobStatus.Running) return 'bg-primary/10 text-primary';
  if (status === DshJobStatus.Stopping) return 'bg-amber-500/10 text-amber-700 dark:text-amber-400';
  if (status === DshJobStatus.Completed) return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400';
  if (status === DshJobStatus.Failed) return 'bg-red-500/10 text-red-600 dark:text-red-400';
  return 'bg-surface-raised text-secondary';
};

const subagentStatusTone = (status: SubagentSessionSummary['status']): string => {
  if (status === SubagentSessionStatus.Running) return 'bg-primary/10 text-primary';
  if (status === SubagentSessionStatus.Error) return 'bg-red-500/10 text-red-600 dark:text-red-400';
  return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400';
};

const subagentStatusLabel = (status: SubagentSessionSummary['status']): string => {
  if (status === SubagentSessionStatus.Done) return i18nService.t('subagentCompleted');
  if (status === SubagentSessionStatus.Error) return i18nService.t('subagentError');
  return i18nService.t('subagentPanelRunning');
};

export interface SessionOverviewActivitySectionsProps {
  sessionId?: string;
  subagents: SubagentSessionSummary[];
  subagentsLoading?: boolean;
  onSelectSubagent: (subagent: SubagentSessionSummary) => void;
  jobs: DshJobSummary[];
  jobsLoading?: boolean;
  jobsError?: string | null;
  jobsAvailable?: boolean;
  onKillJob: (jobId: string) => Promise<void>;
}

const SessionOverviewActivitySections: React.FC<SessionOverviewActivitySectionsProps> = ({
  sessionId,
  subagents,
  subagentsLoading = false,
  onSelectSubagent,
  jobs,
  jobsLoading = false,
  jobsError,
  jobsAvailable = false,
  onKillJob,
}) => {
  const [confirmingJobId, setConfirmingJobId] = useState<string | null>(null);
  const [killingJobId, setKillingJobId] = useState<string | null>(null);
  const agents = useSelector((state: RootState) => state.agent.agents);
  const parentAgentId = useSelector(
    (state: RootState) => state.cowork.currentSession?.agentId || state.agent.currentAgentId,
  );
  const groupedSubagents = useMemo(() => groupSessionSubagents(subagents), [subagents]);
  const orderedJobs = useMemo(() => sortDshJobsForOverview(jobs), [jobs]);

  useEffect(() => {
    setConfirmingJobId(null);
    setKillingJobId(null);
  }, [sessionId]);

  useEffect(() => {
    if (!confirmingJobId) return undefined;
    const timer = window.setTimeout(() => setConfirmingJobId(null), 3500);
    return () => window.clearTimeout(timer);
  }, [confirmingJobId]);

  const handleKillJob = useCallback(async (jobId: string) => {
    if (confirmingJobId !== jobId) {
      setConfirmingJobId(jobId);
      return;
    }
    setConfirmingJobId(null);
    setKillingJobId(jobId);
    try {
      await onKillJob(jobId);
    } finally {
      setKillingJobId(current => (current === jobId ? null : current));
    }
  }, [confirmingJobId, onKillJob]);

  return (
    <>
      {jobsAvailable && (
        <section className="mt-3 border-t border-border pt-3">
          <div className="flex items-center gap-2">
            <CommandLineIcon className="h-4 w-4 shrink-0 text-secondary" />
            <h3 className="flex-1 text-[11px] font-medium leading-4 text-muted">
              {i18nService.t('sessionOverviewJobsTitle')}
            </h3>
            {orderedJobs.length > 0 && (
              <span className="rounded-full bg-surface-raised px-1.5 py-0.5 text-[10px] leading-3 text-secondary tabular-nums">
                {orderedJobs.length}
              </span>
            )}
          </div>

          {jobsLoading && orderedJobs.length === 0 ? (
            <div className="py-2.5 text-[11.5px] text-muted">
              {i18nService.t('sessionOverviewJobsLoading')}
            </div>
          ) : jobsError && orderedJobs.length === 0 ? (
            <div className="py-2.5 text-[11.5px] text-secondary">{jobsError}</div>
          ) : orderedJobs.length === 0 ? (
            <div className="py-2.5 text-[11.5px] text-muted">
              {i18nService.t('sessionOverviewJobsEmpty')}
            </div>
          ) : (
            <div className="mt-2 space-y-1.5">
              {jobsError && (
                <div className="rounded-lg bg-red-500/10 px-2 py-1.5 text-[10.5px] text-red-600 dark:text-red-400">
                  {jobsError}
                </div>
              )}
              {orderedJobs.map(job => {
                const active = isActiveDshJob(job);
                const killing = killingJobId === job.id;
                const confirming = confirmingJobId === job.id;
                return (
                  <div key={job.id} className="rounded-xl border border-border bg-background/50 px-2.5 py-2">
                    <div className="flex min-w-0 items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12px] font-medium text-foreground" title={job.label}>
                          {job.label || job.kind}
                        </div>
                        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[10.5px] text-muted">
                          <span className="rounded bg-surface-raised px-1 py-0.5 font-mono text-[10px] text-secondary">
                            {job.kind}
                          </span>
                          <span className="truncate">
                            {job.progress || job.detail || formatSessionOverviewDuration(job.startedAt, job.finishedAt)}
                          </span>
                        </div>
                      </div>
                      <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${jobStatusTone(job.status)}`}>
                        {i18nService.t(JOB_STATUS_LABEL_KEYS[job.status])}
                      </span>
                    </div>
                    {active && (
                      <div className="mt-1.5 flex justify-end">
                        <button
                          type="button"
                          disabled={killing}
                          onClick={() => { void handleKillJob(job.id); }}
                          className={`rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-colors disabled:opacity-50 ${
                            confirming
                              ? 'bg-red-500/10 text-red-600 hover:bg-red-500/15 dark:text-red-400'
                              : 'text-secondary hover:bg-surface-raised hover:text-foreground'
                          }`}
                        >
                          {i18nService.t(
                            killing
                              ? 'sessionOverviewJobStopping'
                              : confirming
                                ? 'sessionOverviewJobConfirmStop'
                                : 'sessionOverviewJobStop',
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      <section className="mt-3 border-t border-border pt-3">
        <div className="flex items-center gap-2">
          <SubagentIcon className="h-4 w-4 shrink-0 text-secondary" />
          <h3 className="flex-1 text-[11px] font-medium leading-4 text-muted">
            {i18nService.t('sessionOverviewSubagentsTitle')}
          </h3>
          {subagents.length > 0 && (
            <span className="rounded-full bg-surface-raised px-1.5 py-0.5 text-[10px] leading-3 text-secondary tabular-nums">
              {subagents.length}
            </span>
          )}
        </div>

        {subagentsLoading && subagents.length === 0 ? (
          <div className="py-2.5 text-[11.5px] text-muted">{i18nService.t('loading')}</div>
        ) : subagents.length === 0 ? (
          <div className="py-2.5 text-[11.5px] text-muted">
            {i18nService.t('sessionOverviewSubagentsEmpty')}
          </div>
        ) : (
          <div className="mt-1.5 space-y-0.5">
            {[...groupedSubagents.running, ...groupedSubagents.error, ...groupedSubagents.done]
              .map(subagent => {
                const displayName = getSubagentDisplayName(subagent, agents);
                const targetName = getSubagentTargetAgentName(subagent, agents, parentAgentId);
                const showTarget = Boolean(targetName && targetName !== displayName);
                return (
                  <button
                    key={subagent.id}
                    type="button"
                    onClick={() => onSelectSubagent(subagent)}
                    className="group flex w-full min-w-0 items-center gap-2.5 rounded-xl px-1.5 py-2 text-left transition-colors hover:bg-surface-raised"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary">
                      {getSubagentDisplayInitial(subagent, agents, parentAgentId)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-[12px] font-medium text-foreground">{displayName}</span>
                        {showTarget && (
                          <span className="shrink-0 rounded bg-surface-raised px-1 py-0.5 text-[9.5px] text-secondary">
                            {targetName}
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 block truncate text-[10.5px] text-secondary">
                        {subagent.task?.trim() || i18nService.t('sessionOverviewSubagentOpen')}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-0.5">
                      <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${subagentStatusTone(subagent.status)}`}>
                        {subagentStatusLabel(subagent.status)}
                      </span>
                      <span className="text-[10px] text-muted tabular-nums">
                        {formatSessionOverviewDuration(
                          subagent.createdAt,
                          subagent.status === SubagentSessionStatus.Running ? null : subagent.endedAt,
                        )}
                      </span>
                    </span>
                  </button>
                );
              })}
          </div>
        )}
      </section>
    </>
  );
};

export default SessionOverviewActivitySections;

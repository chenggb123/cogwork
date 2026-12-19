import {
  CheckCircleIcon,
  ChevronRightIcon,
  ExclamationTriangleIcon,
  MinusCircleIcon,
  XCircleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';

import { TaskStatus } from '../../../scheduledTask/constants';
import { hasRunDeliveryFailure } from '../../../scheduledTask/runDelivery';
import { createRunFilter } from '../../../scheduledTask/runFilter';
import type { RunFilter, ScheduledTask, ScheduledTaskRun } from '../../../scheduledTask/types';
import { i18nService } from '../../services/i18n';
import { scheduledTaskService } from '../../services/scheduledTask';
import { RootState } from '../../store';
import { getFilterAnalyticsParams, getRunAnalyticsParams, getTaskAnalyticsParams, reportScheduledTaskAction } from './analytics';
import DateInput from './DateInput';
import RunSessionModal from './RunSessionModal';
import { formatDateTime, formatDuration } from './utils';

interface TaskRunHistoryProps {
  task: ScheduledTask;
  runs: ScheduledTaskRun[];
}

const STATUS_OPTIONS = [
  TaskStatus.Success,
  TaskStatus.Error,
  TaskStatus.Skipped,
  TaskStatus.Stopped,
  TaskStatus.Running,
] as const;

const statusLabelKeys: Record<TaskStatus, string> = {
  [TaskStatus.Success]: 'scheduledTasksStatusSuccess',
  [TaskStatus.Error]: 'scheduledTasksStatusError',
  [TaskStatus.Skipped]: 'scheduledTasksStatusSkipped',
  [TaskStatus.Stopped]: 'scheduledTasksStatusStopped',
  [TaskStatus.Running]: 'scheduledTasksStatusRunning',
};

const RunStatusIcon: React.FC<{ status: TaskStatus }> = ({ status }) => {
  if (status === TaskStatus.Running) {
    return (
      <svg className="h-4 w-4 shrink-0 animate-spin text-blue-500" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" className="opacity-25" />
        <path d="M4 12a8 8 0 018-8" stroke="currentColor" strokeWidth="4" strokeLinecap="round" className="opacity-75" />
      </svg>
    );
  }
  if (status === TaskStatus.Success) {
    return <CheckCircleIcon className="h-4 w-4 shrink-0 text-green-500" />;
  }
  if (status === TaskStatus.Error) {
    return <XCircleIcon className="h-4 w-4 shrink-0 text-red-500" />;
  }
  return <MinusCircleIcon className="h-4 w-4 shrink-0 text-yellow-500" />;
};

const EMPTY_FILTER: RunFilter = {};

const TaskRunHistory: React.FC<TaskRunHistoryProps> = ({ task, runs }) => {
  const taskId = task.id;
  const availableModels = useSelector((state: RootState) => state.model.availableModels);
  const hasMore = useSelector(
    (state: RootState) => state.scheduledTask.runsHasMore[taskId] ?? false,
  );
  const [viewingRun, setViewingRun] = useState<ScheduledTaskRun | null>(null);
  const [filter, setFilter] = useState<RunFilter>(EMPTY_FILTER);

  const hasActiveFilter = Boolean(filter.startDate || filter.endDate || filter.status);

  const displayedRuns = useMemo(
    () => (hasActiveFilter ? runs.filter(createRunFilter(filter)) : runs),
    [runs, filter, hasActiveFilter],
  );
  const taskAnalyticsParams = useMemo(
    () => getTaskAnalyticsParams(task, availableModels),
    [availableModels, task],
  );

  const loadInitial = useCallback(
    (f: RunFilter) => {
      scheduledTaskService.loadRuns(taskId, 20, 0, f);
    },
    [taskId],
  );

  useEffect(() => {
    loadInitial(filter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFilterChange = (newFilter: RunFilter) => {
    setFilter(newFilter);
    loadInitial(newFilter);
  };

  const handleClearFilter = () => {
    reportScheduledTaskAction('task_history_filter_clear', {
      source: 'scheduled_task_history',
      resultCount: displayedRuns.length,
      ...taskAnalyticsParams,
      ...getFilterAnalyticsParams(filter),
    });
    handleFilterChange(EMPTY_FILTER);
  };

  const handleStatusToggle = (status: TaskStatus) => {
    const nextFilter = {
      ...filter,
      status: filter.status === status ? undefined : status,
    };
    reportScheduledTaskAction('task_history_filter_status', {
      source: 'scheduled_task_history',
      targetStatus: status,
      selected: nextFilter.status === status,
      resultCount: displayedRuns.length,
      ...taskAnalyticsParams,
      ...getFilterAnalyticsParams(nextFilter),
    });
    handleFilterChange(nextFilter);
  };

  const handleLoadMore = async () => {
    reportScheduledTaskAction('task_history_load_more', {
      source: 'scheduled_task_history',
      loadedCount: runs.length,
      ...taskAnalyticsParams,
      ...getFilterAnalyticsParams(filter),
    });
    await scheduledTaskService.loadRuns(taskId, 50, runs.length, filter);
  };

  const handleDateFilterChange = (newFilter: RunFilter) => {
    reportScheduledTaskAction('task_history_filter_date', {
      source: 'scheduled_task_history',
      resultCount: displayedRuns.length,
      ...taskAnalyticsParams,
      ...getFilterAnalyticsParams(newFilter),
    });
    handleFilterChange(newFilter);
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {STATUS_OPTIONS.map(status => {
          const isActive = filter.status === status;
          return (
            <button
              key={status}
              type="button"
              aria-pressed={isActive}
              onClick={() => handleStatusToggle(status)}
              className={`h-7 rounded-lg px-2.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 ${
                isActive
                  ? 'bg-surface-raised text-foreground'
                  : 'text-secondary hover:bg-surface-raised hover:text-foreground'
              }`}
            >
              {i18nService.t(statusLabelKeys[status])}
            </button>
          );
        })}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        <div className="flex items-center gap-1.5">
          <DateInput
            value={filter.startDate ?? ''}
            max={filter.endDate}
            onChange={v => handleDateFilterChange({ ...filter, startDate: v || undefined })}
            placeholder={i18nService.t('scheduledTasksFilterStartDate')}
          />
          <span className="text-xs text-secondary/50">–</span>
          <DateInput
            value={filter.endDate ?? ''}
            min={filter.startDate}
            onChange={v => handleDateFilterChange({ ...filter, endDate: v || undefined })}
            placeholder={i18nService.t('scheduledTasksFilterEndDate')}
          />
        </div>
        {hasActiveFilter && (
          <button
            type="button"
            onClick={handleClearFilter}
            className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs text-secondary transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
            title={i18nService.t('scheduledTasksFilterClear')}
          >
            <XMarkIcon className="h-3 w-3" />
            {i18nService.t('scheduledTasksFilterClear')}
          </button>
        )}
      </div>

      {displayedRuns.length === 0 ? (
        <div className="flex flex-col items-center py-12 text-center text-sm text-secondary" role="status">
          <CheckCircleIcon className="mb-3 h-6 w-6 text-secondary/40" />
          {hasActiveFilter
            ? i18nService.t('scheduledTasksFilterNoResults')
            : i18nService.t('scheduledTasksNoRuns')}
        </div>
      ) : (
        <div className="relative">
          {displayedRuns.length > 1 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-4 left-[9px] top-4 w-px bg-border"
            />
          )}
          <div className="space-y-0.5">
          {displayedRuns.map(run => {
            const deliveryFailed = hasRunDeliveryFailure(run, task.delivery);
            const canView = Boolean(run.sessionId || run.sessionKey || run.summary || run.error || deliveryFailed);
            const statusTone =
              run.status === TaskStatus.Success
                ? 'text-green-600 dark:text-green-400'
                : run.status === TaskStatus.Error
                  ? 'text-red-600 dark:text-red-400'
                  : run.status === TaskStatus.Running
                    ? 'text-primary'
                    : 'text-secondary';
            return (
              <button
                key={run.id}
                type="button"
                disabled={!canView}
                onClick={() => {
                  reportScheduledTaskAction('task_history_view_session', {
                    source: 'scheduled_task_history',
                    ...taskAnalyticsParams,
                    ...getRunAnalyticsParams(run),
                  });
                  setViewingRun(run);
                }}
                className="group relative flex w-full items-start gap-3 rounded-xl px-2 py-2.5 text-left transition-colors enabled:cursor-pointer enabled:hover:bg-surface-raised/80 disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/30"
              >
                <span className="relative z-10 mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-background">
                  {deliveryFailed
                    ? <ExclamationTriangleIcon className="h-4 w-4 text-amber-500" />
                    : <RunStatusIcon status={run.status} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <time
                      dateTime={run.startedAt}
                      className="text-sm font-medium leading-[22px] text-foreground"
                    >
                      {formatDateTime(new Date(run.startedAt))}
                    </time>
                    <span className={`text-xs ${statusTone}`}>
                      {i18nService.t(statusLabelKeys[run.status])}
                    </span>
                  </span>
                  {deliveryFailed && (
                    <span className="mt-1 block text-[13px] leading-5 text-amber-600 dark:text-amber-400">
                      {i18nService.t(run.status === TaskStatus.Success
                        ? 'scheduledTasksReportReadyDeliveryFailed' : 'scheduledTasksDeliveryFailed')}
                    </span>
                  )}
                  {run.status === TaskStatus.Error && run.error && (
                    <span
                      className="mt-1 line-clamp-2 break-words text-[13px] leading-5 text-red-500"
                      title={run.error}
                    >
                      {run.error}
                    </span>
                  )}
                  {run.summary && !deliveryFailed && run.status !== TaskStatus.Error && (
                    <span className="mt-1 line-clamp-2 break-words text-[13px] leading-5 text-secondary">
                      {run.summary}
                    </span>
                  )}
                </span>
                <span className="ml-auto flex shrink-0 items-start gap-2 pt-0.5">
                  {run.durationMs !== null && (
                    <span className="text-xs leading-5 tabular-nums text-secondary">
                      {formatDuration(run.durationMs)}
                    </span>
                  )}
                  {canView && (
                    <ChevronRightIcon className="mt-1 h-3.5 w-3.5 text-secondary/45 transition-transform group-hover:translate-x-0.5" />
                  )}
                </span>
              </button>
            );
          })}
          </div>
        </div>
      )}

      {hasMore && (
        <button
          type="button"
          onClick={handleLoadMore}
          className="mt-3 h-8 w-full rounded-lg text-[13px] text-secondary transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        >
          {i18nService.t('scheduledTasksLoadMore')}
        </button>
      )}

      {viewingRun && (
        <RunSessionModal
          taskName={task.name}
          runStartedAt={viewingRun.startedAt}
          sessionId={viewingRun.sessionId}
          sessionKey={viewingRun.sessionKey}
          runSummary={viewingRun.summary}
          runError={viewingRun.error}
          run={viewingRun}
          task={task}
          onClose={() => setViewingRun(null)}
        />
      )}
    </div>
  );
};

export default TaskRunHistory;

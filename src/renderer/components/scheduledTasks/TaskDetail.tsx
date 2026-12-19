import {
  ChevronRightIcon,
  EllipsisVerticalIcon,
  PauseIcon,
  PlayIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { parseManagedSessionKey } from '@shared/cowork/managedSessionKey';
import React, { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import {
  DeliveryMode,
  SessionReuseMode,
  SessionTarget,
  TaskStatus,
} from '../../../scheduledTask/constants';
import type {
  ScheduledTask,
  ScheduledTaskChannelOption,
  ScheduledTaskConversationOption,
} from '../../../scheduledTask/types';
import { i18nService } from '../../services/i18n';
import { scheduledTaskService } from '../../services/scheduledTask';
import { RootState } from '../../store';
import { setViewMode } from '../../store/slices/scheduledTaskSlice';
import EditIcon from '../icons/EditIcon';
import TrashIcon from '../icons/TrashIcon';
import { getTaskAnalyticsParams, reportScheduledTaskAction } from './analytics';
import TaskRunHistory from './TaskRunHistory';
import {
  channelOptionMatchesSelection,
  formatDateTimeMinute,
  formatDeliveryLabel,
  formatDuration,
  formatElapsedDuration,
  formatNextRunRelative,
  formatScheduleLabel,
  getTaskDisplayStatus,
  TaskDisplayStatus,
} from './utils';

const TaskDetailTab = {
  Rule: 'rule',
  Records: 'records',
} as const;
type TaskDetailTab = typeof TaskDetailTab[keyof typeof TaskDetailTab];

const lastRunStatusLabelKeys: Record<TaskStatus, string> = {
  [TaskStatus.Success]: 'scheduledTasksStatusSuccess',
  [TaskStatus.Error]: 'scheduledTasksStatusError',
  [TaskStatus.Skipped]: 'scheduledTasksStatusSkipped',
  [TaskStatus.Stopped]: 'scheduledTasksStatusStopped',
  [TaskStatus.Running]: 'scheduledTasksStatusRunning',
};

const lastRunStatusTones: Record<TaskStatus, string> = {
  [TaskStatus.Success]: 'text-green-600 dark:text-green-400',
  [TaskStatus.Error]: 'text-red-600 dark:text-red-400',
  [TaskStatus.Skipped]: 'text-yellow-600 dark:text-yellow-400',
  [TaskStatus.Stopped]: 'text-secondary',
  [TaskStatus.Running]: 'text-primary',
};

interface DetailRowProps {
  label: string;
  children: React.ReactNode;
  mono?: boolean;
}

const DetailRow: React.FC<DetailRowProps> = ({ label, children, mono = false }) => (
  <div className="flex min-h-12 items-center justify-between gap-4 px-3 py-2">
    <span className="shrink-0 text-sm text-foreground">{label}</span>
    <span
      className={`min-w-0 truncate text-right text-sm text-secondary ${
        mono ? 'font-mono text-xs' : ''
      }`}
    >
      {children}
    </span>
  </div>
);

interface TaskDetailProps {
  task: ScheduledTask;
  onClose: () => void;
  onRequestDelete: (taskId: string, taskName: string, source?: string) => void;
  initialTab?: 'rule' | 'records';
  onOpenSession?: (sessionId: string) => void;
}

const TaskDetail: React.FC<TaskDetailProps> = ({
  task,
  onClose,
  onRequestDelete,
  initialTab = 'rule',
  onOpenSession,
}) => {
  const dispatch = useDispatch();
  const runs = useSelector((state: RootState) => state.scheduledTask.runs[task.id] ?? []);
  const availableModels = useSelector((state: RootState) => state.model.availableModels);
  const [activeTab, setActiveTab] = React.useState<TaskDetailTab>(
    initialTab === 'records' ? TaskDetailTab.Records : TaskDetailTab.Rule,
  );
  const [menuOpen, setMenuOpen] = React.useState(false);
  const actionsRef = React.useRef<HTMLDivElement>(null);
  const linkedSessionId = task.sessionTarget === SessionTarget.Main
    ? (parseManagedSessionKey(task.sessionKey)?.sessionId ?? '')
    : '';
  const [linkedSessionTitle, setLinkedSessionTitle] = React.useState<string | null>(null);
  const [linkedSessionAvailable, setLinkedSessionAvailable] = React.useState(
    Boolean(linkedSessionId),
  );

  React.useEffect(() => {
    let cancelled = false;
    setLinkedSessionTitle(null);
    setLinkedSessionAvailable(Boolean(linkedSessionId));
    const coworkApi = window.electron?.cowork;
    if (!linkedSessionId || !coworkApi?.getSession) return undefined;
    void coworkApi.getSession(linkedSessionId).then((result) => {
      if (cancelled) return;
      if (result.success && result.session) {
        setLinkedSessionTitle(result.session.title);
        setLinkedSessionAvailable(true);
      } else {
        setLinkedSessionAvailable(false);
      }
    }).catch(() => {
      if (!cancelled) setLinkedSessionAvailable(false);
    });
    return () => {
      cancelled = true;
    };
  }, [linkedSessionId]);

  const displayStatus = getTaskDisplayStatus(task);
  const isRunning = displayStatus === TaskDisplayStatus.Running;
  const runningAtMs = task.state.runningAtMs;
  const showRunningBanner = isRunning && Boolean(runningAtMs);
  const [nowMs, setNowMs] = useState(() => Date.now());

  React.useEffect(() => {
    setActiveTab(initialTab === 'records' ? TaskDetailTab.Records : TaskDetailTab.Rule);
    setMenuOpen(false);
  }, [initialTab, task.id]);

  useEffect(() => {
    if (!runningAtMs) return;
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [runningAtMs]);

  useEffect(() => {
    void scheduledTaskService.loadRuns(task.id);
  }, [task.id]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (actionsRef.current && !actionsRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleViewportChange = () => setMenuOpen(false);
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('resize', handleViewportChange);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('resize', handleViewportChange);
    };
  }, [menuOpen]);

  const {
    mode: deliveryMode,
    channel: deliveryChannel,
    accountId: deliveryAccountId,
    to: deliveryTo,
  } = task.delivery;
  const [deliveryChannels, setDeliveryChannels] = useState<ScheduledTaskChannelOption[]>([]);
  const [deliveryConversations, setDeliveryConversations] = useState<
    ScheduledTaskConversationOption[]
  >([]);

  useEffect(() => {
    setDeliveryChannels([]);
    setDeliveryConversations([]);
    if (!deliveryChannel || deliveryMode === DeliveryMode.Webhook) return;
    let cancelled = false;
    void (async () => {
      const channels = await scheduledTaskService.listChannels();
      if (cancelled) return;
      setDeliveryChannels(channels);
      if (!deliveryTo) return;
      const matched = channels.find(option =>
        channelOptionMatchesSelection(option, deliveryChannel, deliveryAccountId),
      );
      const conversations = await scheduledTaskService.listChannelConversations(
        deliveryChannel,
        deliveryAccountId,
        matched?.filterAccountId ?? deliveryAccountId,
      );
      if (!cancelled) setDeliveryConversations(conversations);
    })();
    return () => {
      cancelled = true;
    };
  }, [deliveryChannel, deliveryAccountId, deliveryTo, deliveryMode]);

  const wasRunningRef = useRef(Boolean(runningAtMs));
  useEffect(() => {
    const isRunningNow = Boolean(runningAtMs);
    if (wasRunningRef.current !== isRunningNow) {
      wasRunningRef.current = isRunningNow;
      void scheduledTaskService.loadRuns(task.id);
    }
  }, [runningAtMs, task.id]);

  const analyticsParams = React.useMemo(
    () => getTaskAnalyticsParams(task, availableModels),
    [availableModels, task],
  );

  const handleEdit = React.useCallback(() => {
    setMenuOpen(false);
    reportScheduledTaskAction('detail_edit', {
      source: 'scheduled_task_detail',
      ...analyticsParams,
    });
    dispatch(setViewMode('edit'));
  }, [analyticsParams, dispatch]);

  const handleRunManually = React.useCallback(async () => {
    setMenuOpen(false);
    reportScheduledTaskAction('detail_run_manually', {
      source: 'scheduled_task_detail',
      ...analyticsParams,
    });
    try {
      await scheduledTaskService.runManually(task.id);
      reportScheduledTaskAction('detail_run_manually_success', {
        source: 'scheduled_task_detail',
        result: 'success',
        ...analyticsParams,
      });
    } catch {
      reportScheduledTaskAction('detail_run_manually_failed', {
        source: 'scheduled_task_detail',
        result: 'failed',
        errorCode: 'run_manually_failed',
        ...analyticsParams,
      });
    }
  }, [analyticsParams, task.id]);

  const handleToggle = React.useCallback(async () => {
    const targetEnabled = !task.enabled;
    reportScheduledTaskAction('toggle_enabled', {
      source: 'scheduled_task_detail',
      targetEnabled,
      ...analyticsParams,
    });
    try {
      await scheduledTaskService.toggleTask(task.id, targetEnabled);
      reportScheduledTaskAction('toggle_enabled_success', {
        source: 'scheduled_task_detail',
        targetEnabled,
        result: 'success',
        ...analyticsParams,
      });
    } catch {
      reportScheduledTaskAction('toggle_enabled_failed', {
        source: 'scheduled_task_detail',
        targetEnabled,
        result: 'failed',
        errorCode: 'toggle_failed',
        ...analyticsParams,
      });
    }
  }, [analyticsParams, task.enabled, task.id]);

  const promptText =
    task.payload.kind === 'systemEvent' ? task.payload.text : task.payload.message;
  const deliveryLabel = formatDeliveryLabel(task.delivery, {
    conversations: deliveryConversations,
    channels: deliveryChannels,
  });
  const taskModelRef = task.payload.kind === 'agentTurn' ? task.payload.model : undefined;
  const taskModelLabel = taskModelRef
    ? (() => {
        const bareId = taskModelRef.includes('/')
          ? taskModelRef.slice(taskModelRef.indexOf('/') + 1)
          : taskModelRef;
        return availableModels.find(model => model.id === bareId)?.name ?? bareId;
      })()
    : undefined;
  const workingDirectory =
    task.payload.kind === 'agentTurn' ? task.payload.workingDirectory : undefined;

  const lastStatus = task.state.lastStatus;
  const nextRunRelative = formatNextRunRelative(task.state.nextRunAtMs);
  const showErrorBanner = Boolean(task.state.lastError && lastStatus === TaskStatus.Error);
  const showConsecutiveWarning = task.state.consecutiveErrors >= 2;
  const nextRunLine = !task.enabled
    ? `${i18nService.t('scheduledTasksFilterPaused')} · ${formatScheduleLabel(task.schedule)}`
    : task.state.nextRunAtMs
      ? `${i18nService.t('scheduledTasksNextRun')} ${formatDateTimeMinute(new Date(task.state.nextRunAtMs))}${
          nextRunRelative ? ` · ${nextRunRelative}` : ''
        }`
      : formatScheduleLabel(task.schedule);

  const iconButtonClass =
    'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30';
  const menuItemClass =
    'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-45';

  return (
    <aside
      className="flex min-h-0 min-w-0 flex-[0_0_47%] flex-col overflow-hidden border-l border-border bg-background max-[760px]:flex-[1_1_100%] max-[760px]:border-l-0"
      aria-label={i18nService.t('scheduledTasksDetail')}
      onKeyDown={event => {
        if (event.key !== 'Escape') return;
        if (menuOpen) {
          event.stopPropagation();
          setMenuOpen(false);
          return;
        }
        const target = event.target as HTMLElement | null;
        if (target?.closest('input, textarea, select')) return;
        event.stopPropagation();
        onClose();
      }}
    >
      <div className="flex h-11 min-h-11 shrink-0 items-center justify-between gap-5 border-b border-border px-5">
        <div
          role="tablist"
          aria-label={i18nService.t('scheduledTasksDetail')}
          className="flex h-full min-w-0 flex-1 items-center gap-7"
        >
          {([TaskDetailTab.Rule, TaskDetailTab.Records] as const).map(tab => {
            const selected = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab)}
                className={`relative h-full shrink-0 border-b-2 px-0 pt-0.5 text-[13px] font-medium leading-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/30 ${
                  selected
                    ? 'border-primary text-primary'
                    : 'border-transparent text-secondary hover:text-foreground'
                }`}
              >
                {i18nService.t(
                  tab === TaskDetailTab.Rule
                    ? 'scheduledTasksRuleTab'
                    : 'scheduledTasksRecordsTab',
                )}
              </button>
            );
          })}
        </div>

        <div ref={actionsRef} className="relative flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => void handleToggle()}
            title={i18nService.t(
              task.enabled ? 'scheduledTasksPauseTask' : 'scheduledTasksResumeTask',
            )}
            aria-label={i18nService.t(
              task.enabled ? 'scheduledTasksPauseTask' : 'scheduledTasksResumeTask',
            )}
            className={iconButtonClass}
          >
            {task.enabled ? <PauseIcon className="h-4 w-4" /> : <PlayIcon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMenuOpen(open => !open)}
            title={i18nService.t('scheduledTasksMoreActions')}
            aria-label={i18nService.t('scheduledTasksMoreActions')}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            className={iconButtonClass}
          >
            <EllipsisVerticalIcon className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title={i18nService.t('scheduledTasksCloseDetail')}
            aria-label={i18nService.t('scheduledTasksCloseDetail')}
            className={iconButtonClass}
          >
            <XMarkIcon className="h-4 w-4" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-9 top-[calc(100%+6px)] z-30 w-40 rounded-[10px] border border-border bg-surface p-1 shadow-lg"
            >
              <button
                type="button"
                role="menuitem"
                disabled={isRunning}
                onClick={() => void handleRunManually()}
                className={`${menuItemClass} text-foreground`}
              >
                <PlayIcon className="h-4 w-4 text-secondary" />
                {i18nService.t('scheduledTasksRun')}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={handleEdit}
                className={`${menuItemClass} text-foreground`}
              >
                <EditIcon className="h-4 w-4 text-secondary" />
                {i18nService.t('scheduledTasksEdit')}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onRequestDelete(task.id, task.name, 'scheduled_task_detail');
                }}
                className={`${menuItemClass} text-red-500 dark:text-red-400`}
              >
                <TrashIcon className="h-4 w-4" />
                {i18nService.t('scheduledTasksDelete')}
              </button>
            </div>
          )}
        </div>
      </div>

      {activeTab === TaskDetailTab.Rule ? (
        <div
          role="tabpanel"
          className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]"
        >
          <div className="px-5 pb-7 pt-5">
            <header>
              <h2 className="m-0 break-words text-[20px] font-medium leading-7 text-foreground">
                {task.name}
              </h2>
              <p className="mt-0.5 min-h-5 break-words text-[13px] leading-5 text-secondary">
                {nextRunLine}
              </p>
            </header>

            {showRunningBanner && runningAtMs && (
              <div className="mt-4 flex items-center gap-2 rounded-[10px] border border-primary/20 bg-primary/5 px-3 py-2 text-sm text-primary">
                <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" className="opacity-25" />
                  <path d="M4 12a8 8 0 018-8" stroke="currentColor" strokeWidth="4" strokeLinecap="round" className="opacity-75" />
                </svg>
                {i18nService
                  .t('scheduledTasksRunningFor')
                  .replace('{duration}', formatElapsedDuration(nowMs - runningAtMs))}
              </div>
            )}

            {task.requiresOriginReview && (
              <div className="mt-4 rounded-[10px] border border-amber-500/25 bg-amber-500/[0.07] px-3 py-2 text-xs leading-5 text-amber-700 dark:text-amber-400">
                {i18nService.t('scheduledTasksLegacyOrigin')}
              </div>
            )}

            {task.description && (
              <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-6 text-secondary">
                {task.description}
              </p>
            )}

            <section className="mt-6">
              <h3 className="mb-2 text-[13px] font-medium leading-5 text-foreground">
                {i18nService.t('scheduledTasksPrompt')}
              </h3>
              <div className="min-h-[112px] max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded-[10px] border border-border bg-surface px-3 py-2.5 text-sm leading-6 text-foreground">
                {promptText}
              </div>
            </section>

            <section className="mt-6">
              <h3 className="mb-2 text-[13px] font-medium leading-5 text-foreground">
                {i18nService.t('scheduledTasksConfiguration')}
              </h3>
              <div className="divide-y divide-border/65 rounded-[10px] border border-border bg-surface">
                <DetailRow label={i18nService.t('scheduledTasksSchedule')}>
                  {formatScheduleLabel(task.schedule)}
                </DetailRow>
                {taskModelLabel && (
                  <DetailRow label={i18nService.t('scheduledTasksDetailModel')}>
                    {taskModelLabel}
                  </DetailRow>
                )}
                <DetailRow label={i18nService.t('scheduledTasksDetailNotify')}>
                  <span title={deliveryLabel}>{deliveryLabel}</span>
                </DetailRow>
                {workingDirectory && (
                  <DetailRow
                    label={i18nService.t('scheduledTasksWorkingDirectory')}
                    mono
                  >
                    <span title={workingDirectory}>{workingDirectory}</span>
                  </DetailRow>
                )}
                {!linkedSessionId && (
                  <DetailRow label={i18nService.t('scheduledTasksFormExecutionTarget')}>
                    {task.sessionMode === SessionReuseMode.NewEachRun
                      ? i18nService.t('scheduledTasksFormExecutionFresh')
                      : i18nService.t('scheduledTasksFormExecutionReuse')}
                  </DetailRow>
                )}
                {linkedSessionId && (
                  <DetailRow label={i18nService.t('scheduledTasksFormLinkedSession')}>
                    {linkedSessionAvailable ? (
                      onOpenSession ? (
                        <button
                          type="button"
                          onClick={() => onOpenSession(linkedSessionId)}
                          title={i18nService.t('scheduledTasksFormLinkedSessionOpen')}
                          className="inline-flex min-w-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-sm text-foreground transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
                        >
                          <span className="truncate">
                            {linkedSessionTitle ?? linkedSessionId}
                          </span>
                          <ChevronRightIcon className="h-3.5 w-3.5 shrink-0 text-secondary" />
                        </button>
                      ) : (
                        <span className="truncate">{linkedSessionTitle ?? linkedSessionId}</span>
                      )
                    ) : (
                      <span className="text-secondary">
                        {i18nService.t('scheduledTasksFormLinkedSessionMissing')}
                      </span>
                    )}
                  </DetailRow>
                )}
                {task.sessionKey && !linkedSessionId && (
                  <DetailRow label={i18nService.t('scheduledTasksSessionKey')} mono>
                    <span title={task.sessionKey}>{task.sessionKey}</span>
                  </DetailRow>
                )}
              </div>
            </section>

            <section className="mt-6">
              <h3 className="mb-2 text-[13px] font-medium leading-5 text-foreground">
                {i18nService.t('scheduledTasksStatus')}
              </h3>
              <div className="divide-y divide-border/65 rounded-[10px] border border-border bg-surface">
                <DetailRow label={i18nService.t('scheduledTasksLastRun')}>
                  {lastStatus ? (
                    <>
                      <span className={`font-medium ${lastRunStatusTones[lastStatus]}`}>
                        {i18nService.t(lastRunStatusLabelKeys[lastStatus])}
                      </span>
                      {task.state.lastRunAtMs && (
                        <span className="ml-1.5 text-xs text-secondary">
                          {formatDateTimeMinute(new Date(task.state.lastRunAtMs))}
                        </span>
                      )}
                    </>
                  ) : (
                    i18nService.t('scheduledTasksStatusNever')
                  )}
                </DetailRow>
                <DetailRow label={i18nService.t('scheduledTasksLastDuration')}>
                  {formatDuration(task.state.lastDurationMs)}
                </DetailRow>
              </div>

              {showErrorBanner && (
                <div className="mt-3 break-words rounded-[10px] border border-red-500/20 bg-red-500/[0.06] px-3 py-2 text-xs leading-5 text-red-600 dark:text-red-400">
                  {task.state.lastError}
                </div>
              )}
              {showConsecutiveWarning && (
                <div className="mt-2 rounded-[10px] border border-yellow-500/20 bg-yellow-500/[0.06] px-3 py-2 text-xs leading-5 text-yellow-700 dark:text-yellow-400">
                  {i18nService
                    .t('scheduledTasksConsecutiveErrorsHint')
                    .replace('{count}', String(task.state.consecutiveErrors))}
                </div>
              )}
            </section>
          </div>
        </div>
      ) : (
        <div
          role="tabpanel"
          className="min-h-0 flex-1 overflow-y-auto px-5 pb-7 pt-5 [scrollbar-gutter:stable]"
        >
          <TaskRunHistory task={task} runs={runs} />
        </div>
      )}
    </aside>
  );
};

export default TaskDetail;

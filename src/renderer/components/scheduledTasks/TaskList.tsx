import { XCircleIcon as XCircleIconSolid } from '@heroicons/react/20/solid';
import {
  ChevronDownIcon,
  ClockIcon,
  DocumentTextIcon,
  PlusIcon,
} from '@heroicons/react/24/outline';
import React from 'react';
import { useSelector } from 'react-redux';

import { ScheduledTaskDataStatus } from '../../../scheduledTask/constants';
import type { ScheduledTask } from '../../../scheduledTask/types';
import { i18nService } from '../../services/i18n';
import { scheduledTaskService } from '../../services/scheduledTask';
import { RootState } from '../../store';
import SearchIcon from '../icons/SearchIcon';
import { getTaskAnalyticsParams, reportScheduledTaskAction } from './analytics';
import ScheduledTaskDataState from './ScheduledTaskDataState';
import ScheduledTaskTemplatePickerModal from './ScheduledTaskTemplatePickerModal';
import {
  SCHEDULED_TASK_TEMPLATES,
  type ScheduledTaskTemplate,
} from './taskTemplates';
import {
  formatDateTimeMinute,
  formatNextRunRelative,
  formatScheduleLabel,
  getTaskPromptText,
} from './utils';

const TaskFilter = {
  Enabled: 'enabled',
  Paused: 'paused',
  All: 'all',
} as const;
type TaskFilter = typeof TaskFilter[keyof typeof TaskFilter];

const TASK_FILTER_ORDER: readonly TaskFilter[] = [
  TaskFilter.Enabled,
  TaskFilter.Paused,
  TaskFilter.All,
];

interface TaskListProps {
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onCreateNew: () => void;
  onCreateFromTemplate: (template: ScheduledTaskTemplate) => void;
}

const TaskList: React.FC<TaskListProps> = ({
  selectedTaskId,
  onSelectTask,
  onCreateNew,
  onCreateFromTemplate,
}) => {
  const tasks = useSelector((state: RootState) => state.scheduledTask.tasks);
  const status = useSelector((state: RootState) => state.scheduledTask.taskListStatus);
  const error = useSelector((state: RootState) => state.scheduledTask.taskListError);
  const availableModels = useSelector((state: RootState) => state.model.availableModels);
  const [searchText, setSearchText] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<TaskFilter>(TaskFilter.Enabled);
  const [createMenuOpen, setCreateMenuOpen] = React.useState(false);
  const [showTemplatePicker, setShowTemplatePicker] = React.useState(false);
  const [, setRelativeTimeTick] = React.useState(0);
  const createMenuRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const timer = setInterval(() => {
      // Relative next-run labels advance without requiring another catalog read.
      setRelativeTimeTick(tick => tick + 1);
    }, 30_000);
    return () => clearInterval(timer);
  }, []);

  React.useEffect(() => {
    if (!createMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (createMenuRef.current && !createMenuRef.current.contains(event.target as Node)) {
        setCreateMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [createMenuOpen]);

  const sortedTasks = React.useMemo(() => {
    const rank = (task: ScheduledTask): number => {
      if (task.state.runningAtMs) return 0;
      if (task.enabled && task.state.nextRunAtMs !== null) return 1;
      if (task.enabled) return 2;
      return 3;
    };
    return [...tasks].sort((left, right) => {
      const rankDiff = rank(left) - rank(right);
      if (rankDiff !== 0) return rankDiff;
      const nextLeft = left.state.nextRunAtMs ?? Number.MAX_SAFE_INTEGER;
      const nextRight = right.state.nextRunAtMs ?? Number.MAX_SAFE_INTEGER;
      if (nextLeft !== nextRight) return nextLeft - nextRight;
      return left.name.localeCompare(right.name);
    });
  }, [tasks]);

  const statusFilteredTasks = React.useMemo(() => {
    if (statusFilter === TaskFilter.All) return sortedTasks;
    return sortedTasks.filter(task =>
      statusFilter === TaskFilter.Enabled ? task.enabled : !task.enabled,
    );
  }, [sortedTasks, statusFilter]);

  const normalizedSearch = searchText.trim().toLowerCase();
  const visibleTasks = React.useMemo(() => {
    if (!normalizedSearch) return statusFilteredTasks;
    return statusFilteredTasks.filter(task =>
      [task.name, task.description, getTaskPromptText(task)]
        .join('\n')
        .toLowerCase()
        .includes(normalizedSearch),
    );
  }, [normalizedSearch, statusFilteredTasks]);

  const filterCounts: Record<TaskFilter, number> = React.useMemo(
    () => ({
      [TaskFilter.Enabled]: tasks.filter(task => task.enabled).length,
      [TaskFilter.Paused]: tasks.filter(task => !task.enabled).length,
      [TaskFilter.All]: tasks.length,
    }),
    [tasks],
  );

  const filterLabelKeys: Record<TaskFilter, string> = {
    [TaskFilter.Enabled]: 'scheduledTasksFilterEnabled',
    [TaskFilter.Paused]: 'scheduledTasksFilterPaused',
    [TaskFilter.All]: 'scheduledTasksFilterAll',
  };

  if (status === ScheduledTaskDataStatus.Loading) {
    return (
      <div className="mx-auto flex min-h-full w-full max-w-[calc(960px+2*clamp(24px,4vw,48px))] flex-col px-[clamp(24px,4vw,48px)] pb-12">
        <div className="flex items-center justify-between gap-4 pb-6 pt-7">
          <div className="h-7 w-28 animate-pulse rounded-md bg-surface-raised" />
          <div className="h-8 w-24 animate-pulse rounded-[10px] bg-surface-raised" />
        </div>
        <div className="mb-3 flex gap-2">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="h-7 w-16 animate-pulse rounded-lg bg-surface-raised" />
          ))}
        </div>
        <div className="mb-4 h-9 w-full animate-pulse rounded-[10px] bg-surface-raised" />
        <div className="space-y-1">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="flex items-start gap-3 px-2 py-2">
              <div className="mt-1 h-4 w-4 animate-pulse rounded-full bg-surface-raised" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="h-4 w-2/5 animate-pulse rounded bg-surface-raised" />
                <div className="h-3.5 w-3/4 animate-pulse rounded bg-surface-raised" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (status !== ScheduledTaskDataStatus.Ready) {
    return (
      <div className="mx-auto w-full max-w-[960px] px-6 py-10">
        <ScheduledTaskDataState
          status={status}
          error={error}
          onRetry={() => {
            reportScheduledTaskAction('retry_load_tasks', {
              source: 'scheduled_tasks_list',
              result: 'retry',
            });
            void scheduledTaskService.loadTasks();
          }}
        />
      </div>
    );
  }

  const openTemplatePicker = () => {
    setCreateMenuOpen(false);
    setShowTemplatePicker(true);
  };

  const emptyTitle = normalizedSearch
    ? i18nService.t('scheduledTasksSearchNoResults')
    : statusFilter === TaskFilter.Paused
      ? i18nService.t('scheduledTasksNoPausedTasks')
      : statusFilter === TaskFilter.Enabled
        ? i18nService.t('scheduledTasksNoActiveTasks')
        : i18nService.t('scheduledTasksNoTasks');

  const emptyDescription = normalizedSearch
    ? null
    : statusFilter === TaskFilter.All
      ? i18nService.t('scheduledTasksNoTasksHint')
      : i18nService.t('scheduledTasksNoTasksHint');

  return (
    <>
      <div className="mx-auto flex min-h-full w-full max-w-[calc(960px+2*clamp(24px,4vw,48px))] flex-col px-[clamp(24px,4vw,48px)] pb-12">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 pt-7">
          <h1 className="m-0 min-w-0 max-w-full flex-1 text-[20px] font-medium leading-7 text-foreground">
            {i18nService.t('scheduledTasksTitle')}
          </h1>

          <div ref={createMenuRef} className="relative flex shrink-0 items-center">
            <button
              type="button"
              onClick={() => {
                setCreateMenuOpen(false);
                onCreateNew();
              }}
              className="cog-motion-interactive inline-flex h-9 items-center gap-1.5 rounded-l-[10px] bg-primary px-3.5 text-[13px] font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <PlusIcon className="h-3.5 w-3.5" />
              {i18nService.t('scheduledTasksNewTask')}
            </button>
            <button
              type="button"
              onClick={() => setCreateMenuOpen(open => !open)}
              aria-label={i18nService.t('scheduledTasksCreateMenu')}
              title={i18nService.t('scheduledTasksCreateMenu')}
              aria-haspopup="menu"
              aria-expanded={createMenuOpen}
              className="cog-motion-interactive inline-flex h-9 w-9 items-center justify-center rounded-r-[10px] border-l border-primary-foreground/30 bg-primary text-primary-foreground hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <ChevronDownIcon className="h-3.5 w-3.5" />
            </button>

            {createMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-[calc(100%+6px)] z-30 w-48 rounded-[10px] border border-border bg-surface p-1 shadow-lg"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={openTemplatePicker}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] text-foreground transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                >
                  <DocumentTextIcon className="h-4 w-4 text-secondary" />
                  {i18nService.t('scheduledTasksFromTemplate')}
                </button>
              </div>
            )}
          </div>
        </div>

        <div
          role="group"
          aria-label={i18nService.t('scheduledTasksStatusFilterLabel')}
          className="mb-3.5 flex flex-wrap items-center gap-2"
        >
          {TASK_FILTER_ORDER.map(filter => {
            const isActive = statusFilter === filter;
            return (
              <button
                key={filter}
                type="button"
                aria-pressed={isActive}
                onClick={() => setStatusFilter(filter)}
                className={`cog-motion-interactive h-8 rounded-full px-3 text-[13px] font-medium leading-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 ${
                  isActive
                    ? 'bg-primary-muted text-primary ring-1 ring-primary/25'
                    : 'text-secondary hover:bg-surface-raised hover:text-foreground'
                }`}
              >
                {i18nService.t(filterLabelKeys[filter])}
                {tasks.length > 0 && (
                  <span className="ml-1.5 text-xs tabular-nums opacity-60">
                    {filterCounts[filter]}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="relative mb-4 max-w-[560px]">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-secondary/70" />
          <input
            type="text"
            value={searchText}
            onChange={event => setSearchText(event.target.value)}
            placeholder={i18nService.t('scheduledTasksSearchPlaceholder')}
            aria-label={i18nService.t('scheduledTasksSearchPlaceholder')}
            className="h-9 w-full rounded-[10px] border border-border bg-surface pl-9 pr-9 text-[13px] text-foreground placeholder:text-secondary/65 transition-colors hover:border-secondary/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
          />
          {searchText && (
            <button
              type="button"
              onClick={() => setSearchText('')}
              aria-label={i18nService.t('scheduledTasksClearSearch')}
              title={i18nService.t('scheduledTasksClearSearch')}
              className="absolute right-1 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-secondary/70 transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
            >
              <XCircleIconSolid className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {visibleTasks.length === 0 ? (
          <div
            role="status"
            className="cog-motion-enter mx-auto my-auto flex w-full max-w-[520px] flex-col items-center justify-center rounded-2xl border border-dashed border-border-subtle bg-surface/60 px-6 py-10 text-center text-sm text-secondary shadow-subtle"
          >
            <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-surface-raised">
              <ClockIcon className="h-6 w-6 text-secondary/70" />
            </span>
            <h2 className="m-0 text-sm font-normal leading-6 text-secondary">
              {emptyTitle}
            </h2>
            {emptyDescription && (
              <p className="mt-2 max-w-sm text-[13px] leading-5 text-secondary/75">
                {emptyDescription}
              </p>
            )}
            {normalizedSearch ? (
              <button
                type="button"
                onClick={() => setSearchText('')}
                className="mt-4 text-[13px] font-medium text-foreground underline-offset-4 transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
              >
                {i18nService.t('scheduledTasksClearSearch')}
              </button>
            ) : (
              <button
                type="button"
                onClick={onCreateNew}
                className="cog-motion-interactive mt-4 inline-flex h-9 items-center rounded-lg bg-primary px-4 text-[13px] font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                {i18nService.t('scheduledTasksEmptyNewAction')}
              </button>
            )}
            {!normalizedSearch && (
              <button
                type="button"
                onClick={openTemplatePicker}
                className="mt-2 text-[12px] font-medium text-secondary underline-offset-4 transition-colors hover:text-foreground hover:underline"
              >
                从模板创建
              </button>
            )}
          </div>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label={i18nService.t('scheduledTasksTabTasks')}>
            {visibleTasks.map(task => {
              const isSelected = selectedTaskId === task.id;
              const isRunning = Boolean(task.state.runningAtMs);
              const nextRunRelative = task.enabled
                ? formatNextRunRelative(task.state.nextRunAtMs)
                : null;
              const metadata: string[] = [];
              if (!task.enabled) {
                metadata.push(i18nService.t('scheduledTasksFilterPaused'));
              } else if (isRunning) {
                metadata.push(i18nService.t('scheduledTasksStatusRunning'));
              }
              metadata.push(formatScheduleLabel(task.schedule));
              if (task.enabled && task.state.nextRunAtMs) {
                metadata.push(
                  `${i18nService.t('scheduledTasksNextRun')} ${formatDateTimeMinute(new Date(task.state.nextRunAtMs))}`,
                );
                if (nextRunRelative) metadata.push(nextRunRelative);
              }
              if (task.requiresOriginReview) {
                metadata.unshift(i18nService.t('scheduledTasksLegacyOrigin'));
              }

              return (
                <li key={task.id}>
                  <button
                    type="button"
                    aria-current={isSelected ? 'true' : undefined}
                    onClick={() => {
                      if (isSelected) return;
                      reportScheduledTaskAction('select_task', {
                        source: 'scheduled_tasks_list',
                        ...getTaskAnalyticsParams(task, availableModels),
                      });
                      onSelectTask(task.id);
                    }}
                    className={`cog-motion-interactive group flex w-full items-start justify-start gap-3 rounded-[14px] border px-3.5 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 ${
                      isSelected
                        ? 'border-primary/50 bg-primary-muted'
                        : 'border-border bg-surface hover:border-primary/25 hover:bg-surface-raised/60'
                    }`}
                  >
                    <ClockIcon
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        task.enabled ? 'text-primary/70' : 'text-secondary/50'
                      }`}
                    />
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block truncate text-sm font-medium leading-[23px] transition-colors ${
                          task.enabled
                            ? 'text-foreground'
                            : isSelected
                              ? 'text-foreground'
                              : 'text-secondary group-hover:text-foreground'
                        }`}
                      >
                        {task.name}
                      </span>
                      <span className="mt-0.5 block text-[13px] leading-[21px] text-secondary/80">
                        {metadata.map((item, index) => (
                          <React.Fragment key={`${task.id}-${item}`}>
                            {index > 0 && <span className="px-0.5 text-secondary/40">·</span>}
                            <span>{item}</span>
                          </React.Fragment>
                        ))}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {showTemplatePicker && (
        <ScheduledTaskTemplatePickerModal
          templates={SCHEDULED_TASK_TEMPLATES}
          onClose={() => setShowTemplatePicker(false)}
          onNew={() => {
            setShowTemplatePicker(false);
            onCreateNew();
          }}
          onSelect={template => {
            setShowTemplatePicker(false);
            onCreateFromTemplate(template);
          }}
        />
      )}
    </>
  );
};

export default TaskList;

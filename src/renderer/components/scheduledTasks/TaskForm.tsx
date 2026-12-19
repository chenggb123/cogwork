import {
  ArrowsPointingInIcon,
  ArrowsPointingOutIcon,
  ChevronRightIcon,
} from '@heroicons/react/24/outline';
import {
  buildManagedSessionKey,
  parseManagedSessionKey,
} from '@shared/cowork/managedSessionKey';
import { isPopoGroupDelivery, isPopoMentionUid } from '@shared/im/popoMentions';
import { PlatformRegistry } from '@shared/platform';
import React, { useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';

import {
  DeliveryMode,
  PayloadKind,
  ScheduleKind,
  SessionReuseMode,
  SessionTarget,
  WakeMode,
} from '../../../scheduledTask/constants';
import type {
  ScheduledTask,
  ScheduledTaskChannelOption,
  ScheduledTaskConversationOption,
  ScheduledTaskDelivery,
  ScheduledTaskInput,
} from '../../../scheduledTask/types';
import { i18nService } from '../../services/i18n';
import { scheduledTaskService } from '../../services/scheduledTask';
import { RootState } from '../../store';
import type { Model } from '../../store/slices/modelSlice';
import type { CoworkSession, CoworkSessionSummary } from '../../types/cowork';
import { resolveOpenClawModelRef, toOpenClawModelRef } from '../../utils/openclawModelRef';
import Modal from '../common/Modal';
import ModelSelector from '../ModelSelector';
import { MODAL_OVERLAY_NESTED_CLASS, MODAL_SURFACE_CLASS } from '../ui/overlayStyles';
import {
  getDeliveryAnalyticsParams,
  getFormScheduleAnalyticsParams,
  getModelAnalyticsParams,
  getPayloadAnalyticsParams,
  reportScheduledTaskAction,
  serializeAnalyticsList,
} from './analytics';
import ScheduledTaskTemplatePickerModal from './ScheduledTaskTemplatePickerModal';
import TaskExecutionTargetMenu, { TaskExecutionTarget } from './TaskExecutionTargetMenu';
import {
  TaskFormCard,
  TaskFormRow,
} from './TaskFormControls';
import TaskFormScheduleSection from './TaskFormScheduleSection';
import TaskLinkedSessionRow from './TaskLinkedSessionRow';
import TaskNotificationFields from './TaskNotificationFields';
import { SCHEDULED_TASK_TEMPLATES, type ScheduledTaskTemplate } from './taskTemplates';
import {
  channelOptionMatchesSelection,
  formatDateTimeMinute,
  formatNextRunRelative,
  formatScheduleLabel,
  pickDefaultConversation,
  type PlanType,
  scheduleToPlanInfo,
} from './utils';

interface TaskFormProps {
  mode: 'create' | 'edit';
  task?: ScheduledTask;
  initialTemplate?: ScheduledTaskTemplate | null;
  onCancel: () => void;
  onSaved: (newTaskId?: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
  embedded?: boolean;
  onOpenLinkedSession?: (sessionId: string) => void;
}

interface CronBuilder {
  minute: string; // e.g. '0', '*/5', '*/15', '*/30', '*'
  hour: string; // e.g. '9', '*/2', '*'
  dom: string; // e.g. '*', '1', '15'
  month: string; // e.g. '*'
  dow: string; // e.g. '*', '1-5', '1', '0'
}

const DEFAULT_CRON_BUILDER: CronBuilder = {
  minute: '0',
  hour: '9',
  dom: '*',
  month: '*',
  dow: '*',
};

const CRON_BUILDER_MINUTE_STEPS = ['*/5', '*/10', '*/15', '*/30'] as const;
const CRON_BUILDER_HOUR_STEPS = ['*/2', '*/4', '*/6', '*/12'] as const;
const CRON_BUILDER_MINUTE_VALUES = new Set<string>([
  '*',
  ...Array.from({ length: 60 }, (_, i) => String(i)),
  ...CRON_BUILDER_MINUTE_STEPS,
]);
const CRON_BUILDER_HOUR_VALUES = new Set<string>([
  '*',
  ...Array.from({ length: 24 }, (_, i) => String(i)),
  ...CRON_BUILDER_HOUR_STEPS,
]);
const CRON_BUILDER_DOM_VALUES = new Set<string>([
  '*',
  ...Array.from({ length: 31 }, (_, i) => String(i + 1)),
]);
const CRON_BUILDER_MONTH_VALUES = new Set<string>([
  '*',
  ...Array.from({ length: 12 }, (_, i) => String(i + 1)),
]);
const CRON_BUILDER_DOW_VALUES = new Set<string>([
  '*',
  ...Array.from({ length: 7 }, (_, i) => String(i)),
  '1-5',
  '0,6',
]);

function cronBuilderToExpr(b: CronBuilder): string {
  return `${b.minute} ${b.hour} ${b.dom} ${b.month} ${b.dow}`;
}

/** Best-effort parse of a 5-field cron expr into builder fields. */
function exprToCronBuilder(expr: string): CronBuilder | null {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const [minute, hour, dom, month, dow] = parts;
  return { minute, hour, dom, month, dow };
}

function isBuilderCompatibleCron(builder: CronBuilder): boolean {
  return (
    CRON_BUILDER_MINUTE_VALUES.has(builder.minute) &&
    CRON_BUILDER_HOUR_VALUES.has(builder.hour) &&
    CRON_BUILDER_DOM_VALUES.has(builder.dom) &&
    CRON_BUILDER_MONTH_VALUES.has(builder.month) &&
    CRON_BUILDER_DOW_VALUES.has(builder.dow)
  );
}

interface FormState {
  name: string;
  description: string;
  executionTarget: TaskExecutionTarget;
  linkedSessionId: string;
  planType: PlanType;
  interval: number;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekdays: number[];
  monthDay: number;
  payloadText: string;
  notifyChannel: string;
  notifyTo: string;
  popoMentions: string;
  cronExpr: string;
  cronTz: string;
  cronMode: 'builder' | 'raw';
  cronBuilder: CronBuilder;
  notifyAccountId: string | undefined;
  modelId: string;
}

function nowDefaults() {
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
    hour: 9,
    minute: 0,
    second: 0,
  };
}

const DEFAULT_FORM_STATE: FormState = {
  name: '',
  description: '',
  executionTarget: TaskExecutionTarget.Reuse,
  linkedSessionId: '',
  planType: 'daily',
  interval: 1,
  ...nowDefaults(),
  weekdays: [1, 2, 3, 4, 5],
  monthDay: 1,
  payloadText: '',
  notifyChannel: 'none',
  notifyTo: '',
  popoMentions: '',
  cronExpr: '',
  cronTz: '',
  cronMode: 'builder',
  cronBuilder: { ...DEFAULT_CRON_BUILDER },
  notifyAccountId: undefined,
  modelId: '',
};

// Cron quick-pick examples: [label key, expr]
const CRON_QUICK_PICKS: Array<{ labelKey: string; expr: string }> = [
  { labelKey: 'scheduledTasksFormCronQuickEveryDay', expr: '0 9 * * *' },
  { labelKey: 'scheduledTasksFormCronQuickWeekday', expr: '0 9 * * 1-5' },
  { labelKey: 'scheduledTasksFormCronQuickEveryHour', expr: '0 * * * *' },
  { labelKey: 'scheduledTasksFormCronQuickEvery15min', expr: '*/15 * * * *' },
];

function isIMChannel(channel: string): boolean {
  return PlatformRegistry.isIMChannel(channel);
}

const toLinkableSessionSummary = (session: CoworkSession): CoworkSessionSummary => ({
  id: session.id,
  title: session.title,
  scheduledTaskId: session.scheduledTaskId,
  status: session.status,
  pinned: session.pinned,
  pinOrder: session.pinOrder ?? null,
  cwd: session.cwd,
  agentId: session.agentId,
  imPlatform: session.imPlatform ?? null,
  source: session.source ?? null,
  parentSessionId: session.parentSessionId ?? null,
  parentSessionTitle: session.parentSessionTitle ?? null,
  forkedAt: session.forkedAt ?? null,
  forkMode: session.forkMode,
  forkGitBranch: session.forkGitBranch ?? null,
  goal: session.goal ?? null,
  createdAt: session.createdAt,
  updatedAt: session.updatedAt,
});

function applyScheduledTaskTemplate(form: FormState, template: ScheduledTaskTemplate): FormState {
  const dateDefaults = nowDefaults();
  return {
    ...form,
    ...dateDefaults,
    name: i18nService.t(template.titleKey),
    planType: template.schedule.planType,
    interval: 1,
    hour: template.schedule.hour,
    minute: template.schedule.minute,
    second: 0,
    weekdays: template.schedule.weekdays ? [...template.schedule.weekdays] : form.weekdays,
    monthDay: template.schedule.monthDay ?? form.monthDay,
    payloadText: i18nService.t(template.promptKey),
    cronExpr: '',
    cronTz: '',
    cronMode: 'builder',
    cronBuilder: { ...DEFAULT_CRON_BUILDER },
  };
}

export function createScheduledTaskFormState(
  task: ScheduledTask | undefined,
  fallbackModelRef: string,
  template?: ScheduledTaskTemplate | null,
): FormState {
  if (!task) {
    const form = { ...DEFAULT_FORM_STATE, ...nowDefaults(), modelId: fallbackModelRef };
    return template ? applyScheduledTaskTemplate(form, template) : form;
  }

  const planInfo = scheduleToPlanInfo(task.schedule);
  const rawCronExpr =
    planInfo.cronExpr ?? (task.schedule.kind === ScheduleKind.Cron ? task.schedule.expr : '');
  const parsedBuilder = rawCronExpr ? exprToCronBuilder(rawCronExpr) : null;
  const builderCompatible = parsedBuilder !== null && isBuilderCompatibleCron(parsedBuilder);
  const cronMode: 'builder' | 'raw' = !rawCronExpr || builderCompatible ? 'builder' : 'raw';
  const cronBuilder = builderCompatible ? parsedBuilder : { ...DEFAULT_CRON_BUILDER };
  const taskModelRef = task.payload.kind === PayloadKind.AgentTurn
    ? (task.payload.model?.trim() || fallbackModelRef)
    : '';
  const linkedSessionKey = task.sessionTarget === SessionTarget.Main
    ? parseManagedSessionKey(task.sessionKey)
    : null;

  return {
    name: task.name,
    description: task.description,
    executionTarget: linkedSessionKey
      ? TaskExecutionTarget.Linked
      : task.sessionMode === SessionReuseMode.NewEachRun
        ? TaskExecutionTarget.Fresh
        : TaskExecutionTarget.Reuse,
    linkedSessionId: linkedSessionKey?.sessionId ?? '',
    planType: planInfo.planType,
    interval: planInfo.interval ?? 1,
    year: planInfo.year,
    month: planInfo.month,
    day: planInfo.day,
    hour: planInfo.hour,
    minute: planInfo.minute,
    second: planInfo.second,
    weekdays: planInfo.planType === 'weekly'
      ? planInfo.weekdays
      : [...DEFAULT_FORM_STATE.weekdays],
    monthDay: planInfo.planType === 'monthly'
      ? planInfo.monthDay
      : DEFAULT_FORM_STATE.monthDay,
    payloadText: task.payload.kind === PayloadKind.SystemEvent ? task.payload.text : task.payload.message,
    notifyChannel: task.delivery.channel || 'none',
    notifyTo: task.delivery.to || '',
    popoMentions: task.delivery.popoAtUids?.join(', ') || '',
    cronExpr: rawCronExpr,
    cronTz: planInfo.cronTz ?? (task.schedule.kind === ScheduleKind.Cron ? (task.schedule.tz ?? '') : ''),
    cronMode,
    cronBuilder,
    notifyAccountId: task.delivery.accountId,
    modelId: taskModelRef,
  };
}

export function serializeScheduleFormState(form: FormState): string {
  return JSON.stringify({
    planType: form.planType,
    interval: form.interval,
    year: form.year,
    month: form.month,
    day: form.day,
    hour: form.hour,
    minute: form.minute,
    second: form.second,
    weekdays: form.weekdays,
    monthDay: form.monthDay,
    cronExpr: form.cronExpr,
    cronTz: form.cronTz,
    cronMode: form.cronMode,
    cronBuilder: form.cronBuilder,
  });
}

export function resolveSubmittedSchedule(
  form: FormState,
  existingTask?: ScheduledTask,
  initialScheduleSnapshot?: string,
): ScheduledTaskInput['schedule'] {
  if (existingTask) {
    if (form.planType === 'advanced') {
      return existingTask.schedule;
    }
    if (
      initialScheduleSnapshot !== undefined &&
      serializeScheduleFormState(form) === initialScheduleSnapshot
    ) {
      return existingTask.schedule;
    }
  }
  return buildScheduleInput(form);
}

function buildScheduleInput(form: FormState): ScheduledTaskInput['schedule'] {
  const applyTimezone = (
    schedule: ScheduledTaskInput['schedule'] & { kind: typeof ScheduleKind.Cron },
  ): ScheduledTaskInput['schedule'] => {
    const tz = form.cronTz.trim();
    return tz ? { ...schedule, tz } : schedule;
  };

  if (form.planType === 'once') {
    const date = new Date(form.year, form.month - 1, form.day, form.hour, form.minute, form.second);
    return { kind: ScheduleKind.At, at: date.toISOString() };
  }

  if (form.planType === 'cron') {
    const expr =
      form.cronMode === 'builder' ? cronBuilderToExpr(form.cronBuilder) : form.cronExpr.trim();
    const schedule: ScheduledTaskInput['schedule'] & { kind: typeof ScheduleKind.Cron } = {
      kind: ScheduleKind.Cron,
      expr,
    };
    if (form.cronTz.trim()) {
      schedule.tz = form.cronTz.trim();
    }
    return schedule;
  }

  const min = String(form.minute);
  const hr = String(form.hour);

  if (form.planType === 'hourly') {
    const hourField = form.interval > 1 ? `*/${form.interval}` : '*';
    return applyTimezone({ kind: ScheduleKind.Cron, expr: `${min} ${hourField} * * *` });
  }

  if (form.planType === 'daily') {
    const domField = form.interval > 1 ? `*/${form.interval}` : '*';
    return applyTimezone({ kind: ScheduleKind.Cron, expr: `${min} ${hr} ${domField} * *` });
  }

  if (form.planType === 'weekly') {
    const dowField = [...form.weekdays].sort((a, b) => a - b).join(',');
    return applyTimezone({ kind: ScheduleKind.Cron, expr: `${min} ${hr} * * ${dowField}` });
  }

  return applyTimezone({ kind: ScheduleKind.Cron, expr: `${min} ${hr} ${form.monthDay} * *` });
}

const WEEKDAY_KEYS = [
  'scheduledTasksFormWeekSun',
  'scheduledTasksFormWeekMon',
  'scheduledTasksFormWeekTue',
  'scheduledTasksFormWeekWed',
  'scheduledTasksFormWeekThu',
  'scheduledTasksFormWeekFri',
  'scheduledTasksFormWeekSat',
] as const;

const fullPageFormClass = 'px-6 py-4 sm:px-8 lg:px-10';
const fullContentFormClass = 'mx-auto w-full max-w-[760px]';

// Returns the human-readable cron description, or null if the expression is
// syntactically invalid (wrong number of fields, parse error).
// Distinguishes from an empty/blank expression which returns null without error.
function previewCron(
  expr: string,
  tz?: string,
): { ok: true; label: string } | { ok: false } | null {
  const trimmed = expr.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(/\s+/);
  if (parts.length !== 5) return { ok: false };
  try {
    const trimmedTz = tz?.trim();
    const label = formatScheduleLabel({
      kind: ScheduleKind.Cron,
      expr: trimmed,
      ...(trimmedTz ? { tz: trimmedTz } : {}),
    });
    return { ok: true, label };
  } catch {
    return { ok: false };
  }
}

function getErrorCode(error: unknown, fallback: string): string {
  if (!(error instanceof Error)) return fallback;
  return error.name && error.name !== 'Error' ? error.name : fallback;
}

const TaskForm: React.FC<TaskFormProps> = ({
  mode,
  task,
  initialTemplate = null,
  onCancel,
  onSaved,
  onDirtyChange,
  embedded = false,
  onOpenLinkedSession,
}) => {
  const availableModels = useSelector((state: RootState) => state.model.availableModels);
  const defaultSelectedModel = useSelector((state: RootState) => state.model.defaultSelectedModel);
  const fallbackModelRef = defaultSelectedModel ? toOpenClawModelRef(defaultSelectedModel) : '';
  const [form, setForm] = useState<FormState>(() =>
    createScheduledTaskFormState(
      task,
      fallbackModelRef,
      mode === 'create' ? initialTemplate : null,
    )
  );
  const initialCleanForm = createScheduledTaskFormState(task, fallbackModelRef);
  const initialFormRef = useRef<string>(JSON.stringify(initialCleanForm));
  const initialScheduleRef = useRef<string>(serializeScheduleFormState(initialCleanForm));
  const [channelOptions, setChannelOptions] = useState<ScheduledTaskChannelOption[]>(() => {
    const base: ScheduledTaskChannelOption[] = [];
    const savedChannel = task?.delivery.channel;
    if (savedChannel && isIMChannel(savedChannel) && !base.some(o => o.value === savedChannel)) {
      const platform = PlatformRegistry.platformOfChannel(savedChannel);
      const label = platform ? PlatformRegistry.get(platform).label : savedChannel;
      base.push({ value: savedChannel, label });
    }
    return base;
  });
  const [conversations, setConversations] = useState<ScheduledTaskConversationOption[]>([]);
  const [conversationsLoading, setConversationsLoading] = useState(false);
  const [linkableSessions, setLinkableSessions] = useState<CoworkSessionSummary[]>([]);
  const [linkableSessionsLoading, setLinkableSessionsLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [cronPreview, setCronPreview] = useState<
    { ok: true; label: string } | { ok: false } | null
  >(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);
  const [appliedTemplate, setAppliedTemplate] = useState<ScheduledTaskTemplate | null>(
    () => (mode === 'create' ? initialTemplate : null),
  );
  const [payloadEditorOpen, setPayloadEditorOpen] = useState(false);
  const payloadEditorTextareaRef = useRef<HTMLTextAreaElement>(null);
  const initialLinkedSessionId = task?.sessionTarget === SessionTarget.Main
    ? (parseManagedSessionKey(task.sessionKey)?.sessionId ?? '')
    : '';

  useEffect(() => {
    let cancelled = false;
    const coworkApi = window.electron?.cowork;
    if (!coworkApi?.listSessions) return undefined;
    setLinkableSessionsLoading(true);
    void coworkApi.listSessions({
      limit: 100,
      offset: 0,
      pinnedFirst: true,
    }).then(async (result) => {
      if (cancelled) return;
      let sessions = (result.success && result.sessions ? result.sessions : [])
        .filter(session => !session.scheduledTaskId);
      if (
        initialLinkedSessionId
        && !sessions.some(session => session.id === initialLinkedSessionId)
        && coworkApi.getSession
      ) {
        try {
          const linkedResult = await coworkApi.getSession(initialLinkedSessionId);
          if (!cancelled && linkedResult?.success && linkedResult.session) {
            sessions = [toLinkableSessionSummary(linkedResult.session), ...sessions];
          }
        } catch {
          // The linked conversation may have been deleted; keep the remaining choices.
        }
      }
      if (!cancelled) {
        setLinkableSessions(sessions);
        setLinkableSessionsLoading(false);
      }
    }).catch(() => {
      if (!cancelled) setLinkableSessionsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [initialLinkedSessionId]);

  useEffect(() => {
    if (!payloadEditorOpen) return;
    const textarea = payloadEditorTextareaRef.current;
    if (textarea) {
      textarea.focus();
      const end = textarea.value.length;
      textarea.setSelectionRange(end, end);
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPayloadEditorOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [payloadEditorOpen]);

  const isDirty = JSON.stringify(form) !== initialFormRef.current;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const isAdvanced = form.planType === 'advanced';
  const isCron = form.planType === 'cron';
  const showConversationSelector = isIMChannel(form.notifyChannel);
  const showPopoMentions = isPopoGroupDelivery(form.notifyChannel, form.notifyTo);
  const popoAtUids = showPopoMentions ? [...new Set(form.popoMentions.trim().split(/[\s,，]+/).filter(Boolean))] : [];
  const isSystemEventTask = task?.payload.kind === PayloadKind.SystemEvent;

  useEffect(() => {
    const cleanForm = createScheduledTaskFormState(task, fallbackModelRef);
    const nextForm = createScheduledTaskFormState(
      task,
      fallbackModelRef,
      mode === 'create' ? initialTemplate : null,
    );
    initialFormRef.current = JSON.stringify(cleanForm);
    initialScheduleRef.current = serializeScheduleFormState(cleanForm);
    setForm(nextForm);
    setAppliedTemplate(mode === 'create' ? initialTemplate : null);
  }, [task, fallbackModelRef, initialTemplate, mode]);

  useEffect(() => {
    reportScheduledTaskAction('form_open', {
      source: 'scheduled_task_form',
      mode,
      hasInitialTemplate: Boolean(mode === 'create' && initialTemplate),
      templateId: mode === 'create' ? initialTemplate?.id : undefined,
      templateName: mode === 'create' && initialTemplate ? i18nService.t(initialTemplate.titleKey) : undefined,
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    void scheduledTaskService.listChannels().then(channels => {
      if (cancelled || channels.length === 0) return;
      setChannelOptions(current => {
        // Use the server-returned order (DEFINITIONS order) as the base,
        // then append any saved channel that is not in the list (e.g. disabled platform).
        const next = [...channels];
        for (const saved of current) {
          if (!next.some(item => item.value === saved.value)) {
            next.push(saved);
          }
        }
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!showConversationSelector) {
      setConversations([]);
      return;
    }

    let cancelled = false;
    const selectedChannelOption = channelOptions.find(option =>
      channelOptionMatchesSelection(option, form.notifyChannel, form.notifyAccountId),
    );
    setConversationsLoading(true);
    void scheduledTaskService.listChannelConversations(
      form.notifyChannel,
      form.notifyAccountId,
      selectedChannelOption?.filterAccountId ?? form.notifyAccountId,
    ).then((result) => {
      if (cancelled) return;
      setConversations(result);
      setConversationsLoading(false);

        // Pre-select a sensible default (most recent DM with the selected bot)
        // when nothing is chosen yet; the user can still override the target via
        // the conversation dropdown below.
        const defaultConversation = pickDefaultConversation(result);
        if (defaultConversation && !form.notifyTo) {
          setForm(current => ({ ...current, notifyTo: defaultConversation.conversationId }));
          setErrors(current => {
            if (!current.notifyTo) return current;
            const { notifyTo: _ignored, ...rest } = current;
            return rest;
          });
        }
      });

    return () => {
      cancelled = true;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.notifyChannel, form.notifyAccountId, channelOptions]);

  // Live cron preview
  useEffect(() => {
    if (!isCron) {
      setCronPreview(null);
      return;
    }
    const expr = form.cronMode === 'builder' ? cronBuilderToExpr(form.cronBuilder) : form.cronExpr;
    setCronPreview(previewCron(expr, form.cronTz));
  }, [isCron, form.cronMode, form.cronExpr, form.cronBuilder, form.cronTz]);

  const updateForm = (patch: Partial<FormState>) => {
    setForm(current => ({ ...current, ...patch }));
  };

  const buildFormAnalyticsParams = (
    currentForm: FormState,
    scheduleKind?: ScheduledTaskInput['schedule']['kind'],
  ) => {
    const delivery: ScheduledTaskDelivery =
      currentForm.notifyChannel === 'none'
        ? { mode: DeliveryMode.None }
        : {
            mode: DeliveryMode.Announce,
            channel: currentForm.notifyChannel,
            ...(currentForm.notifyTo ? { to: currentForm.notifyTo } : {}),
            ...(currentForm.notifyAccountId ? { accountId: currentForm.notifyAccountId } : {}),
          };
    const payload: ScheduledTaskInput['payload'] = isSystemEventTask
      ? {
          kind: PayloadKind.SystemEvent,
          text: currentForm.payloadText.trim(),
        }
      : {
          kind: PayloadKind.AgentTurn,
          message: currentForm.payloadText.trim(),
          model: currentForm.modelId,
        };

    return {
      mode,
      hasTemplate: Boolean(appliedTemplate),
      templateId: appliedTemplate?.id,
      templateName: appliedTemplate ? i18nService.t(appliedTemplate.titleKey) : undefined,
      ...getFormScheduleAnalyticsParams({
        cronExpr:
          currentForm.cronMode === 'builder'
            ? cronBuilderToExpr(currentForm.cronBuilder)
            : currentForm.cronExpr.trim(),
        cronMode: currentForm.cronMode,
        cronTz: currentForm.cronTz.trim(),
        hour: currentForm.hour,
        minute: currentForm.minute,
        monthDay: currentForm.monthDay,
        planType: currentForm.planType,
        scheduleKind,
        weekdays: currentForm.weekdays,
      }),
      ...getPayloadAnalyticsParams(payload),
      ...getDeliveryAnalyticsParams(delivery),
      ...getModelAnalyticsParams(
        payload.kind === PayloadKind.AgentTurn ? payload.model : undefined,
        availableModels,
      ),
    };
  };

  const handleApplyTemplate = (template: ScheduledTaskTemplate) => {
    setAppliedTemplate(template);
    reportScheduledTaskAction('template_selected', {
      source: 'scheduled_task_form',
      mode,
      templateId: template.id,
      templateName: i18nService.t(template.titleKey),
      planType: template.schedule.planType,
      hour: template.schedule.hour,
      minute: template.schedule.minute,
      weekdayCount: template.schedule.weekdays?.length ?? 0,
      weekdays: serializeAnalyticsList(template.schedule.weekdays ?? []),
      monthDay: template.schedule.monthDay,
    });
    setForm(current => applyScheduledTaskTemplate(current, template));
    setErrors({});
    setSubmitError(null);
    setShowTemplatePicker(false);
  };

  const resolvedSelectedModelValue: Model | null = form.modelId
    ? resolveOpenClawModelRef(form.modelId, availableModels)
    : null;
  const selectedModelIsInvalid = Boolean(form.modelId.trim() && !resolvedSelectedModelValue);
  const selectedModelValue: Model | null = resolvedSelectedModelValue
    ?? (form.modelId.trim()
      ? { id: '__invalid__', name: form.modelId.split('/').pop() || form.modelId } as Model
      : null);

  const validate = (): Record<string, string> => {
    const nextErrors: Record<string, string> = {};

    if (!form.name.trim()) {
      nextErrors.name = i18nService.t('scheduledTasksFormValidationNameRequired');
    }
    if (form.executionTarget === TaskExecutionTarget.Linked) {
      if (!form.linkedSessionId) {
        nextErrors.linkedSessionId = i18nService.t(
          'scheduledTasksFormValidationLinkedSessionRequired',
        );
      } else if (!linkableSessions.some(session => session.id === form.linkedSessionId)) {
        nextErrors.linkedSessionId = i18nService.t(
          'scheduledTasksFormValidationLinkedSessionUnavailable',
        );
      }
    }
    if (!form.payloadText.trim()) {
      nextErrors.payloadText = i18nService.t('scheduledTasksFormValidationPromptRequired');
    }
    if (!isSystemEventTask && !form.modelId.trim()) {
      nextErrors.modelId = i18nService.t('scheduledTasksFormValidationModelRequired');
    } else if (!isSystemEventTask && !resolvedSelectedModelValue) {
      nextErrors.modelId = i18nService.t('scheduledTasksFormValidationModelUnavailable');
    }

    if (form.planType === 'once') {
      const runAt = new Date(
        form.year,
        form.month - 1,
        form.day,
        form.hour,
        form.minute,
        form.second,
      );
      if (runAt.getTime() <= Date.now()) {
        nextErrors.schedule = i18nService.t('scheduledTasksFormValidationDatetimeFuture');
      }
    }

    if (form.planType === 'cron') {
      const expr =
        form.cronMode === 'builder' ? cronBuilderToExpr(form.cronBuilder) : form.cronExpr.trim();
      if (!expr) {
        nextErrors.schedule = i18nService.t('scheduledTasksFormValidationCronRequired');
      } else {
        const parts = expr.split(/\s+/);
        if (parts.length !== 5) {
          nextErrors.schedule = i18nService.t('scheduledTasksFormCronInputHint');
        }
      }
    }

    if (
      !isAdvanced &&
      !isCron &&
      (form.hour < 0 || form.hour > 23 || form.minute < 0 || form.minute > 59)
    ) {
      nextErrors.schedule = i18nService.t('scheduledTasksFormValidationTimeRequired');
    }

    if (
      !isAdvanced &&
      !isCron &&
      (form.planType === 'hourly' || form.planType === 'daily') &&
      (!Number.isSafeInteger(form.interval) || form.interval < 1)
    ) {
      nextErrors.schedule = i18nService.t('scheduledTasksFormValidationIntervalPositive');
    }

    if (form.planType === 'weekly' && form.weekdays.length === 0) {
      nextErrors.schedule = i18nService.t('scheduledTasksFormValidationWeekdayRequired');
    }

    // IM delivery needs a resolved target conversation; it stays empty only
    // when the selected bot has never had a conversation to deliver to.
    if (isIMChannel(form.notifyChannel) && !form.notifyTo.trim()) {
      nextErrors.notifyTo = i18nService.t('scheduledTasksFormValidationNotifyTargetMissing');
    }
    if (!popoAtUids.every(isPopoMentionUid)) nextErrors.popoMentions = i18nService.t('scheduledTasksPopoMentionInvalid');

    setErrors(nextErrors);
    return nextErrors;
  };

  const handleSubmit = async () => {
    const validationErrors = validate();
    const validationErrorKeys = Object.keys(validationErrors);
    if (validationErrorKeys.length > 0) {
      window.setTimeout(() => {
        const targetId = validationErrors.name
          ? 'scheduled-task-name'
          : validationErrors.linkedSessionId
            ? 'scheduled-task-linked-session'
            : validationErrors.payloadText
              ? 'scheduled-task-instruction'
              : validationErrors.modelId
                ? 'scheduled-task-model-section'
                : validationErrors.schedule
                  ? 'scheduled-task-schedule-section'
                  : 'scheduled-task-notify-section';
        const container = document.getElementById(targetId);
        const target = container?.matches('input, textarea, button, select')
          ? container
          : container?.querySelector<HTMLElement>('button, input, textarea, select')
            ?? container;
        if (!target) return;
        const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        target.scrollIntoView({
          block: 'center',
          behavior: reduceMotion ? 'auto' : 'smooth',
        });
        target.focus({ preventScroll: true });
      }, 0);
      reportScheduledTaskAction('validation_failed', {
        source: 'scheduled_task_form',
        errorFields: validationErrorKeys.join(','),
        errorFieldCount: validationErrorKeys.length,
        ...buildFormAnalyticsParams(form),
      });
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const schedule = resolveSubmittedSchedule(
        form,
        mode === 'edit' ? task : undefined,
        mode === 'edit' ? initialScheduleRef.current : undefined,
      );
      const submitActionType = mode === 'create' ? 'create_submit' : 'edit_submit';
      reportScheduledTaskAction(submitActionType, {
        source: 'scheduled_task_form',
        ...buildFormAnalyticsParams(form, schedule.kind),
      });

      const existingAgentPayload = task?.payload.kind === PayloadKind.AgentTurn
        ? task.payload
        : null;
      const payload: ScheduledTaskInput['payload'] = isSystemEventTask
        ? {
            kind: PayloadKind.SystemEvent,
            text: form.payloadText.trim(),
          }
        : {
            kind: PayloadKind.AgentTurn,
            message: form.payloadText.trim(),
            model: form.modelId,
            ...(existingAgentPayload?.timeoutSeconds !== undefined
              ? { timeoutSeconds: existingAgentPayload.timeoutSeconds }
              : {}),
            ...(existingAgentPayload?.workingDirectory
              ? { workingDirectory: existingAgentPayload.workingDirectory }
              : {}),
          };
      const isLinkedExecution = form.executionTarget === TaskExecutionTarget.Linked;
      const linkedSession = isLinkedExecution
        ? linkableSessions.find(session => session.id === form.linkedSessionId)
        : undefined;
      const linkedAgentId = linkedSession?.agentId?.trim() || task?.agentId || undefined;
      const legacyTaskBinding = !initialLinkedSessionId && task?.sessionKey ? task : null;
      const resolvedSessionTarget = isLinkedExecution
        ? SessionTarget.Main
        : legacyTaskBinding
          ? legacyTaskBinding.sessionTarget
          : SessionTarget.Isolated;
      const resolvedSessionKey = isLinkedExecution && linkedSession
        ? buildManagedSessionKey(linkedSession.id, linkedAgentId)
        : legacyTaskBinding
          ? legacyTaskBinding.sessionKey
          : null;
      const resolvedSessionMode = form.executionTarget === TaskExecutionTarget.Fresh
        ? SessionReuseMode.NewEachRun
        : SessionReuseMode.Reuse;

      const input: ScheduledTaskInput = {
        name: form.name.trim(),
        description: task?.description ?? '',
        enabled: task?.enabled ?? true,
        schedule,
        sessionTarget: resolvedSessionTarget,
        sessionMode: resolvedSessionMode,
        wakeMode: task?.wakeMode ?? WakeMode.Now,
        payload,
        agentId: isLinkedExecution
          ? (linkedAgentId ?? null)
          : (task?.agentId ?? null),
        sessionKey: resolvedSessionKey,
        delivery:
          form.notifyChannel === 'none'
            ? { mode: DeliveryMode.None }
            : {
                mode: DeliveryMode.Announce,
                channel: form.notifyChannel,
                ...(form.notifyTo ? { to: form.notifyTo } : {}),
                ...(form.notifyAccountId ? { accountId: form.notifyAccountId } : {}),
                ...(popoAtUids.length ? { popoAtUids } : {}),
              },
      };

      if (mode === 'create') {
        const newId = await scheduledTaskService.createTask(input);
        reportScheduledTaskAction('create_success', {
          source: 'scheduled_task_form',
          result: 'success',
          ...buildFormAnalyticsParams(form, schedule.kind),
        });
        onSaved(newId ?? undefined);
      } else if (task) {
        await scheduledTaskService.updateTaskById(task.id, input);
        reportScheduledTaskAction('edit_success', {
          source: 'scheduled_task_form',
          result: 'success',
          ...buildFormAnalyticsParams(form, schedule.kind),
        });
        onSaved();
      }
      initialFormRef.current = JSON.stringify(form);
      initialScheduleRef.current = serializeScheduleFormState(form);
      onDirtyChange?.(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      reportScheduledTaskAction(mode === 'create' ? 'create_failed' : 'edit_failed', {
        source: 'scheduled_task_form',
        result: 'failed',
        errorCode: getErrorCode(err, mode === 'create' ? 'create_failed' : 'edit_failed'),
        ...buildFormAnalyticsParams(form),
      });
      setSubmitError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const errorClass = 'mt-1 text-xs text-red-600 dark:text-red-400';
  const hintClass = 'text-xs text-secondary mt-0.5';

  const handleModelChange = (model: Model | null) => {
    updateForm({ modelId: model ? toOpenClawModelRef(model) : '' });
  };

  const renderCronSection = () => {
    // Derive current cron expression from builder or raw input
    const currentExpr =
      form.cronMode === 'builder' ? cronBuilderToExpr(form.cronBuilder) : form.cronExpr;

    const handleSwitchToRaw = () => {
      if (form.cronMode === 'raw') return;
      updateForm({ cronMode: 'raw', cronExpr: cronBuilderToExpr(form.cronBuilder) });
    };

    const handleSwitchToBuilder = () => {
      if (form.cronMode === 'builder') return;
      const parsed = exprToCronBuilder(form.cronExpr);
      if (parsed && isBuilderCompatibleCron(parsed)) {
        updateForm({ cronMode: 'builder', cronBuilder: parsed });
      } else {
        updateForm({ cronMode: 'builder' });
      }
    };

    const fieldSelectClass = 'h-8 w-full min-w-0 rounded-md border border-border bg-surface px-1.5 text-xs text-foreground outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary/35';

    return (
      <>
        <div className="flex justify-end py-2">
          <div className="inline-flex rounded-lg bg-surface-raised p-0.5">
            <button
              type="button"
              onClick={handleSwitchToBuilder}
              className={`h-7 rounded-md px-2.5 text-xs font-medium transition-colors ${
                form.cronMode === 'builder'
                  ? 'bg-surface text-foreground shadow-sm'
                  : 'text-secondary hover:text-foreground'
              }`}
            >
              {i18nService.t(
                'scheduledTasksFormCronModeBuilder' as Parameters<typeof i18nService.t>[0],
              )}
            </button>
            <button
              type="button"
              onClick={handleSwitchToRaw}
              className={`h-7 rounded-md px-2.5 text-xs font-medium transition-colors ${
                form.cronMode === 'raw'
                  ? 'bg-surface text-foreground shadow-sm'
                  : 'text-secondary hover:text-foreground'
              }`}
            >
              {i18nService.t('scheduledTasksFormCronModeRaw' as Parameters<typeof i18nService.t>[0])}
            </button>
          </div>
        </div>

        {form.cronMode === 'builder' ? (
          <div className="space-y-3 py-3">
            {/* Field labels */}
            <div className="grid grid-cols-5 gap-1.5">
              {(['minute', 'hour', 'dom', 'month', 'dow'] as const).map(field => (
                <div key={field} className="text-center text-[11px] font-medium text-secondary">
                  {i18nService.t(
                    `scheduledTasksFormCronField_${field}` as Parameters<typeof i18nService.t>[0],
                  )}
                </div>
              ))}
            </div>
            {/* Field selects */}
            <div className="grid grid-cols-5 gap-1.5">
              {/* Minute */}
              <select
                aria-label={i18nService.t('scheduledTasksFormCronField_minute' as Parameters<typeof i18nService.t>[0])}
                value={form.cronBuilder.minute}
                onChange={e =>
                  updateForm({ cronBuilder: { ...form.cronBuilder, minute: e.target.value } })
                }
                className={fieldSelectClass}
              >
                <option value="*">*</option>
                {Array.from({ length: 60 }, (_, i) => (
                  <option key={i} value={String(i)}>
                    {String(i).padStart(2, '0')}
                  </option>
                ))}
                {CRON_BUILDER_MINUTE_STEPS.map(step => (
                  <option key={step} value={step}>
                    {step}
                  </option>
                ))}
              </select>
              {/* Hour */}
              <select
                aria-label={i18nService.t('scheduledTasksFormCronField_hour' as Parameters<typeof i18nService.t>[0])}
                value={form.cronBuilder.hour}
                onChange={e =>
                  updateForm({ cronBuilder: { ...form.cronBuilder, hour: e.target.value } })
                }
                className={fieldSelectClass}
              >
                <option value="*">*</option>
                {Array.from({ length: 24 }, (_, i) => (
                  <option key={i} value={String(i)}>
                    {String(i).padStart(2, '0')}
                  </option>
                ))}
                {CRON_BUILDER_HOUR_STEPS.map(step => (
                  <option key={step} value={step}>
                    {step}
                  </option>
                ))}
              </select>
              {/* DOM (day of month) */}
              <select
                aria-label={i18nService.t('scheduledTasksFormCronField_dom' as Parameters<typeof i18nService.t>[0])}
                value={form.cronBuilder.dom}
                onChange={e =>
                  updateForm({ cronBuilder: { ...form.cronBuilder, dom: e.target.value } })
                }
                className={fieldSelectClass}
              >
                <option value="*">*</option>
                {Array.from({ length: 31 }, (_, i) => i + 1).map(d => (
                  <option key={d} value={String(d)}>
                    {d}
                  </option>
                ))}
              </select>
              {/* Month */}
              <select
                aria-label={i18nService.t('scheduledTasksFormCronField_month' as Parameters<typeof i18nService.t>[0])}
                value={form.cronBuilder.month}
                onChange={e =>
                  updateForm({ cronBuilder: { ...form.cronBuilder, month: e.target.value } })
                }
                className={fieldSelectClass}
              >
                <option value="*">*</option>
                {Array.from({ length: 12 }, (_, i) => i + 1).map(m => (
                  <option key={m} value={String(m)}>
                    {m}
                  </option>
                ))}
              </select>
              {/* DOW (day of week) */}
              <select
                aria-label={i18nService.t('scheduledTasksFormCronField_dow' as Parameters<typeof i18nService.t>[0])}
                value={form.cronBuilder.dow}
                onChange={e =>
                  updateForm({ cronBuilder: { ...form.cronBuilder, dow: e.target.value } })
                }
                className={fieldSelectClass}
              >
                <option value="*">*</option>
                {WEEKDAY_KEYS.map((key, idx) => (
                  <option key={idx} value={String(idx)}>
                    {i18nService.t(key)}
                  </option>
                ))}
                <option value="1-5">{i18nService.t('scheduledTasksCronWeekdays')}</option>
                <option value="0,6">{i18nService.t('scheduledTasksCronWeekends')}</option>
              </select>
            </div>
            {/* Generated expression preview */}
            <div className="flex items-center gap-2 rounded-lg bg-surface-raised/45 px-2.5 py-2">
              <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-secondary">
                {currentExpr}
              </span>
              {cronPreview !== null && (
                <span
                  className={`shrink-0 text-[11px] ${cronPreview.ok ? 'text-secondary' : 'text-red-500'}`}
                >
                  {cronPreview.ok
                    ? cronPreview.label
                    : i18nService.t(
                        'scheduledTasksFormCronPreviewInvalid' as Parameters<
                          typeof i18nService.t
                        >[0],
                      )}
                </span>
              )}
            </div>
          </div>
        ) : (
          /* Raw expression input */
          <div className="space-y-2 py-3">
            <input
              type="text"
              value={form.cronExpr}
              onChange={e => updateForm({ cronExpr: e.target.value })}
              placeholder={i18nService.t(
                'scheduledTasksFormCronInputPlaceholder' as Parameters<typeof i18nService.t>[0],
              )}
              className="h-9 w-full rounded-[8px] border border-border bg-surface px-3 font-mono text-sm text-foreground outline-none transition-colors focus:border-foreground/30 focus-visible:ring-2 focus-visible:ring-foreground/[0.06]"
              spellCheck={false}
            />
            <p className={hintClass}>
              {i18nService.t(
                'scheduledTasksFormCronInputHint' as Parameters<typeof i18nService.t>[0],
              )}
            </p>
            {/* Live preview */}
            {form.cronExpr.trim() && cronPreview !== null && (
              <div
                className={`flex items-center gap-1.5 text-xs ${cronPreview.ok ? 'text-secondary' : 'text-red-500'}`}
              >
                {cronPreview.ok ? (
                  <>
                    <span className="opacity-60">
                      {i18nService.t(
                        'scheduledTasksFormCronPreview' as Parameters<typeof i18nService.t>[0],
                      )}
                    </span>
                    <span className="font-medium">{cronPreview.label}</span>
                  </>
                ) : (
                  <span className="font-medium">
                    {i18nService.t(
                      'scheduledTasksFormCronPreviewInvalid' as Parameters<typeof i18nService.t>[0],
                    )}
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Quick pick chips */}
        <div className="space-y-2 py-3">
          <p className="m-0 text-xs text-secondary">
            {i18nService.t(
              'scheduledTasksFormCronQuickTitle' as Parameters<typeof i18nService.t>[0],
            )}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {CRON_QUICK_PICKS.map(({ labelKey, expr }) => {
              const active = currentExpr === expr;
              return (
                <button
                  key={expr}
                  type="button"
                  onClick={() => {
                    const parsed = exprToCronBuilder(expr);
                    updateForm({
                      cronExpr: expr,
                      cronBuilder:
                        parsed && isBuilderCompatibleCron(parsed) ? parsed : form.cronBuilder,
                    });
                  }}
                  className={`rounded-md border px-2 py-1 text-[11px] transition-colors ${
                    active
                      ? 'bg-primary/10 border-primary/40 text-primary font-medium'
                      : 'border-border/70 bg-surface-raised/40 text-secondary hover:bg-surface-raised hover:text-foreground'
                  }`}
                >
                  {i18nService.t(labelKey as Parameters<typeof i18nService.t>[0])}
                  <span className="ml-1.5 opacity-50 font-mono">{expr}</span>
                </button>
              );
            })}
          </div>
        </div>

      </>
    );
  };

  const handlePlanChange = (nextPlan: PlanType) => {
    const patch: Partial<FormState> = { planType: nextPlan, interval: 1 };
    if (
      nextPlan === 'weekly'
      && form.planType !== 'weekly'
      && form.weekdays.length <= 1
    ) {
      patch.weekdays = [...DEFAULT_FORM_STATE.weekdays];
    }
    if (nextPlan === 'cron') {
      patch.cronMode = 'builder';
      patch.cronExpr = form.minute + ' ' + form.hour + ' * * *';
      patch.cronBuilder = {
        ...form.cronBuilder,
        minute: String(form.minute),
        hour: String(form.hour),
        dom: '*',
        month: '*',
        dow: '*',
      };
    } else if (form.planType === 'cron') {
      const expr = form.cronMode === 'builder' ? cronBuilderToExpr(form.cronBuilder) : form.cronExpr;
      const parts = expr.trim().split(' ').filter(Boolean);
      const minute = Number(parts[0]);
      const hour = Number(parts[1]);
      if (Number.isInteger(minute) && minute >= 0 && minute <= 59) patch.minute = minute;
      if (Number.isInteger(hour) && hour >= 0 && hour <= 23) patch.hour = hour;
    }
    updateForm(patch);
  };

  const renderScheduleSection = () => {
    const existingExpr = task?.schedule.kind === ScheduleKind.Cron ? task.schedule.expr : '';
    const existingTz = task?.schedule.kind === ScheduleKind.Cron ? (task.schedule.tz ?? '') : '';
    const canEditAdvancedAsCron =
      Boolean(existingExpr.trim()) && existingExpr.trim().split(' ').filter(Boolean).length === 5;
    return (
      <TaskFormScheduleSection
        form={form}
        errors={errors}
        updateForm={updateForm}
        onPlanChange={handlePlanChange}
        cronFields={isCron ? renderCronSection() : null}
        advancedScheduleLabel={task ? formatScheduleLabel(task.schedule) : ''}
        canEditAdvancedAsCron={canEditAdvancedAsCron}
        onEditAdvancedAsCron={() => {
          const parsed = exprToCronBuilder(existingExpr);
          const useBuilder = parsed !== null && isBuilderCompatibleCron(parsed);
          updateForm({
            planType: 'cron',
            cronExpr: existingExpr,
            cronTz: existingTz,
            cronMode: useBuilder ? 'builder' : 'raw',
            ...(useBuilder ? { cronBuilder: parsed } : {}),
          });
        }}
      />
    );
  };

  const renderNotifyRow = () => (
    <TaskNotificationFields
      value={{
        notifyChannel: form.notifyChannel,
        notifyTo: form.notifyTo,
        popoMentions: form.popoMentions,
        notifyAccountId: form.notifyAccountId,
      }}
      noneChannelValue={DEFAULT_FORM_STATE.notifyChannel}
      channelOptions={channelOptions}
      conversations={conversations}
      conversationsLoading={conversationsLoading}
      errors={errors}
      onChange={updateForm}
      onClearError={(key) => setErrors(current => {
        if (!current[key]) return current;
        const next = { ...current };
        delete next[key];
        return next;
      })}
    />
  );

  const payloadCharCount = form.payloadText.length;
  const formPageClass = embedded ? 'px-5 pb-6 pt-5' : fullPageFormClass;
  const formContentClass = embedded ? 'w-full' : fullContentFormClass;
  const isLinkedExecution = form.executionTarget === TaskExecutionTarget.Linked;
  const selectedLinkedSession = linkableSessions.find(
    session => session.id === form.linkedSessionId,
  );
  const editNextRunSummary = task
    ? (!task.enabled
      ? i18nService.t('scheduledTasksFilterPaused')
      : task.state.nextRunAtMs
        ? i18nService.t('scheduledTasksNextRun') + ' '
          + formatDateTimeMinute(new Date(task.state.nextRunAtMs))
          + (formatNextRunRelative(task.state.nextRunAtMs)
            ? ' (' + formatNextRunRelative(task.state.nextRunAtMs) + ')'
            : '')
        : formatScheduleLabel(task.schedule))
    : '';
  const openTemplatePicker = () => {
    reportScheduledTaskAction('template_picker_open', {
      source: 'scheduled_task_form',
      ...buildFormAnalyticsParams(form),
    });
    setShowTemplatePicker(true);
  };

  return (
    <>
    <div className="flex h-full min-h-0 flex-col">
      <div className={'min-h-0 flex-1 overflow-y-auto ' + formPageClass}>
        <div className={formContentClass + ' space-y-5'}>
          {!embedded && (
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-xl font-semibold text-foreground">
                  {mode === 'create'
                    ? i18nService.t('scheduledTasksFormCreate')
                    : i18nService.t('scheduledTasksFormUpdate')}
                </h2>
                <p className="mt-1 text-sm text-secondary">
                  {i18nService.t('scheduledTasksFormSubtitle')}
                </p>
              </div>
              {mode === 'create' && (
                <button
                  type="button"
                  onClick={openTemplatePicker}
                  className="h-8 shrink-0 rounded-lg border border-border bg-surface px-3 text-sm font-medium text-foreground transition-colors hover:bg-surface-raised"
                >
                  {i18nService.t('scheduledTasksTemplateUse')}
                </button>
              )}
            </div>
          )}

          {mode === 'edit' && task && (
            <header className="min-w-0">
              <h2 className="m-0 break-words text-[20px] font-medium leading-7 text-foreground">
                {form.name.trim() || task.name}
              </h2>
              <p className="m-0 mt-0.5 min-h-5 break-words text-[13px] leading-5 text-secondary">
                {editNextRunSummary}
              </p>
            </header>
          )}

          {mode === 'create' && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={openTemplatePicker}
                className="h-8 shrink-0 rounded-lg border border-border bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
              >
                {i18nService.t('scheduledTasksTemplateUse')}
              </button>
            </div>
          )}

          <div className="space-y-2">
            <label
              htmlFor="scheduled-task-name"
              className="block text-[13px] font-medium leading-5 text-foreground"
            >
              {i18nService.t('scheduledTasksFormName')}
              <span className="ml-0.5 text-red-500 dark:text-red-400">*</span>
            </label>
            <input
              id="scheduled-task-name"
              type="text"
              value={form.name}
              onChange={event => updateForm({ name: event.target.value })}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'scheduled-task-name-error' : undefined}
              className="h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-sm text-foreground outline-none transition-colors placeholder:text-secondary/55 focus:border-foreground/30 focus-visible:ring-2 focus-visible:ring-foreground/[0.06]"
              placeholder={i18nService.t('scheduledTasksFormNamePlaceholder')}
            />
            {errors.name && <p id="scheduled-task-name-error" role="alert" className={errorClass}>{errors.name}</p>}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="scheduled-task-instruction"
                className="block text-[13px] font-medium leading-5 text-foreground"
              >
                {i18nService.t('scheduledTasksFormPayloadTextAgent')}
                <span className="ml-0.5 text-red-500 dark:text-red-400">*</span>
              </label>
              {payloadCharCount > 0 && (
                <span className="text-xs tabular-nums text-secondary">
                  {i18nService
                    .t('scheduledTasksFormCharCount' as Parameters<typeof i18nService.t>[0])
                    .replace('{count}', String(payloadCharCount))}
                </span>
              )}
            </div>
            <div className="relative rounded-[10px] border border-border bg-surface transition-colors focus-within:border-foreground/30 focus-within:ring-2 focus-within:ring-foreground/[0.06]">
              <textarea
                id="scheduled-task-instruction"
                value={form.payloadText}
                onChange={event => updateForm({ payloadText: event.target.value })}
                aria-invalid={Boolean(errors.payloadText)}
                aria-describedby={errors.payloadText ? 'scheduled-task-instruction-error' : undefined}
                className="block min-h-[112px] max-h-[160px] w-full resize-none overflow-y-auto rounded-[10px] bg-transparent px-3 py-3 pr-10 text-sm leading-6 text-foreground outline-none placeholder:text-secondary/55"
                placeholder={i18nService.t('scheduledTasksFormPromptPlaceholder')}
              />
              <button
                type="button"
                onClick={() => {
                  reportScheduledTaskAction('payload_editor_open', {
                    source: 'scheduled_task_form',
                    mode,
                    charCount: payloadCharCount,
                  });
                  setPayloadEditorOpen(true);
                }}
                title={i18nService.t('scheduledTasksFormPayloadExpand')}
                aria-label={i18nService.t('scheduledTasksFormPayloadExpand')}
                className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-md text-secondary/70 transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
              >
                <ArrowsPointingOutIcon className="h-4 w-4" />
              </button>
            </div>
            {errors.payloadText && <p id="scheduled-task-instruction-error" role="alert" className={errorClass}>{errors.payloadText}</p>}
          </div>

          <div id="scheduled-task-linked-session" className="scroll-mt-24 space-y-2 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-primary/20" tabIndex={-1}>
            <TaskFormCard className="scroll-mt-24">
              <TaskExecutionTargetMenu
                value={form.executionTarget}
                onChange={(value) => {
                  updateForm({
                    executionTarget: value,
                    ...(value === TaskExecutionTarget.Linked && !form.linkedSessionId
                      ? { linkedSessionId: linkableSessions[0]?.id ?? '' }
                      : {}),
                  });
                  setErrors(current => {
                    if (!current.linkedSessionId) return current;
                    const next = { ...current };
                    delete next.linkedSessionId;
                    return next;
                  });
                }}
              />
              {isLinkedExecution && (
                <TaskLinkedSessionRow
                  value={form.linkedSessionId}
                  sessions={linkableSessions}
                  loading={linkableSessionsLoading}
                  onChange={(id) => {
                    updateForm({ linkedSessionId: id });
                    setErrors(current => {
                      if (!current.linkedSessionId) return current;
                      const next = { ...current };
                      delete next.linkedSessionId;
                      return next;
                    });
                  }}
                />
              )}
            </TaskFormCard>
            {errors.linkedSessionId && (
              <p role="alert" className={errorClass}>{errors.linkedSessionId}</p>
            )}
          </div>

          <div id="scheduled-task-schedule-section" className="scroll-mt-24 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-primary/20" tabIndex={-1}>
            {renderScheduleSection()}
          </div>

          <section id="scheduled-task-model-section" className="scroll-mt-24 space-y-2 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-primary/20" tabIndex={-1}>
            <h3 className="m-0 text-[13px] font-medium leading-5 text-foreground">
              {i18nService.t('scheduledTasksFormRunSettings')}
            </h3>
            <TaskFormCard>
              {!isSystemEventTask && (
                <TaskFormRow label={i18nService.t('scheduledTasksFormModel')}>
                  <ModelSelector
                    compact
                    portal
                    dropdownDirection="down"
                    alignDropdownToTriggerEnd
                    value={selectedModelValue}
                    onChange={handleModelChange}
                  />
                </TaskFormRow>
              )}
            </TaskFormCard>
            {!isSystemEventTask && (errors.modelId || selectedModelIsInvalid) && (
              <p role="alert" className={errorClass}>
                {errors.modelId || i18nService.t('scheduledTasksFormValidationModelUnavailable')}
              </p>
            )}
          </section>

          <div id="scheduled-task-notify-section" className="scroll-mt-24 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-primary/20" tabIndex={-1}>
            {renderNotifyRow()}
          </div>
        </div>
      </div>

      {mode === 'edit' && task && form.executionTarget !== TaskExecutionTarget.Fresh && (
        <div className="flex min-h-[48px] shrink-0 items-center justify-between gap-4 border-t border-border/70 bg-background px-5 py-2.5 text-[13px]">
          <span className="shrink-0 text-secondary">
            {i18nService.t('scheduledTasksFormLinkedSession')}
          </span>
          {isLinkedExecution ? (
            selectedLinkedSession ? (
              onOpenLinkedSession ? (
                <button
                  type="button"
                  onClick={() => onOpenLinkedSession(selectedLinkedSession.id)}
                  title={i18nService.t('scheduledTasksFormLinkedSessionOpen')}
                  className="inline-flex max-w-[65%] items-center gap-1 rounded-lg border border-border/70 bg-surface px-2.5 py-1.5 text-xs text-foreground transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
                >
                  <span className="truncate">{selectedLinkedSession.title}</span>
                  <ChevronRightIcon className="h-3.5 w-3.5 shrink-0 text-secondary" />
                </button>
              ) : (
                <span className="max-w-[65%] truncate rounded-lg border border-border/70 bg-surface px-2.5 py-1.5 text-xs text-foreground">
                  {selectedLinkedSession.title}
                </span>
              )
            ) : (
              <span className="truncate text-secondary">
                {form.linkedSessionId
                  ? i18nService.t('scheduledTasksFormLinkedSessionMissing')
                  : i18nService.t('scheduledTasksFormLinkedSessionSelect')}
              </span>
            )
          ) : (
            <span className="truncate text-secondary">
              {i18nService.t('scheduledTasksFormLinkedSessionAfterFirstRun')}
            </span>
          )}
        </div>
      )}

      {submitError && (
        <div className={embedded ? 'px-5 pb-2' : 'px-6 pb-2 sm:px-8 lg:px-10'}>
          <div role="alert" className={formContentClass + ' flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2'}>
            <span className="min-w-0 break-words text-xs text-red-600 dark:text-red-400">
              {i18nService.t('scheduledTasksFormSubmitError')}
              {submitError}
            </span>
            <button
              type="button"
              onClick={() => setSubmitError(null)}
              className="ml-auto shrink-0 p-0.5 text-red-400 transition-colors hover:text-red-600 dark:hover:text-red-300"
              aria-label={i18nService.t('close')}
            >
              <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor">
                <path
                  fillRule="evenodd"
                  d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                  clipRule="evenodd"
                />
              </svg>
            </button>
          </div>
        </div>
      )}

      <div className={'shrink-0 border-t border-border/70 bg-background ' + (embedded ? 'px-5 py-3' : 'px-6 py-3 sm:px-8 lg:px-10')}>
        <div className={formContentClass + ' flex items-center justify-end gap-2'}>
          <button
            type="button"
            onClick={() => {
              reportScheduledTaskAction('form_cancel', {
                source: 'scheduled_task_form',
                isDirty,
                ...buildFormAnalyticsParams(form),
              });
              onCancel();
            }}
            className="h-8 rounded-lg px-3 text-[13px] text-secondary transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
          >
            {mode === 'edit'
              ? i18nService.t('scheduledTasksFormDiscard')
              : i18nService.t('cancel')}
          </button>
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={submitting || (mode === 'edit' && !isDirty)}
            className="h-9 rounded-lg bg-primary px-4 text-[13px] font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-40"
          >
            {submitting
              ? i18nService.t('saving')
              : mode === 'create'
                ? i18nService.t('scheduledTasksFormCreate')
                : i18nService.t('scheduledTasksFormSaveChanges')}
          </button>
        </div>
      </div>
    </div>
    {mode === 'create' && showTemplatePicker && (
      <ScheduledTaskTemplatePickerModal
        templates={SCHEDULED_TASK_TEMPLATES}
        onClose={() => {
          reportScheduledTaskAction('template_picker_close', {
            source: 'scheduled_task_form',
            mode,
            closeReason: 'close',
          });
          setShowTemplatePicker(false);
        }}
        onNew={() => {
          reportScheduledTaskAction('template_picker_close', {
            source: 'scheduled_task_form',
            mode,
            closeReason: 'new_blank',
          });
          setShowTemplatePicker(false);
        }}
        onSelect={handleApplyTemplate}
      />
    )}
    {payloadEditorOpen && (
      <Modal
        isOpen
        onClose={() => setPayloadEditorOpen(false)}
        ariaLabelledby="scheduled-task-payload-editor-title"
        overlayClassName={MODAL_OVERLAY_NESTED_CLASS}
        className={`modal-content flex h-[min(720px,calc(100vh-48px))] w-[min(960px,calc(100vw-32px))] flex-col overflow-hidden ${MODAL_SURFACE_CLASS}`}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 px-5 py-4">
          <div className="min-w-0">
            <h2 id="scheduled-task-payload-editor-title" className="text-lg font-semibold text-foreground">
              {i18nService.t('scheduledTasksFormPayloadTextAgent')}
            </h2>
            {!isSystemEventTask && (
              <p className="mt-0.5 text-sm text-secondary">
                {i18nService.t('scheduledTasksFormPayloadTextAgentHint')}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setPayloadEditorOpen(false)}
            title={i18nService.t('scheduledTasksFormPayloadCollapse')}
            aria-label={i18nService.t('scheduledTasksFormPayloadCollapse')}
            className="p-2 rounded-lg hover:bg-surface-raised transition-colors"
          >
            <ArrowsPointingInIcon className="h-5 w-5 text-secondary" />
          </button>
        </div>
        <textarea
          ref={payloadEditorTextareaRef}
          value={form.payloadText}
          onChange={event => updateForm({ payloadText: event.target.value })}
          placeholder={i18nService.t('scheduledTasksFormPromptPlaceholder')}
          className="min-h-0 w-full flex-1 resize-none bg-transparent px-5 pt-1 pb-4 text-sm leading-6 text-foreground focus:outline-none"
        />
        <div className="flex shrink-0 items-center justify-between border-t border-border/60 px-5 py-3">
          <span className="text-xs text-secondary tabular-nums">
            {i18nService
              .t('scheduledTasksFormCharCount' as Parameters<typeof i18nService.t>[0])
              .replace('{count}', String(payloadCharCount))}
          </span>
          <button
            type="button"
            onClick={() => setPayloadEditorOpen(false)}
            className="rounded-lg bg-primary px-4 py-1.5 text-[14px] font-semibold leading-5 text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            {i18nService.t('scheduledTasksFormPayloadEditorDone')}
          </button>
        </div>
      </Modal>
    )}
    </>
  );
};

export default TaskForm;

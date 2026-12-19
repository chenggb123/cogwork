import React from 'react';

import { i18nService } from '../../services/i18n';
import {
  TaskFormCard,
  TaskFormRow,
  TaskSelectRow,
  TaskStepperRow,
  TaskTimeZoneRow,
} from './TaskFormControls';
import type { PlanType } from './utils';

export interface ScheduleFormValue {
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
  cronTz: string;
}

interface TaskFormScheduleSectionProps {
  form: ScheduleFormValue;
  errors: Record<string, string>;
  updateForm: (patch: Partial<ScheduleFormValue>) => void;
  onPlanChange: (planType: PlanType) => void;
  cronFields: React.ReactNode;
  advancedScheduleLabel: string;
  canEditAdvancedAsCron: boolean;
  onEditAdvancedAsCron: () => void;
}

const WEEKDAY_OPTIONS_ZH: ReadonlyArray<[string, number]> = [
  ['scheduledTasksFormWeekShortMon', 1],
  ['scheduledTasksFormWeekShortTue', 2],
  ['scheduledTasksFormWeekShortWed', 3],
  ['scheduledTasksFormWeekShortThu', 4],
  ['scheduledTasksFormWeekShortFri', 5],
  ['scheduledTasksFormWeekShortSat', 6],
  ['scheduledTasksFormWeekShortSun', 0],
];

const WEEKDAY_OPTIONS_EN: ReadonlyArray<[string, number]> = [
  ['scheduledTasksFormWeekShortSun', 0],
  ['scheduledTasksFormWeekShortMon', 1],
  ['scheduledTasksFormWeekShortTue', 2],
  ['scheduledTasksFormWeekShortWed', 3],
  ['scheduledTasksFormWeekShortThu', 4],
  ['scheduledTasksFormWeekShortFri', 5],
  ['scheduledTasksFormWeekShortSat', 6],
];

const TaskFormScheduleSection: React.FC<TaskFormScheduleSectionProps> = ({
  form,
  errors,
  updateForm,
  onPlanChange,
  cronFields,
  advancedScheduleLabel,
  canEditAdvancedAsCron,
  onEditAdvancedAsCron,
}) => {
  const planOptions = [
    { value: 'daily', label: i18nService.t('scheduledTasksFormScheduleModeDaily') },
    { value: 'weekly', label: i18nService.t('scheduledTasksFormScheduleModeWeekly') },
    { value: 'monthly', label: i18nService.t('scheduledTasksFormScheduleModeMonthly') },
    { value: 'hourly', label: i18nService.t('scheduledTasksFormScheduleModeHourly') },
    { value: 'once', label: i18nService.t('scheduledTasksFormScheduleModeOnce') },
    { value: 'cron', label: i18nService.t('scheduledTasksFormScheduleCron') },
  ];
  const timeValue = `${String(form.hour).padStart(2, '0')}:${String(form.minute).padStart(2, '0')}`;
  const handleTimeChange = (value: string) => {
    const [hour, minute] = value.split(':').map(Number);
    if (!Number.isNaN(hour) && !Number.isNaN(minute)) {
      updateForm({ hour, minute });
    }
  };
  const dateValue = `${form.year}-${String(form.month).padStart(2, '0')}-${String(form.day).padStart(2, '0')}`;
  const fullTimeValue = `${timeValue}:${String(form.second).padStart(2, '0')}`;
  const weekdayOptions = i18nService.getLanguage() === 'zh'
    ? WEEKDAY_OPTIONS_ZH
    : WEEKDAY_OPTIONS_EN;

  if (form.planType === 'advanced') {
    return (
      <div className="space-y-2">
        <h3 className="m-0 text-[13px] font-medium leading-5 text-foreground">
          {i18nService.t('scheduledTasksFormRunAt')}
        </h3>
        <TaskFormCard>
          <TaskFormRow label={i18nService.t('scheduledTasksFormRepeat')}>
            <span className="truncate text-sm text-secondary" title={advancedScheduleLabel}>
              {advancedScheduleLabel}
            </span>
          </TaskFormRow>
          {canEditAdvancedAsCron && (
            <div className="flex justify-end py-2.5">
              <button
                type="button"
                onClick={onEditAdvancedAsCron}
                className="h-8 rounded-lg border border-border bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
              >
                {i18nService.t(
                  'scheduledTasksFormAdvancedEditAsCron' as Parameters<typeof i18nService.t>[0],
                )}
              </button>
            </div>
          )}
        </TaskFormCard>
      </div>
    );
  }

  const intervalUnit = form.planType === 'hourly'
    ? i18nService.t('scheduledTasksFormIntervalHours')
    : i18nService.t('scheduledTasksFormIntervalDays');
  const intervalMax = form.planType === 'hourly' ? 23 : 31;

  return (
    <div className="space-y-2">
      <h3 className="m-0 text-[13px] font-medium leading-5 text-foreground">
        {i18nService.t('scheduledTasksFormRunAt')}
      </h3>
      <TaskFormCard>
        <TaskSelectRow
          label={i18nService.t('scheduledTasksFormRepeat')}
          ariaLabel={i18nService.t('scheduledTasksFormRepeat')}
          value={form.planType}
          options={planOptions}
          onChange={value => onPlanChange(value as PlanType)}
        />

        {(form.planType === 'hourly' || form.planType === 'daily') && (
          <TaskStepperRow
            label={i18nService.t('scheduledTasksFormRepeatInterval')}
            value={form.interval}
            min={1}
            max={intervalMax}
            unit={intervalUnit}
            onChange={value => updateForm({ interval: value })}
          />
        )}

        {form.planType === 'hourly' && (
          <TaskSelectRow
            label={i18nService.t('scheduledTasksFormMinute')}
            ariaLabel={i18nService.t('scheduledTasksFormMinute')}
            value={String(form.minute)}
            options={Array.from({ length: 60 }, (_, minute) => ({
              value: String(minute),
              label: String(minute).padStart(2, '0'),
            }))}
            onChange={value => updateForm({ minute: Number(value) })}
          />
        )}

        {form.planType === 'once' && (
          <TaskFormRow label={i18nService.t('scheduledTasksFormDatetime')}>
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              <input
                type="date"
                value={dateValue}
                aria-label={i18nService.t('scheduledTasksFormDate')}
                onChange={event => {
                  const [year, month, day] = event.target.value.split('-').map(Number);
                  if (!Number.isNaN(year) && !Number.isNaN(month) && !Number.isNaN(day)) {
                    updateForm({ year, month, day });
                  }
                }}
                className="h-8 rounded-md bg-transparent px-2 text-right text-sm text-foreground outline-none transition-colors hover:bg-surface-raised focus-visible:ring-2 focus-visible:ring-primary/35"
              />
              <input
                type="time"
                step="1"
                value={fullTimeValue}
                aria-label={i18nService.t('scheduledTasksFormTime')}
                onChange={event => {
                  const parts = event.target.value.split(':').map(Number);
                  const patch: Partial<ScheduleFormValue> = {};
                  if (!Number.isNaN(parts[0])) patch.hour = parts[0];
                  if (!Number.isNaN(parts[1])) patch.minute = parts[1];
                  if (parts.length > 2 && !Number.isNaN(parts[2])) patch.second = parts[2];
                  updateForm(patch);
                }}
                className="h-8 w-[108px] rounded-md bg-transparent pl-2 pr-2 text-right text-sm tabular-nums text-foreground outline-none transition-colors hover:bg-surface-raised focus-visible:ring-2 focus-visible:ring-primary/35"
              />
            </div>
          </TaskFormRow>
        )}

        {(form.planType === 'daily' || form.planType === 'weekly' || form.planType === 'monthly') && (
          <TaskFormRow label={i18nService.t('scheduledTasksFormTime')}>
            <input
              type="time"
              value={timeValue}
              aria-label={i18nService.t('scheduledTasksFormTime')}
              onChange={event => handleTimeChange(event.target.value)}
              className="h-8 w-[108px] rounded-md bg-transparent pl-2 pr-2 text-right text-sm tabular-nums text-foreground outline-none transition-colors hover:bg-surface-raised focus-visible:ring-2 focus-visible:ring-primary/35"
            />
          </TaskFormRow>
        )}

        {form.planType === 'weekly' && (
          <TaskFormRow label={i18nService.t('scheduledTasksFormWeekdays')}>
            <div
              role="group"
              aria-label={i18nService.t('scheduledTasksFormWeekdays')}
              className="flex flex-wrap justify-end gap-1.5 py-1"
            >
              {weekdayOptions.map(([labelKey, dayValue]) => {
                const selected = form.weekdays.includes(dayValue);
                return (
                  <button
                    key={dayValue}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      const next = selected
                        ? form.weekdays.filter(day => day !== dayValue)
                        : [...form.weekdays, dayValue];
                      updateForm({ weekdays: next });
                    }}
                    className={`inline-flex h-7 min-w-7 items-center justify-center rounded-full px-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 ${
                      selected
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-surface-raised text-secondary hover:text-foreground'
                    }`}
                  >
                    {i18nService.t(labelKey as Parameters<typeof i18nService.t>[0])}
                  </button>
                );
              })}
            </div>
          </TaskFormRow>
        )}

        {form.planType === 'monthly' && (
          <TaskStepperRow
            label={i18nService.t('scheduledTasksFormMonthDay')}
            value={form.monthDay}
            min={1}
            max={31}
            unit={i18nService.t('scheduledTasksFormMonthDaySuffix')}
            onChange={value => updateForm({ monthDay: value })}
          />
        )}

        {form.planType === 'cron' && cronFields}

        {form.planType !== 'once' && (
          <TaskTimeZoneRow
            value={form.cronTz}
            onChange={value => updateForm({ cronTz: value })}
          />
        )}
      </TaskFormCard>
      {errors.schedule && (
        <p className="m-0 text-xs text-red-500">{errors.schedule}</p>
      )}
    </div>
  );
};

export default TaskFormScheduleSection;

import {
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
} from '@heroicons/react/24/outline';
import React, { useEffect, useId, useRef, useState } from 'react';

import { i18nService } from '../../services/i18n';
import { CONTROL_FOCUS_CLASS, POPOVER_SURFACE_CLASS } from '../ui/overlayStyles';

interface TaskFormCardProps {
  children: React.ReactNode;
  className?: string;
}

export const TaskFormCard: React.FC<TaskFormCardProps> = ({ children, className = '' }) => (
  <div className={`divide-y divide-border/65 rounded-[10px] border border-border bg-surface px-3 ${className}`}>
    {children}
  </div>
);

interface TaskFormRowProps {
  label: React.ReactNode;
  children: React.ReactNode;
  htmlFor?: string;
  className?: string;
}

export const TaskFormRow: React.FC<TaskFormRowProps> = ({
  label,
  children,
  htmlFor,
  className = '',
}) => (
  <div className={`flex min-h-[48px] items-center justify-between gap-3 py-1.5 ${className}`}>
    {htmlFor ? (
      <label htmlFor={htmlFor} className="shrink-0 text-sm leading-5 text-foreground">
        {label}
      </label>
    ) : (
      <span className="shrink-0 text-sm leading-5 text-foreground">{label}</span>
    )}
    <div className="flex min-w-0 items-center justify-end">{children}</div>
  </div>
);

export interface TaskFormOption {
  value: string;
  label: string;
}

interface TaskSelectRowProps {
  label: React.ReactNode;
  value: string;
  options: readonly TaskFormOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  disabled?: boolean;
}

export const TaskSelectRow: React.FC<TaskSelectRowProps> = ({
  label,
  value,
  options,
  onChange,
  ariaLabel,
  disabled = false,
}) => {
  const id = useId();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);
  const selected = options.find(option => option.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleEscape);
    const focusFrame = window.requestAnimationFrame(() => {
      const items = listboxRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]');
      const selectedIndex = Math.max(
        Array.from(items ?? []).findIndex(
          item => item.getAttribute('aria-selected') === 'true',
        ),
        0,
      );
      items?.[selectedIndex]?.focus({ preventScroll: true });
    });
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const focusOption = (index: number) => {
    const items = Array.from(
      listboxRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [],
    );
    if (items.length === 0) return;
    const normalized = (index + items.length) % items.length;
    items[normalized]?.focus({ preventScroll: true });
  };

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
    }
  };

  const handleListboxKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      listboxRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [],
    );
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusOption(currentIndex + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusOption(currentIndex - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusOption(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusOption(items.length - 1);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <TaskFormRow label={label} htmlFor={id}>
      <div ref={containerRef} className="relative inline-flex min-w-0 items-center justify-end">
        <button
          ref={triggerRef}
          id={id}
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? `${id}-listbox` : undefined}
          aria-label={ariaLabel}
          onKeyDown={handleTriggerKeyDown}
          onClick={() => setOpen(current => !current)}
          className={`flex max-w-[280px] items-center gap-1 rounded-lg py-1 pl-2 pr-1.5 text-right text-sm leading-5 text-foreground transition-colors hover:bg-surface-raised disabled:cursor-default disabled:opacity-55 ${CONTROL_FOCUS_CLASS}`}
        >
          <span className="truncate">{selected?.label ?? value}</span>
          <ChevronDownIcon
            className={`h-3.5 w-3.5 shrink-0 text-secondary transition-transform ${
              open ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {open && (
          <div
            ref={listboxRef}
            id={`${id}-listbox`}
            role="listbox"
            aria-labelledby={id}
            onKeyDown={handleListboxKeyDown}
            className={`popover-enter absolute right-0 top-full z-50 mt-1.5 max-h-64 w-[280px] max-w-[calc(100vw-40px)] overflow-y-auto p-1 ${POPOVER_SURFACE_CLASS}`}
          >
            {options.map((option) => {
              const active = option.value === value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onChange(option.value);
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-[13px] leading-5 text-foreground transition-colors hover:bg-surface-raised focus-visible:bg-surface-raised ${CONTROL_FOCUS_CLASS} ${
                    active ? 'bg-surface-raised font-medium' : ''
                  }`}
                >
                  <span className="min-w-0 truncate">{option.label}</span>
                  {active && <CheckIcon className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </TaskFormRow>
  );
};

interface TaskStepperRowProps {
  label: React.ReactNode;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  unit?: string;
  disabled?: boolean;
}

export const TaskStepperRow: React.FC<TaskStepperRowProps> = ({
  label,
  value,
  min,
  max,
  onChange,
  unit,
  disabled = false,
}) => {
  const id = useId();
  const clamp = (next: number) => Math.min(max, Math.max(min, next));

  return (
    <TaskFormRow label={label} htmlFor={id}>
      <span className="inline-flex items-center gap-2">
        <span className="group/stepper relative inline-flex h-9 min-w-[72px] items-center justify-center rounded-[10px] bg-surface-raised">
          <input
            id={id}
            type="number"
            min={min}
            max={max}
            step={1}
            value={value}
            disabled={disabled}
            onChange={(event) => {
              const next = Number(event.target.value);
              if (event.target.value !== '' && Number.isSafeInteger(next)) {
                onChange(clamp(next));
              }
            }}
            className="h-full w-[72px] appearance-none bg-transparent px-5 text-center text-sm tabular-nums text-foreground outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none focus-visible:ring-2 focus-visible:ring-primary/35 disabled:opacity-55"
          />
          <span className="absolute right-1.5 flex flex-col gap-0.5 opacity-0 transition-opacity group-hover/stepper:opacity-100 group-focus-within/stepper:opacity-100">
            <button
              type="button"
              disabled={disabled || value >= max}
              aria-label={i18nService.t('scheduledTasksFormStepIncrease')}
              onClick={() => onChange(clamp(value + 1))}
              className="inline-flex h-3 w-4 items-center justify-center rounded bg-surface text-secondary transition-colors hover:text-foreground disabled:opacity-30"
            >
              <ChevronUpIcon className="h-2.5 w-2.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={disabled || value <= min}
              aria-label={i18nService.t('scheduledTasksFormStepDecrease')}
              onClick={() => onChange(clamp(value - 1))}
              className="inline-flex h-3 w-4 items-center justify-center rounded bg-surface text-secondary transition-colors hover:text-foreground disabled:opacity-30"
            >
              <ChevronDownIcon className="h-2.5 w-2.5" aria-hidden="true" />
            </button>
          </span>
        </span>
        {unit && <span className="text-xs text-secondary">{unit}</span>}
      </span>
    </TaskFormRow>
  );
};

const COMMON_TIME_ZONES = [
  '',
  'UTC',
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Asia/Singapore',
  'Europe/London',
  'Europe/Paris',
  'America/New_York',
  'America/Los_Angeles',
] as const;

const formatTimeZoneOffset = (timeZone: string): string => {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'shortOffset',
    }).formatToParts(new Date());
    const raw = parts.find(part => part.type === 'timeZoneName')?.value ?? '';
    const match = raw.match(/^GMT([+-])(\d{1,2})(?::?(\d{2}))?$/i);
    if (!match) return raw.replace(/^GMT$/i, 'UTC+00:00');
    const [, sign, hours, minutes = '00'] = match;
    return `UTC${sign}${hours.padStart(2, '0')}:${minutes}`;
  } catch {
    return 'UTC';
  }
};

export const formatTaskTimeZoneLabel = (timeZone: string): string => {
  const systemZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const resolvedZone = timeZone.trim() || systemZone;
  const offset = formatTimeZoneOffset(resolvedZone);
  let zoneName = resolvedZone;
  try {
    const locale = i18nService.getLanguage() === 'zh' ? 'zh-CN' : 'en-US';
    const parts = new Intl.DateTimeFormat(locale, {
      timeZone: resolvedZone,
      timeZoneName: 'long',
    }).formatToParts(new Date());
    zoneName = parts.find(part => part.type === 'timeZoneName')?.value || resolvedZone;
  } catch {
    zoneName = resolvedZone;
  }
  if (!timeZone.trim()) {
    return `${offset} · ${zoneName} (${i18nService.t('scheduledTasksFormTimezoneSystem')})`;
  }
  return `${offset} · ${zoneName}`;
};

interface TaskTimeZoneRowProps {
  value: string;
  onChange: (value: string) => void;
}

export const TaskTimeZoneRow: React.FC<TaskTimeZoneRowProps> = ({ value, onChange }) => {
  const zones = value && !COMMON_TIME_ZONES.includes(value as (typeof COMMON_TIME_ZONES)[number])
    ? [...COMMON_TIME_ZONES, value]
    : COMMON_TIME_ZONES;
  const options = zones.map(zone => ({
    value: zone,
    label: formatTaskTimeZoneLabel(zone),
  }));

  return (
    <TaskSelectRow
      label={i18nService.t('scheduledTasksFormTimezone')}
      ariaLabel={i18nService.t('scheduledTasksFormTimezone')}
      value={value}
      options={options}
      onChange={onChange}
    />
  );
};

import {
  CheckIcon,
  ChevronDownIcon,
} from '@heroicons/react/24/outline';
import React, { useEffect, useRef, useState } from 'react';

import { i18nService } from '../../services/i18n';
import { CONTROL_FOCUS_CLASS, POPOVER_SURFACE_CLASS } from '../ui/overlayStyles';

export const TaskExecutionTarget = {
  Linked: 'linked',
  Reuse: 'reuse',
  Fresh: 'fresh',
} as const;
export type TaskExecutionTarget =
  typeof TaskExecutionTarget[keyof typeof TaskExecutionTarget];

interface TaskExecutionTargetMenuProps {
  value: TaskExecutionTarget;
  onChange: (value: TaskExecutionTarget) => void;
}

const TaskExecutionTargetMenu: React.FC<TaskExecutionTargetMenuProps> = ({
  value,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const options: Array<{
    value: TaskExecutionTarget;
    label: string;
    description?: string;
  }> = [
    {
      value: TaskExecutionTarget.Linked,
      label: i18nService.t('scheduledTasksFormExecutionLinked'),
    },
    {
      value: TaskExecutionTarget.Reuse,
      label: i18nService.t('scheduledTasksFormExecutionReuse'),
      description: i18nService.t('scheduledTasksFormExecutionReuseHint'),
    },
    {
      value: TaskExecutionTarget.Fresh,
      label: i18nService.t('scheduledTasksFormExecutionFresh'),
      description: i18nService.t('scheduledTasksFormExecutionFreshHint'),
    },
  ];
  const selected = options.find(option => option.value === value) ?? options[1]!;

  useEffect(() => {
    if (!open) return undefined;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    const focusFrame = window.requestAnimationFrame(() => {
      const items = menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]');
      const selectedIndex = Math.max(
        Array.from(items ?? []).findIndex(
          item => item.getAttribute('aria-checked') === 'true',
        ),
        0,
      );
      items?.[selectedIndex]?.focus({ preventScroll: true });
    });
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      return;
    }
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    }
  };

  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [],
    );
    if (items.length === 0) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    let nextIndex: number | null = null;
    if (event.key === 'ArrowDown') {
      nextIndex = currentIndex < items.length - 1 ? currentIndex + 1 : 0;
    } else if (event.key === 'ArrowUp') {
      nextIndex = currentIndex > 0 ? currentIndex - 1 : items.length - 1;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = items.length - 1;
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
      return;
    } else if (event.key === 'Tab') {
      setOpen(false);
      return;
    }
    if (nextIndex !== null) {
      event.preventDefault();
      items[nextIndex]?.focus({ preventScroll: true });
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={i18nService.t('scheduledTasksFormExecutionTarget')}
        onClick={() => setOpen(current => !current)}
        onKeyDown={handleTriggerKeyDown}
        className={`flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl py-1.5 text-left ${CONTROL_FOCUS_CLASS}`}
      >
        <span className="shrink-0 text-sm leading-5 text-foreground">
          {i18nService.t('scheduledTasksFormExecutionTarget')}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-sm text-foreground/85 transition-colors hover:bg-surface-raised">
          <span className="truncate">{selected.label}</span>
          <ChevronDownIcon
            className={`h-3.5 w-3.5 shrink-0 text-secondary transition-transform ${
              open ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </span>
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          onKeyDown={handleMenuKeyDown}
          className={`popover-enter absolute right-0 top-full z-50 mt-1.5 w-[270px] max-w-[calc(100vw-48px)] p-1.5 ${POPOVER_SURFACE_CLASS}`}
        >
          {options.map((option) => {
            const active = option.value === value;
            return (
              <button
                key={option.value}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
                className={`flex w-full items-start justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-foreground transition-colors hover:bg-surface-raised focus-visible:bg-surface-raised ${CONTROL_FOCUS_CLASS}`}
              >
                <span className="min-w-0">
                  <span className="block text-[13px] leading-5">{option.label}</span>
                  {option.description && (
                    <span className="mt-0.5 block text-xs leading-5 text-secondary">
                      {option.description}
                    </span>
                  )}
                </span>
                {active && (
                  <CheckIcon
                    className="mt-0.5 h-4 w-4 shrink-0 text-foreground"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default TaskExecutionTargetMenu;

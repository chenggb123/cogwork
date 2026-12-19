import {
  CheckIcon,
  ChevronDownIcon,
  MagnifyingGlassIcon,
} from '@heroicons/react/24/outline';
import React, { useEffect, useMemo, useRef, useState } from 'react';

import { i18nService } from '../../services/i18n';
import type { CoworkSessionSummary } from '../../types/cowork';
import { CONTROL_FOCUS_CLASS, POPOVER_SURFACE_CLASS } from '../ui/overlayStyles';

interface TaskLinkedSessionRowProps {
  value: string;
  sessions: readonly CoworkSessionSummary[];
  loading: boolean;
  onChange: (sessionId: string) => void;
}

const TaskLinkedSessionRow: React.FC<TaskLinkedSessionRowProps> = ({
  value,
  sessions,
  loading,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);
  const selectedSession = sessions.find(session => session.id === value);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filteredSessions = useMemo(() => {
    if (!normalizedQuery) return sessions;
    return sessions.filter(session => (
      session.title.toLocaleLowerCase().includes(normalizedQuery)
      || session.id.toLocaleLowerCase().includes(normalizedQuery)
    ));
  }, [normalizedQuery, sessions]);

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
    window.requestAnimationFrame(() => searchInputRef.current?.focus());
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const focusSessionOption = (index: number) => {
    const options = Array.from(
      listboxRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [],
    );
    options[index]?.focus({ preventScroll: true });
  };

  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    const options = Array.from(
      listboxRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [],
    );
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const selectedIndex = options.findIndex(
        option => option.getAttribute('aria-selected') === 'true',
      );
      focusSessionOption(selectedIndex >= 0 ? selectedIndex : 0);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusSessionOption(Math.max(options.length - 1, 0));
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    }
  };

  const handleOptionKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    const options = Array.from(
      listboxRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [],
    );
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusSessionOption((index + 1) % Math.max(options.length, 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (index === 0) {
        searchInputRef.current?.focus();
      } else {
        focusSessionOption(index - 1);
      }
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusSessionOption(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusSessionOption(Math.max(options.length - 1, 0));
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  const displayLabel = selectedSession?.title
    ?? (value
      ? i18nService.t('scheduledTasksFormLinkedSessionMissing')
      : i18nService.t('scheduledTasksFormLinkedSessionSelect'));

  return (
    <div className="relative" ref={containerRef}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={i18nService.t('scheduledTasksFormLinkedSession')}
        onClick={() => {
          setOpen(current => !current);
          setQuery('');
        }}
        className={`flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl py-1.5 text-left ${CONTROL_FOCUS_CLASS}`}
      >
        <span className="shrink-0 text-sm leading-5 text-foreground">
          {i18nService.t('scheduledTasksFormLinkedSession')}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-sm text-foreground/85 transition-colors hover:bg-surface-raised">
          <span className={`truncate ${selectedSession ? '' : 'text-secondary'}`}>
            {displayLabel}
          </span>
          <ChevronDownIcon
            className={`h-3.5 w-3.5 shrink-0 text-secondary transition-transform ${
              open ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </span>
      </button>

      {open && (
        <div className={`popover-enter absolute right-0 top-full z-50 mt-1.5 w-[320px] max-w-[calc(100vw-48px)] overflow-hidden p-1 ${POPOVER_SURFACE_CLASS}`}>
          <div className="relative p-1">
            <MagnifyingGlassIcon
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-secondary"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={event => setQuery(event.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder={i18nService.t('scheduledTasksFormLinkedSessionSearch')}
              aria-label={i18nService.t('scheduledTasksFormLinkedSessionSearch')}
              className="h-8 w-full rounded-lg border border-border bg-surface pl-8 pr-2 text-[13px] text-foreground outline-none transition-colors placeholder:text-secondary/60 focus:border-foreground/30 focus-visible:ring-2 focus-visible:ring-foreground/[0.06]"
            />
          </div>
          <div ref={listboxRef} role="listbox" className="max-h-64 overflow-y-auto">
            {loading ? (
              <p className="m-0 px-2.5 py-3 text-xs text-secondary">
                {i18nService.t('scheduledTasksFormNotifyConversationLoading')}
              </p>
            ) : filteredSessions.length === 0 ? (
              <p className="m-0 px-2.5 py-3 text-xs text-secondary">
                {i18nService.t('scheduledTasksFormLinkedSessionEmpty')}
              </p>
            ) : (
              filteredSessions.map((session, index) => {
                const selected = session.id === value;
                return (
                  <button
                    key={session.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      onChange(session.id);
                      setOpen(false);
                      setQuery('');
                      triggerRef.current?.focus();
                    }}
                    onKeyDown={event => handleOptionKeyDown(event, index)}
                    className={`flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-foreground transition-colors hover:bg-surface-raised ${CONTROL_FOCUS_CLASS} ${
                      selected ? 'bg-surface-raised' : ''
                    }`}
                  >
                    <span className="min-w-0 flex-1 truncate">{session.title}</span>
                    {selected && (
                      <CheckIcon className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default TaskLinkedSessionRow;

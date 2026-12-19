import {
  BoltIcon,
  ChatBubbleLeftRightIcon,
  CheckIcon,
  ChevronDownIcon,
} from '@heroicons/react/24/outline';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { CoworkCollaborationMode } from '../../../shared/cowork/collaborationMode';
import { i18nService } from '../../services/i18n';
import PlanModeIcon from '../icons/PlanModeIcon';
import {
  COLLABORATION_MODE_OPTIONS,
  getCollaborationModeOption,
} from './collaborationModeOptions';

interface CollaborationModeSelectorProps {
  value: CoworkCollaborationMode;
  onChange: (mode: CoworkCollaborationMode) => void;
  compact?: boolean;
  disabled?: boolean;
}

const MODE_ICONS: Record<
  CoworkCollaborationMode,
  React.ComponentType<{ className?: string }>
> = {
  [CoworkCollaborationMode.Default]: BoltIcon,
  [CoworkCollaborationMode.Ask]: ChatBubbleLeftRightIcon,
  [CoworkCollaborationMode.Plan]: PlanModeIcon,
};

const CollaborationModeSelector: React.FC<CollaborationModeSelectorProps> = ({
  value,
  onChange,
  compact = false,
  disabled = false,
}) => {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ left: number; bottom: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const currentOption = getCollaborationModeOption(value);
  const CurrentIcon = MODE_ICONS[currentOption.value];

  useEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const menuWidth = 320;
      setMenuPos({
        left: Math.max(12, Math.min(rect.left, window.innerWidth - menuWidth - 12)),
        bottom: window.innerHeight - rect.top + 8,
      });
    };
    updatePosition();

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        triggerRef.current?.contains(target)
        || menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    requestAnimationFrame(() => {
      menuRef.current
        ?.querySelector<HTMLButtonElement>('[aria-checked="true"]')
        ?.focus();
    });
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const selectMode = (mode: CoworkCollaborationMode) => {
    setOpen(false);
    if (mode !== value) onChange(mode);
    triggerRef.current?.focus();
  };

  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [],
    );
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    if (currentIndex < 0) return;
    let nextIndex: number | null = null;
    if (event.key === 'ArrowDown') nextIndex = (currentIndex + 1) % items.length;
    else if (event.key === 'ArrowUp') nextIndex = (currentIndex - 1 + items.length) % items.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = items.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    items[nextIndex]?.focus();
  };

  return (
    <div className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => setOpen(current => !current)}
        className={`flex items-center gap-1 rounded-lg transition-colors ${
          compact
            ? 'h-8 w-8 justify-center hover:bg-surface-raised'
            : 'h-8 px-2 hover:bg-surface-raised'
        } text-[13px] ${currentOption.accentClass} hover:text-foreground disabled:opacity-50 ${
          open ? 'bg-surface-raised text-foreground' : ''
        }`}
        aria-label={`${i18nService.t('coworkWorkModeLabel')}: ${i18nService.t(currentOption.labelKey)}`}
        aria-haspopup="menu"
        aria-expanded={open}
        title={`${i18nService.t('coworkWorkModeLabel')}: ${i18nService.t(currentOption.labelKey)} — ${i18nService.t(currentOption.descriptionKey)}`}
      >
        <CurrentIcon className="h-4 w-4 shrink-0" />
        {!compact && (
          <>
            <span className="max-w-[96px] truncate text-xs">
              {i18nService.t(currentOption.shortLabelKey)}
            </span>
            <ChevronDownIcon className="h-3.5 w-3.5 shrink-0" />
          </>
        )}
      </button>

      {open && menuPos && createPortal(
        <div
          ref={menuRef}
          style={{ left: menuPos.left, bottom: menuPos.bottom }}
          className="fixed z-[70] w-80 max-w-[calc(100vw-24px)] rounded-xl border border-border bg-surface p-1.5 shadow-lg"
          role="menu"
          aria-label={i18nService.t('coworkWorkModeLabel')}
          onKeyDown={handleMenuKeyDown}
        >
          <div className="px-2.5 py-1.5 text-[11px] font-medium uppercase tracking-wider text-secondary">
            {i18nService.t('coworkWorkModeLabel')}
          </div>
          {COLLABORATION_MODE_OPTIONS.map((option) => {
            const OptionIcon = MODE_ICONS[option.value];
            const selected = option.value === value;
            return (
              <button
                key={option.value}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => selectMode(option.value)}
                className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-foreground transition-colors ${
                  selected ? 'bg-surface-raised' : 'hover:bg-surface-raised'
                }`}
              >
                <OptionIcon className={`mt-0.5 h-4 w-4 shrink-0 ${option.accentClass}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-foreground">
                      {i18nService.t(option.labelKey)}
                    </span>
                    {selected && <CheckIcon className="h-3.5 w-3.5 shrink-0 text-primary" />}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-secondary">
                    {i18nService.t(option.descriptionKey)}
                  </p>
                </div>
              </button>
            );
          })}
          <p className="mx-1.5 mb-1 mt-1 rounded-lg bg-surface-raised px-2.5 py-2 text-[11px] leading-snug text-secondary">
            {i18nService.t('coworkWorkModePermissionHint')}
          </p>
        </div>,
        document.body,
      )}
    </div>
  );
};

export default CollaborationModeSelector;

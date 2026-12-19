import { PlusIcon } from '@heroicons/react/20/solid';
import React, { useEffect, useRef, useState } from 'react';

import { i18nService } from '../../services/i18n';

export interface CreationAction {
  id: string;
  label: string;
  description?: string;
  icon: React.ReactNode;
  disabled?: boolean;
  dividerBefore?: boolean;
  onSelect: () => void;
}

interface CreationActionMenuProps {
  actions: readonly CreationAction[];
}

const CreationActionMenu: React.FC<CreationActionMenuProps> = ({ actions }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        rootRef.current?.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')?.focus();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    const frame = window.requestAnimationFrame(() => {
      menuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(current => !current)}
        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] bg-primary px-3 text-[13px] font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
      >
        <PlusIcon className="h-4 w-4" />
        {i18nService.t('pluginAddAction')}
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={i18nService.t('creationMenuLabel')}
          className="absolute right-0 top-full z-50 mt-2 w-[248px] overflow-hidden rounded-[14px] border border-border bg-surface p-1.5 shadow-[0_16px_40px_rgba(15,23,42,0.16)] dark:shadow-[0_18px_46px_rgba(0,0,0,0.5)]"
        >
          {actions.map(action => (
            <React.Fragment key={action.id}>
              {action.dividerBefore && <div className="my-1 h-px bg-border" role="separator" />}
              <button
                type="button"
                role="menuitem"
                disabled={action.disabled}
                title={action.description}
                onClick={() => {
                  if (action.disabled) return;
                  setOpen(false);
                  action.onSelect();
                }}
                className="flex min-h-[42px] w-full items-center gap-3 rounded-[10px] px-3 py-2 text-left text-[14px] font-medium text-foreground transition-colors hover:bg-surface-raised focus-visible:bg-surface-raised focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center text-foreground [&>svg]:h-[19px] [&>svg]:w-[19px]">
                  {action.icon}
                </span>
                <span className="min-w-0 flex-1 truncate">{action.label}</span>
              </button>
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
};

export default CreationActionMenu;

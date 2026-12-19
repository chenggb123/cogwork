import React from 'react';

import type { LocalizedQuickAction } from '../../types/quickAction';
import AcademicCapIcon from '../icons/AcademicCapIcon';
import ChartBarIcon from '../icons/ChartBarIcon';
import DevicePhoneMobileIcon from '../icons/DevicePhoneMobileIcon';
import DocumentTextIcon from '../icons/DocumentTextIcon';
import GlobeAltIcon from '../icons/GlobeAltIcon';
import PresentationChartBarIcon from '../icons/PresentationChartBarIcon';
import SearchIcon from '../icons/SearchIcon';

interface QuickActionBarProps {
  actions: LocalizedQuickAction[];
  selectedActionId?: string | null;
  onActionSelect: (actionId: string) => void;
  children?: React.ReactNode;
}

const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  PresentationChartBarIcon,
  GlobeAltIcon,
  DevicePhoneMobileIcon,
  DocumentTextIcon,
  ChartBarIcon,
  AcademicCapIcon,
  MagnifyingGlassCircleIcon: SearchIcon,
};

interface QuickActionIconProps {
  icon: string;
  className?: string;
}

export const QuickActionIcon: React.FC<QuickActionIconProps> = ({ icon, className }) => {
  const IconComponent = iconMap[icon];
  return IconComponent ? <IconComponent className={className} /> : null;
};

const iconAccentMap: Record<string, string> = {
  PresentationChartBarIcon: 'text-secondary',
  ChartBarIcon: 'text-secondary',
  DocumentTextIcon: 'text-secondary',
  GlobeAltIcon: 'text-secondary',
  DevicePhoneMobileIcon: 'text-secondary',
  AcademicCapIcon: 'text-secondary',
};

export interface QuickActionChipProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  selected?: boolean;
  appearance?: 'compact' | 'prompt' | 'suggestion';
  icon?: React.ReactNode;
  iconAccentClassName?: string;
  label: React.ReactNode;
  description?: React.ReactNode;
  trailingIcon?: React.ReactNode;
  badge?: React.ReactNode;
}

export const QUICK_ACTION_RAIL_CLASS =
  'mx-auto grid w-full grid-cols-2 gap-1 rounded-[18px] border border-border bg-surface-raised/70 p-1.5 shadow-subtle sm:grid-cols-3 md:grid-cols-5 [@container_(max-width:559px)]:!grid-cols-3 [@container_(max-width:399px)]:!grid-cols-2';
export const QUICK_ACTION_PROMPT_GROUP_CLASS =
  'mx-auto grid w-full grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5 [@container_(max-width:559px)]:!grid-cols-3 [@container_(max-width:399px)]:!grid-cols-2';

export const QuickActionChip: React.FC<QuickActionChipProps> = ({
  selected = false,
  appearance = 'compact',
  icon,
  iconAccentClassName = 'text-secondary',
  label,
  description,
  trailingIcon,
  badge,
  className = '',
  ...buttonProps
}) => {
  if (appearance === 'prompt') {
    return (
      <button
        type="button"
        aria-pressed={selected}
        {...buttonProps}
        className={`group relative flex min-h-[96px] w-full min-w-0 flex-col rounded-[14px] border px-3 pb-[11px] pt-3 text-left transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 active:scale-[0.985] ${
          selected
            ? 'border-primary/30 bg-primary-muted text-foreground shadow-subtle ring-1 ring-primary/15'
            : 'border-border bg-surface text-foreground shadow-subtle hover:-translate-y-px hover:border-primary/25 hover:shadow-card'
        }${className ? ` ${className}` : ''}`}
      >
        <span className="flex items-center justify-between gap-2">
          {icon && (
            <span
              aria-hidden="true"
              className={`inline-flex h-[29px] w-[29px] shrink-0 items-center justify-center rounded-[9px] ${iconAccentClassName}`}
            >
              {icon}
            </span>
          )}
          {trailingIcon && (
            <span
              aria-hidden="true"
              className="inline-flex shrink-0 text-muted transition-colors group-hover:text-secondary"
            >
              {trailingIcon}
            </span>
          )}
        </span>
        <span className="mt-2 min-w-0 truncate text-sm font-semibold leading-[18px] text-foreground">
          {label}
        </span>
        {description && (
          <span className="mt-0.5 min-w-0 truncate text-[11px] font-medium leading-[15px] text-muted">
            {description}
          </span>
        )}
        {badge && <span className="absolute right-3 top-3 shrink-0">{badge}</span>}
      </button>
    );
  }

  if (appearance === 'suggestion') {
    return (
      <button
        type="button"
        aria-pressed={selected}
        {...buttonProps}
        className={`group inline-flex h-[34px] min-w-0 shrink-0 items-center justify-center gap-[7px] rounded-full border border-border bg-surface px-3 text-[12px] font-medium text-secondary shadow-[0_1px_2px_rgba(24,48,64,0.02)] transition-colors hover:border-primary/25 hover:bg-surface-raised/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 active:scale-[0.985] ${
          selected ? 'border-primary/30 bg-primary-muted text-foreground' : ''
        }${className ? ` ${className}` : ''}`}
      >
        {icon && (
          <span aria-hidden="true" className={`inline-flex shrink-0 items-center ${iconAccentClassName}`}>
            {icon}
          </span>
        )}
        <span className="max-w-[260px] truncate">{label}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      aria-pressed={selected}
      {...buttonProps}
      className={`group relative flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] px-3 py-2 text-center transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 active:scale-[0.985] ${
        selected
          ? 'bg-surface text-foreground shadow-subtle ring-1 ring-border'
          : 'text-secondary hover:bg-surface/80 hover:text-foreground'
      }${className ? ` ${className}` : ''}`}
    >
      {icon && (
        <span
          aria-hidden="true"
          className={`inline-flex shrink-0 transition-transform duration-200 group-hover:scale-[1.04] ${iconAccentClassName}`}
        >
          {icon}
        </span>
      )}
      <span className="min-w-0 truncate text-[13px] font-medium leading-5">
        {label}
      </span>
      {badge && <span className="shrink-0">{badge}</span>}
    </button>
  );
};

const QuickActionBar: React.FC<QuickActionBarProps> = ({ actions, selectedActionId, onActionSelect, children }) => {
  if (actions.length === 0 && !children) {
    return null;
  }

  return (
    <div data-skin-quick-actions="true" className={QUICK_ACTION_RAIL_CLASS}>
      {actions.map((action) => {
        const IconComponent = iconMap[action.icon];
        const isSelected = action.id === selectedActionId;

        return (
          <QuickActionChip
            key={action.id}
            selected={isSelected}
            onClick={() => onActionSelect(action.id)}
            icon={IconComponent && <IconComponent className="h-[18px] w-[18px]" />}
            iconAccentClassName={iconAccentMap[action.icon] ?? 'text-secondary'}
            label={action.label}
          />
        );
      })}
      {children}
    </div>
  );
};

export default QuickActionBar;

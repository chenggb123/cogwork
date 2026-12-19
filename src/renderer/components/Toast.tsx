import {
  CheckCircleIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
} from '@heroicons/react/20/solid';
import { XMarkIcon } from '@heroicons/react/24/outline';
import React from 'react';

export const APP_SHOW_TOAST_EVENT = 'app:showToast';

export const DEFAULT_TOAST_DURATION_MS = 2200;
export const DEFAULT_ACTION_TOAST_DURATION_MS = 6000;
export const DEFAULT_WARNING_TOAST_DURATION_MS = 4500;
export const DEFAULT_ERROR_TOAST_DURATION_MS = 6000;

export const ToastTone = {
  Info: 'info',
  Success: 'success',
  Warning: 'warning',
  Error: 'error',
} as const;
export type ToastTone = typeof ToastTone[keyof typeof ToastTone];

export const ToastPlacement = {
  Center: 'center',
  Top: 'top',
} as const;
export type ToastPlacement = typeof ToastPlacement[keyof typeof ToastPlacement];

/**
 * Payload accepted by the global `app:showToast` event. Plain strings remain
 * supported; pass an object to attach an action button (e.g. "Show in Folder"
 * after an export completes) or customize placement and auto-dismiss duration.
 */
export interface ToastEventDetail {
  message: string;
  tone?: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
  placement?: ToastPlacement;
  durationMs?: number;
}

export const resolveToastDurationMs = (detail: ToastEventDetail): number => {
  if (typeof detail.durationMs === 'number' && Number.isFinite(detail.durationMs) && detail.durationMs > 0) {
    return detail.durationMs;
  }
  if (detail.tone === ToastTone.Error && !(detail.actionLabel && detail.onAction)) {
    return DEFAULT_ERROR_TOAST_DURATION_MS;
  }
  if (detail.tone === ToastTone.Warning && !(detail.actionLabel && detail.onAction)) {
    return DEFAULT_WARNING_TOAST_DURATION_MS;
  }
  return detail.actionLabel && detail.onAction
    ? DEFAULT_ACTION_TOAST_DURATION_MS
    : DEFAULT_TOAST_DURATION_MS;
};

interface ToastProps {
  placement?: ToastPlacement;
  tone?: ToastTone;
  icon?: React.ReactNode;
  message: string;
  closeLabel: string;
  actionLabel?: string;
  onAction?: () => void;
  onClose?: () => void;
  /** Centers the toast on its nearest positioned ancestor instead of the window. */
  contained?: boolean;
}

const Toast: React.FC<ToastProps> = ({
  message,
  closeLabel,
  actionLabel,
  onAction,
  onClose,
  placement = ToastPlacement.Center,
  tone = ToastTone.Info,
  contained = false,
  icon,
}) => {
  const isError = tone === ToastTone.Error;
  const defaultIcon = tone === ToastTone.Error
    ? <ExclamationTriangleIcon className="h-4 w-4 text-red-600 dark:text-red-400" />
    : tone === ToastTone.Warning
      ? <ExclamationTriangleIcon className="h-4 w-4 text-amber-600 dark:text-amber-400" />
      : tone === ToastTone.Success
        ? <CheckCircleIcon className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
        : <InformationCircleIcon className="h-4 w-4 text-primary" />;
  const iconWrapClassName = tone === ToastTone.Error
    ? 'bg-red-500/10'
    : tone === ToastTone.Warning
      ? 'bg-amber-500/10'
      : tone === ToastTone.Success
        ? 'bg-emerald-500/10'
        : 'bg-primary-muted';
  return (
    <div className={`pointer-events-none ${contained ? 'absolute' : 'fixed'} left-1/2 z-[10000] w-max max-w-full -translate-x-1/2 px-4 ${
      placement === ToastPlacement.Top ? 'top-12' : 'top-1/2 -translate-y-1/2'
    }`}>
      <div
        className={`non-draggable pointer-events-auto w-fit rounded-xl border bg-surface px-3.5 py-2.5 text-foreground shadow-elevated animate-scale-in ${
          isError ? 'border-red-500/30' : 'border-border-subtle'
        } ${
          placement === ToastPlacement.Top ? 'max-w-[min(42rem,calc(100vw-2rem))]' : 'max-w-[min(28rem,calc(100vw-2rem))]'
        }`}
        role={isError ? 'alert' : 'status'}
        aria-live={isError ? 'assertive' : 'polite'}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {icon ?? <div className={`shrink-0 rounded-full p-1.5 ${iconWrapClassName}`}>
            {defaultIcon}
          </div>}
          <div className="min-w-0 flex-1 text-sm font-medium leading-snug [overflow-wrap:anywhere]">
            {message}
          </div>
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={() => {
                onClose?.();
                onAction();
              }}
              className="shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-sm font-medium text-primary transition-colors hover:bg-primary-muted"
            >
              {actionLabel}
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 text-secondary hover:text-foreground rounded-full p-1 hover:bg-surface-raised transition-colors"
              aria-label={closeLabel}
              title={closeLabel}
            >
              <XMarkIcon className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default Toast;

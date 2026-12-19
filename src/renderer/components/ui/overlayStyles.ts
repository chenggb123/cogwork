const MODAL_OVERLAY_BASE_CLASS =
  'modal-backdrop fixed inset-0 flex items-center justify-center px-4';

export const MODAL_OVERLAY_CLASS = `${MODAL_OVERLAY_BASE_CLASS} z-50`;

export const MODAL_OVERLAY_NESTED_CLASS = `${MODAL_OVERLAY_BASE_CLASS} z-[70]`;

export const MODAL_OVERLAY_BLOCKING_CLASS = `${MODAL_OVERLAY_BASE_CLASS} z-[90]`;

export const MODAL_OVERLAY_CONFIRM_CLASS = `${MODAL_OVERLAY_BASE_CLASS} z-[9999]`;

export const MODAL_OVERLAY_CRITICAL_CLASS = `${MODAL_OVERLAY_BASE_CLASS} z-[10050]`;

export const SEARCH_OVERLAY_CLASS =
  'fixed inset-0 z-50 flex items-start justify-center bg-black/10 px-6 pt-[14vh] backdrop-blur-[1px] dark:bg-black/30';

export const FULLSCREEN_PREVIEW_OVERLAY_CLASS =
  'fixed inset-0 z-40 flex h-[100dvh] items-center justify-center bg-black/45 px-4 py-12 backdrop-blur-[2px] lg:px-8';

export const MODAL_SURFACE_CLASS =
  'rounded-2xl border border-border bg-surface shadow-modal';

export const POPOVER_SURFACE_CLASS =
  'rounded-xl border border-border bg-surface shadow-popover';

export const CONTROL_FOCUS_CLASS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35';

export const INLINE_ERROR_CLASS =
  'rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs leading-5 text-red-700 dark:text-red-300';

export const FIELD_ERROR_CLASS = 'text-xs text-red-600 dark:text-red-400';

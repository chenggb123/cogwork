export const COMPOSER_WIDTH_STORAGE_KEY = 'lobster-composer-width';
export const DEFAULT_COMPOSER_WIDTH = 840;
export const MIN_COMPOSER_WIDTH = 640;
export const MAX_COMPOSER_WIDTH = 1120;
export const COMPOSER_WIDTH_KEYBOARD_STEP = 20;

export interface ComposerWidthRange {
  min: number;
  max: number;
}

export const getComposerWidthRange = (
  availableWidth?: number,
): ComposerWidthRange => {
  const available = typeof availableWidth === 'number'
    && Number.isFinite(availableWidth)
    && availableWidth > 0
    ? Math.floor(availableWidth)
    : MAX_COMPOSER_WIDTH;
  const max = Math.max(1, Math.min(MAX_COMPOSER_WIDTH, available));
  return {
    min: Math.min(MIN_COMPOSER_WIDTH, max),
    max,
  };
};

export const clampComposerWidth = (
  width: number,
  availableWidth?: number,
): number => {
  const range = getComposerWidthRange(availableWidth);
  const normalized = Number.isFinite(width) ? Math.round(width) : DEFAULT_COMPOSER_WIDTH;
  return Math.max(range.min, Math.min(range.max, normalized));
};

export const parseStoredComposerWidth = (raw: string | null): number => {
  if (!raw) return DEFAULT_COMPOSER_WIDTH;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed)
    ? clampComposerWidth(parsed)
    : DEFAULT_COMPOSER_WIDTH;
};

export const readStoredComposerWidth = (): number => {
  if (typeof window === 'undefined') return DEFAULT_COMPOSER_WIDTH;
  try {
    return parseStoredComposerWidth(window.localStorage.getItem(COMPOSER_WIDTH_STORAGE_KEY));
  } catch {
    return DEFAULT_COMPOSER_WIDTH;
  }
};

export const writeStoredComposerWidth = (width: number): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(COMPOSER_WIDTH_STORAGE_KEY, String(width));
  } catch {
    // Storage can be unavailable in privacy-restricted renderer contexts.
  }
};

export const clearStoredComposerWidth = (): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(COMPOSER_WIDTH_STORAGE_KEY);
  } catch {
    // Best-effort preference reset.
  }
};

import { describe, expect, test } from 'vitest';

import {
  clampComposerWidth,
  DEFAULT_COMPOSER_WIDTH,
  MAX_COMPOSER_WIDTH,
  MIN_COMPOSER_WIDTH,
  parseStoredComposerWidth,
} from './composerWidth';

describe('composer width persistence bounds', () => {
  test('uses a wider default and accepts a valid stored width', () => {
    expect(DEFAULT_COMPOSER_WIDTH).toBeGreaterThan(760);
    expect(parseStoredComposerWidth(null)).toBe(DEFAULT_COMPOSER_WIDTH);
    expect(parseStoredComposerWidth('840')).toBe(840);
    expect(parseStoredComposerWidth('not-a-number')).toBe(DEFAULT_COMPOSER_WIDTH);
  });

  test('clamps stored widths to the desktop range', () => {
    expect(parseStoredComposerWidth('100')).toBe(MIN_COMPOSER_WIDTH);
    expect(parseStoredComposerWidth('9999')).toBe(MAX_COMPOSER_WIDTH);
  });

  test('shrinks the minimum and maximum together when the available area is narrower', () => {
    expect(clampComposerWidth(920, 500)).toBe(500);
    expect(clampComposerWidth(920, 820)).toBe(820);
    expect(clampComposerWidth(600, 820)).toBe(MIN_COMPOSER_WIDTH);
  });
});

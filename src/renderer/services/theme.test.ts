import { afterEach, describe, expect, test } from 'vitest';

import { SkinPreferredAppearance } from '../../shared/skin/constants';
import { themeService } from './theme';

afterEach(() => {
  themeService.setTheme('still-light');
});

describe('AI skin theme binding resolution', () => {
  test('startup repair refreshes the default without replacing an active skin', async () => {
    await themeService.applySkinTheme('forestline-dark');

    themeService.applyPersistedSelection({ mode: 'light', themeId: 'forestline-light' });

    expect(themeService.getEffectiveTheme()).toBe('dark');
    expect(themeService.getDefaultSelection()).toEqual({
      mode: 'light',
      themeId: 'forestline-light',
    });
  });

  test('keeps a valid exact binding instead of following later default changes', () => {
    themeService.setTheme('forestline-light');

    expect(themeService.resolveSkinThemeId(
      'still-dark',
      SkinPreferredAppearance.Dark,
    )).toBe('still-dark');
  });

  test('uses the current default theme when it matches an upgraded skin', () => {
    themeService.setTheme('forestline-light');

    expect(themeService.resolveSkinThemeId(
      undefined,
      SkinPreferredAppearance.Light,
    )).toBe('forestline-light');
  });

  test('keeps the same theme family when the preferred appearance differs', () => {
    themeService.setTheme('forestline-light');

    expect(themeService.resolveSkinThemeId(
      undefined,
      SkinPreferredAppearance.Dark,
    )).toBe('forestline-dark');
  });

  test('falls back safely when a previously bound theme no longer exists', () => {
    themeService.setTheme('still-dark');

    expect(themeService.resolveSkinThemeId(
      'removed-theme',
      SkinPreferredAppearance.Dark,
    )).toBe('still-dark');
  });
});

import { readFileSync } from 'fs';
import { createRequire } from 'module';
import { resolve } from 'path';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import { describe, expect, test } from 'vitest';

import { generateAllThemesCSS } from './engine/css-generator';
import { allThemes, themeMap } from './themes';
import { TOKEN_NAMES } from './tokens/contract';

const require = createRequire(import.meta.url);
const themeTailwindPlugin = require('./tailwind/plugin.cjs');

describe('theme tokens and generated CSS', () => {
  test('every built-in theme defines every contract token', () => {
    for (const theme of allThemes) {
      for (const tokenName of TOKEN_NAMES) {
        expect(theme.tokens[tokenName], `${theme.meta.id}.${tokenName}`).toBeTruthy();
      }
    }
  });

  test('registers Classic, Still, and Forestline with matching light and dark variants', () => {
    expect(allThemes.map(theme => theme.meta.id)).toEqual([
      'classic-light',
      'classic-dark',
      'still-light',
      'still-dark',
      'forestline-light',
      'forestline-dark',
    ]);
    expect(allThemes.map(theme => theme.meta.family)).toEqual([
      'classic',
      'classic',
      'still',
      'still',
      'forestline',
      'forestline',
    ]);
    expect(themeMap.get('classic-light')?.meta.appearance).toBe('light');
    expect(themeMap.get('classic-dark')?.meta.appearance).toBe('dark');
    expect(themeMap.get('still-light')?.meta.appearance).toBe('light');
    expect(themeMap.get('still-dark')?.meta.appearance).toBe('dark');
    expect(themeMap.get('forestline-light')?.meta.appearance).toBe('light');
    expect(themeMap.get('forestline-dark')?.meta.appearance).toBe('dark');
  });

  test('Classic uses the logo deep-blue palette with a dark-mode tint', () => {
    const light = themeMap.get('classic-light');
    const dark = themeMap.get('classic-dark');

    expect(light?.tokens['background']).toBe('#FFFFFF');
    expect(light?.tokens['primary']).toBe('#005484');
    expect(light?.tokens['primary-hover']).toBe('#003E63');
    expect(light?.tokens['action']).toBe('#1A1A1A');

    expect(dark?.tokens['background']).toBe('#0F1117');
    expect(dark?.tokens['surface']).toBe('#1A1D27');
    expect(dark?.tokens['primary']).toBe('#62B5DD');
    expect(dark?.tokens['primary-foreground']).toBe('#071F2C');
    expect(dark?.tokens['primary-hover']).toBe('#8CCDEB');
  });

  test('Still uses cool neutrals and soft radii', () => {
    const light = themeMap.get('still-light');
    const dark = themeMap.get('still-dark');

    expect(light?.tokens['background']).toBe('#F8F8F9');
    expect(light?.tokens['surface']).toBe('#FFFFFF');
    expect(light?.tokens['action']).toBe('#303034');
    expect(light?.tokens['accent']).toBe('#059CB0');
    expect(light?.tokens['radius']).toBe('0.625rem');

    expect(dark?.tokens['background']).toBe('#0E0E10');
    expect(dark?.tokens['surface']).toBe('#1C1C1F');
    expect(dark?.tokens['primary']).toBe('#60A5FA');
    expect(dark?.tokens['action']).toBe('#E8E8E8');
    expect(dark?.tokens['action-foreground']).toBe('#1C1C1F');
  });

  test('Forestline uses hairlines, square corners, and the forest-green signal', () => {
    const light = themeMap.get('forestline-light');
    const dark = themeMap.get('forestline-dark');

    expect(light?.tokens['background']).toBe('#FFFFFF');
    expect(light?.tokens['surface-raised']).toBe('#F5F6F5');
    expect(light?.tokens['border']).toBe('#E0E3E1');
    expect(light?.tokens['primary']).toBe('#285F47');
    expect(light?.tokens['action']).toBe('#171918');
    expect(light?.tokens['radius']).toBe('0px');

    expect(dark?.tokens['background']).toBe('#101310');
    expect(dark?.tokens['surface']).toBe('#151916');
    expect(dark?.tokens['primary']).toBe('#67CB91');
    expect(dark?.tokens['text-primary']).toBe('#EDF1EE');
    expect(dark?.tokens['radius']).toBe('0px');
  });

  test('generated themes.css matches generateAllThemesCSS(allThemes)', () => {
    const cssPath = resolve(__dirname, 'css', 'themes.css');
    const diskCSS = readFileSync(cssPath, 'utf-8');
    expect(diskCSS).toBe(generateAllThemesCSS(allThemes));
  });

  test('tailwind plugin emits bare var() for opaque theme colors and color-mix() only for fractional opacity modifiers', async () => {
    const rawClasses = [
      'bg-background',
      'bg-background/100',
      'text-foreground',
      'bg-surface-raised',
      'border-border',
      'bg-surface-raised/30',
      'text-foreground/90',
      'bg-foreground/[0.05]',
    ].join(' ');

    const { css } = await postcss([
      tailwindcss({
        content: [{ raw: rawClasses, extension: 'html' }],
        plugins: [themeTailwindPlugin],
      }),
    ]).process('@tailwind utilities;', { from: undefined });

    expect(css).toMatch(/\.bg-background\s*\{[^}]*background-color:\s*var\(--lobster-background\)/);
    expect(css).toMatch(/\.bg-background\\\/100\s*\{[^}]*background-color:\s*var\(--lobster-background\)/);
    expect(css).toMatch(/\.text-foreground\s*\{[^}]*color:\s*var\(--lobster-foreground\)/);
    expect(css).toMatch(/\.bg-surface-raised\s*\{[^}]*background-color:\s*var\(--lobster-surface-raised\)/);
    expect(css).toMatch(/\.border-border\s*\{[^}]*border-color:\s*var\(--lobster-border\)/);

    expect(css).toMatch(/\.bg-surface-raised\\\/30\s*\{[^}]*color-mix\(in srgb, var\(--lobster-surface-raised\) calc\(0\.3 \* 100%\), transparent\)/);
    expect(css).toMatch(/\.text-foreground\\\/90\s*\{[^}]*color-mix\(in srgb, var\(--lobster-foreground\) calc\(0\.9 \* 100%\), transparent\)/);
    expect(css).toMatch(/\.bg-foreground\\\/\\\[0\\\.05\\\]\s*\{[^}]*color-mix\(in srgb, var\(--lobster-foreground\) calc\(0\.05 \* 100%\), transparent\)/);
  });
});

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, test } from 'vitest';

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const FONTS_DIR = path.join(REPO_ROOT, 'src/renderer/assets/fonts');
const INDEX_CSS_PATH = path.join(REPO_ROOT, 'src/renderer/index.css');
const DESKTOP_HOME_STARTER_PATH = path.join(REPO_ROOT, 'src/renderer/components/cowork/DesktopHomeStarter.tsx');

interface FontSourceEntry {
  file: string;
  sha256: string;
  bytes: number;
  license: string;
  codepointCount?: number;
}

const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

describe('home headline serif font bundle', () => {
  test('ships the verified OFL-1.1 WOFF2 common-CJK subset and license', () => {
    const sourcesPath = path.join(FONTS_DIR, 'sources.json');
    const sources = JSON.parse(fs.readFileSync(sourcesPath, 'utf8')) as FontSourceEntry[];

    expect(sources.length).toBeGreaterThanOrEqual(2);
    for (const entry of sources) {
      expect(entry.license).toBe('OFL-1.1');
      const fileBytes = fs.readFileSync(path.join(FONTS_DIR, entry.file));
      expect(fileBytes.length).toBe(entry.bytes);
      expect(sha256(fileBytes)).toBe(entry.sha256);
    }

    const fontEntry = sources.find(entry => entry.file === 'LobsterHomeSerif-Medium.woff2');
    expect(fontEntry).toBeDefined();
    expect(fontEntry?.codepointCount).toBeGreaterThanOrEqual(3500);

    const woff2Bytes = fs.readFileSync(path.join(FONTS_DIR, 'LobsterHomeSerif-Medium.woff2'));
    expect(woff2Bytes.subarray(0, 4).toString('ascii')).toBe('wOF2');

    const licenseText = fs.readFileSync(path.join(FONTS_DIR, 'OFL-NotoSerifSC.txt'), 'utf8');
    expect(licenseText).toContain('SIL OPEN FONT LICENSE Version 1.1');
  });

  test('uses the Quiet Interface sans stack for the workspace headline', () => {
    const css = fs.readFileSync(INDEX_CSS_PATH, 'utf8');
    expect(css).toContain("font-family: 'Lobster Home Serif';");
    expect(css).toContain("url('./assets/fonts/LobsterHomeSerif-Medium.woff2') format('woff2')");

    const homeStarterSource = fs.readFileSync(DESKTOP_HOME_STARTER_PATH, 'utf8');
    const match = homeStarterSource.match(/HOME_HEADLINE_FONT_FAMILY\s*=\s*'([^']+)'/);
    expect(match).not.toBeNull();
    const stack = match![1];

    expect(stack.indexOf('"Manrope"')).toBe(0);
    expect(stack.indexOf('"Noto Sans SC"')).toBeGreaterThan(0);
    expect(homeStarterSource).toContain('fontFeatureSettings: \'"palt" 1\'');
  });
});

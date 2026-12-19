import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, test } from 'vitest';

import { UninstallAnalytics } from '../src/shared/analytics/uninstall';

const read = (file: string) => readFileSync(resolve(process.cwd(), file), 'utf8').replace(/\r\n/g, '\n');
const analytics = read('scripts/nsis-uninstall-analytics.nsh');
const installer = read('scripts/nsis-installer.nsh');
const macro = (source: string, name: string) => {
  const start = source.indexOf(`!macro ${name}\n`);
  expect(start).toBeGreaterThanOrEqual(0);
  return source.slice(start, source.indexOf('!macroend', start));
};

describe('Windows uninstall analytics retirement', () => {
  test('keeps macro entry points but removes the public analytics destination', () => {
    expect(analytics).toContain(`!define LOBSTER_UNINSTALL_ANALYTICS_FILE "${UninstallAnalytics.Filename}"`);
    expect(analytics).not.toMatch(/https?:\/\//);
    expect(analytics).not.toContain('rlogs.youdao.com');
    expect(analytics).not.toContain('inetc::');
    expect(installer).toContain('!include "${__FILEDIR__}\\nsis-uninstall-analytics.nsh"');
  });

  test('uses Windows path separators in custom NSIS includes', () => {
    for (const [file, source] of [
      ['scripts/nsis-installer.nsh', installer],
      ['scripts/nsis-uninstall-analytics.nsh', analytics],
    ]) {
      const forwardSlashIncludes = source
        .split('\n')
        .filter(line => /^\s*!include\s/i.test(line) && line.includes('/'));
      expect(forwardSlashIncludes, file).toEqual([]);
    }
  });

  test('deletes legacy metadata without sending an uninstall event', () => {
    const prepare = macro(analytics, 'LobsterPrepareUninstallAnalytics');
    expect(prepare).toContain('${IfNot} ${isUpdated}');
    expect(prepare).toContain('Delete "$APPDATA\\LobsterAI\\${LOBSTER_UNINSTALL_ANALYTICS_FILE}"');
    expect(prepare).not.toContain('GetSystemTimeAsFileTime');
    expect(prepare).not.toContain('CoCreateGuid');
    expect(macro(analytics, 'LobsterReportUninstallAnalytics')).not.toContain('inetc::');
  });

  test('includes uninstall contracts in the Windows packaging gate', () => {
    expect(read('scripts/verify-installer-patches.cjs')).toContain('windowsUninstallAnalytics.test.ts');
  });
});

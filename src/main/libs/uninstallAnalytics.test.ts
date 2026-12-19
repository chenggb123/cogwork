import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, expect, test } from 'vitest';

import { UninstallAnalytics } from '../../shared/analytics/uninstall';
import { buildUninstallAnalyticsMetadata, startUninstallAnalytics } from './uninstallAnalytics';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

test('uninstall analytics creates no snapshot and removes legacy metadata', () => {
  const userDataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'cogwork-uninstall-'));
  tempDirs.push(userDataPath);
  const metadataPath = path.join(userDataPath, UninstallAnalytics.Filename);
  fs.writeFileSync(metadataPath, 'legacy Youdao snapshot');

  expect(buildUninstallAnalyticsMetadata(null, 'C:\\Cogwork\\Cogwork.exe')).toBeNull();
  const stop = startUninstallAnalytics({
    isPackaged: true,
    platform: 'win32',
    executablePath: 'C:\\Cogwork\\Cogwork.exe',
    userDataPath,
    store: { onDidChange: () => () => undefined },
    captureContext: () => null,
  });

  expect(fs.existsSync(metadataPath)).toBe(false);
  stop();
});

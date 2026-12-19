import fs from 'node:fs';
import path from 'node:path';

import { UninstallAnalytics } from '../../shared/analytics/uninstall';
import type { SqliteStore } from '../sqliteStore';
import type { MainLogUrlContext } from './mainLogReporter';

interface UninstallAnalyticsOptions {
  isPackaged: boolean;
  platform: NodeJS.Platform;
  executablePath: string;
  userDataPath: string;
  store: Pick<SqliteStore, 'onDidChange'>;
  captureContext: () => MainLogUrlContext | null;
}

/**
 * Public uninstall analytics were removed. The installer still calls this
 * module so packaged builds can delete any legacy snapshot created by older
 * versions without creating a replacement.
 */
export function buildUninstallAnalyticsMetadata(
  _context: MainLogUrlContext | null,
  _executablePath: string,
): null {
  return null;
}

export function startUninstallAnalytics(options: UninstallAnalyticsOptions): () => void {
  if (!options.isPackaged || options.platform !== 'win32') return () => {};
  const metadataPath = path.join(options.userDataPath, UninstallAnalytics.Filename);
  try {
    fs.rmSync(metadataPath, { force: true });
    fs.rmSync(`${metadataPath}.tmp`, { force: true });
  } catch (error) {
    const errorName = error instanceof Error ? error.name : 'UnknownError';
    console.warn(`[UninstallAnalytics] failed to remove legacy metadata (${errorName})`);
  }
  return () => {};
}

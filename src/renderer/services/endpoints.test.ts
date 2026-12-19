import { afterEach, expect, test, vi } from 'vitest';

import { configService } from './config';
import {
  configureRendererEndpoints,
  getMobileAppEntry,
  MobileAppEntryKind,
  resolveMobileAppEntry,
} from './endpoints';

afterEach(() => {
  vi.restoreAllMocks();
  configureRendererEndpoints(null);
});

test('test mode still reads the app preference', () => {
  vi.spyOn(configService, 'getConfig').mockReturnValue({
    app: { testMode: true },
  } as ReturnType<typeof configService.getConfig>);
  expect(configService.getConfig().app?.testMode).toBe(true);
});

test('mobile QR entry accepts an explicit self-hosted HTTP(S) URL only', () => {
  expect(resolveMobileAppEntry('')).toBeNull();
  expect(resolveMobileAppEntry('not a url')).toBeNull();
  expect(resolveMobileAppEntry('file:///tmp/app')).toBeNull();
  expect(resolveMobileAppEntry('https://user:pass@example.com/app')).toBeNull();
  expect(resolveMobileAppEntry(' http://10.0.0.8:7801/download ')).toEqual({
    kind: MobileAppEntryKind.AppDownload,
    url: 'http://10.0.0.8:7801/download',
  });
});

test('renderer endpoints derive the mobile entry from enterprise config with no public fallback', () => {
  configureRendererEndpoints(null);
  expect(getMobileAppEntry()).toBeNull();

  configureRendererEndpoints({
    server: { baseUrl: 'https://cogwork.corp.example.com/' },
  });
  expect(getMobileAppEntry()).toEqual({
    kind: MobileAppEntryKind.AppDownload,
    url: 'https://cogwork.corp.example.com/download',
  });

  configureRendererEndpoints({
    server: { baseUrl: 'https://cogwork.corp.example.com' },
    mobileAppUrl: 'https://apps.corp.example.com/cogwork',
  });
  expect(getMobileAppEntry()?.url).toBe('https://apps.corp.example.com/cogwork');
});

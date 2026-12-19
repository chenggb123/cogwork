import { expect, test, vi } from 'vitest';

import { LogReporterAction } from '../../shared/analytics/constants';
import { FrozenLogOutcome,MainLogReporter, sendFrozenMainLogEvent } from './mainLogReporter';

test('main analytics reporter is a no-op and never contacts a hosted analyzer', async () => {
  const fetch = vi.fn();
  const reporter = new MainLogReporter({
    appVersion: '1.0.0',
    fetch,
    store: { get: vi.fn(), set: vi.fn() },
  });

  await expect(reporter.report({ action: LogReporterAction.AppStarted })).resolves.toBe(false);
  expect(reporter.captureContext()).toBeNull();
  expect(fetch).not.toHaveBeenCalled();

  await expect(sendFrozenMainLogEvent(
    { url: 'https://example.invalid/ignored' },
    { fetch, signal: new AbortController().signal },
  )).resolves.toEqual({ outcome: FrozenLogOutcome.Rejected });
  expect(fetch).not.toHaveBeenCalled();
});

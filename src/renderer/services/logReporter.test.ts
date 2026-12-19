import { expect, test, vi } from 'vitest';

import { LogReporterAction, reportYdAnalyzer } from './logReporter';

test('enterprise analytics no longer reads identifiers or sends network requests', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('window', {
    electron: {
      api: { fetch },
      appInfo: { getVersion: vi.fn() },
    },
  });

  await expect(reportYdAnalyzer({
    action: LogReporterAction.PlanModeEnabled,
    entry: 'prompt_tools_menu',
  })).resolves.toBe(false);

  expect(fetch).not.toHaveBeenCalled();
  expect(window.electron.appInfo.getVersion).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

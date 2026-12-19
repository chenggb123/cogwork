import { ipcMain } from 'electron';
import { expect, it, vi } from 'vitest';

import { CoworkIpcChannel } from '../../../shared/cowork/constants';
import { registerCoworkDshJobHandlers } from './handlers';

vi.mock('electron', () => ({ ipcMain: { handle: vi.fn() } }));

it('enforces session access around background job reads and writes', async () => {
  let epoch = 1;
  let allowed = true;
  const jobs = [{ id: 'pwsh-1', status: 'running' }];
  const listJobs = vi.fn(async () => {
    epoch += 1;
    return jobs;
  });
  const killJob = vi.fn(async () => ({ success: true, outcome: 'requested' as const }));

  registerCoworkDshJobHandlers({
    captureAccount: () => {
      const start = epoch;
      return () => start === epoch;
    },
    canRead: () => allowed,
    getSessionJobs: () => ({ listJobs, killJob }),
  });

  const listHandler = vi.mocked(ipcMain.handle).mock.calls
    .find(([channel]) => channel === CoworkIpcChannel.DshJobList)![1];
  const killHandler = vi.mocked(ipcMain.handle).mock.calls
    .find(([channel]) => channel === CoworkIpcChannel.DshJobKill)![1];

  await expect(listHandler({} as Electron.IpcMainInvokeEvent, {
    parentSessionId: 'parent',
  })).resolves.toEqual({ success: false, error: expect.any(String) });
  expect(listJobs).toHaveBeenCalledOnce();

  allowed = false;
  await expect(killHandler({} as Electron.IpcMainInvokeEvent, {
    parentSessionId: 'parent',
    jobId: 'pwsh-1',
  })).resolves.toEqual({ success: false, error: expect.any(String) });
  expect(killJob).not.toHaveBeenCalled();
});

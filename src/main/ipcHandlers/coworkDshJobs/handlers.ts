import { ipcMain } from 'electron';

import { CoworkIpcChannel } from '../../../shared/cowork/constants';
import { t } from '../../i18n';
import type { DshSessionJobs } from '../../libs/dsh/dshSessionJobs';

export interface CoworkDshJobHandlerDeps {
  captureAccount?: () => () => boolean;
  canRead?(id: string): boolean;
  getSessionJobs: () => Pick<DshSessionJobs, 'listJobs' | 'killJob'>;
}

export function registerCoworkDshJobHandlers(deps: CoworkDshJobHandlerDeps): void {
  const { getSessionJobs } = deps;
  const captureSession = (id: string) => {
    const current = deps.captureAccount?.();
    const check = () => {
      if (current && !current() || deps.canRead?.(id) === false) {
        throw new Error(t('authAccountChanged'));
      }
    };
    check();
    return check;
  };

  ipcMain.handle(
    CoworkIpcChannel.DshJobList,
    async (_event, options: { parentSessionId: string }) => {
      try {
        const check = captureSession(options.parentSessionId);
        const jobs = await getSessionJobs().listJobs(options.parentSessionId);
        check();
        return { success: true, jobs };
      } catch (error) {
        console.warn('[DshJobs] Failed to list background jobs', error);
        return { success: false, error: t('dshJobsUnavailable') };
      }
    },
  );

  ipcMain.handle(
    CoworkIpcChannel.DshJobKill,
    async (_event, options: { parentSessionId: string; jobId: string }) => {
      try {
        const check = captureSession(options.parentSessionId);
        const result = await getSessionJobs().killJob(options.parentSessionId, options.jobId);
        check();
        return result;
      } catch (error) {
        console.warn('[DshJobs] Failed to stop background job', error);
        return { success: false, error: t('dshJobKillFailed') };
      }
    },
  );
}

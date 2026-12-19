import type { PublishingIdentityType } from '@shared/publishing/constants';

import {
  type LogEventAction,
  LogReporterAction,
  LogReporterActionPrefix,
  LogReporterCategory,
  LogReporterEntry,
  LogReporterProduct,
  LogReporterStoreKey,
} from '../../shared/analytics/constants';

export {
  LogReporterAction,
  LogReporterActionPrefix,
  LogReporterCategory,
  LogReporterEntry,
  LogReporterProduct,
  LogReporterStoreKey,
};

export type { LogEventAction };

type LogParamValue = string | number | boolean | null | undefined;

export type LogEventParams = Record<string, LogParamValue> & {
  action: LogEventAction;
};

export interface ReportYdAnalyzerOptions {
  /**
   * Identity at the product touchpoint being attributed. Retained for call-site
   * compatibility; enterprise builds do not send usage analytics to a public
   * hosted service.
   */
  touchpointIdentityType?: PublishingIdentityType;
}

/**
 * Public hosted analytics were removed from the enterprise build. Callers keep
 * their existing fire-and-forget interface, but the function performs no disk,
 * IPC or network work.
 */
export const reportYdAnalyzer = async (
  _params: LogEventParams,
  _options: ReportYdAnalyzerOptions = {},
): Promise<boolean> => false;

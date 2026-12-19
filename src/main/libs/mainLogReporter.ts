import type { LogEventAction } from '../../shared/analytics/constants';
import type { SqliteStore } from '../sqliteStore';

type LogParamValue = string | number | boolean | null | undefined;

export type MainLogEventParams = Record<string, LogParamValue> & {
  action: LogEventAction;
};

type MainLogReporterStore = Pick<SqliteStore, 'get' | 'set'>;

export type MainLogReporterResponse = {
  ok: boolean;
  status: number;
  retryAfter?: string | null;
};

export interface MainLogReporterOptions {
  appVersion: string;
  environment?: string;
  fetch: (url: string, signal: AbortSignal) => Promise<MainLogReporterResponse>;
  store: MainLogReporterStore;
  arch?: string;
  platform?: string;
  now?: () => number;
  createInstallationId?: () => string;
  maxConcurrentRequests?: number;
  requestTimeoutMs?: number;
}

export interface MainLogUrlContext {
  environment?: string;
  appVersion: string;
  arch: string;
  firstKeyfrom: string;
  installationId: string | null;
  language: string;
  latestKeyfrom: string;
  platform: string;
  timestamp: number;
  userId: string;
}

export interface MainLogReportSnapshot {
  context: MainLogUrlContext;
  eventId: string;
}

/**
 * Enterprise builds no longer report usage events to a public hosted analyzer.
 * Keep the narrow interface so callers can remain fire-and-forget without
 * collecting identifiers or writing local queues.
 */
export class MainLogReporter {
  constructor(_options: MainLogReporterOptions) {}

  async report(
    _params: MainLogEventParams,
    _snapshot?: MainLogReportSnapshot,
  ): Promise<boolean> {
    return false;
  }

  captureContext(): null {
    return null;
  }
}

export const FrozenLogOutcome = {
  Sent: 'sent',
  Retry: 'retry',
  Rejected: 'rejected',
  Cancelled: 'cancelled',
} as const;

export type FrozenLogSendResult = {
  outcome: typeof FrozenLogOutcome[keyof typeof FrozenLogOutcome];
  status?: number;
  retryAfterMs?: number;
};

export interface FrozenMainLogEvent {
  readonly url: string;
}

export function freezeMainLogEvent(
  _params: MainLogEventParams,
  _context: MainLogUrlContext,
  _maximumBytes = 2048,
): FrozenMainLogEvent | null {
  return null;
}

export async function sendFrozenMainLogEvent(
  _event: FrozenMainLogEvent,
  _options: {
    fetch: MainLogReporterOptions['fetch'];
    signal: AbortSignal;
    timeoutMs?: number;
    now?: () => number;
  },
): Promise<FrozenLogSendResult> {
  return { outcome: FrozenLogOutcome.Rejected };
}

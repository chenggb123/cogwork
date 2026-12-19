/**
 * Lightweight enterprise device reporter.
 *
 * LobsterAI reports its installation to the enterprise server so the admin
 * console can list devices, spot stale clients and revoke access. This is
 * intentionally separate from the phone-remote device registry: it needs no
 * remote-control opt-in and no mobile pairing.
 */

export interface DeviceHeartbeatFacts {
  installationId: string;
  hostname: string;
  platform: string;
  arch: string;
  appVersion: string;
  runtimeVersion?: string;
}

export interface DeviceHeartbeatPayload {
  installationId: string;
  hostname: string;
  platform: string;
  arch: string;
  appVersion: string;
  runtimeVersion?: string;
}

export const ENTERPRISE_DEVICE_HEARTBEAT_PATH = '/api/enterprise/devices/heartbeat';
export const ENTERPRISE_DEVICE_HEARTBEAT_INTERVAL_MS = 5 * 60 * 1000;

export interface DeviceUpdateRequest {
  targetVersion: string;
  requestedAt: string | null;
}

/** Trim to what the server stores; oversized or empty values are dropped. */
const clamp = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.length > max ? trimmed.slice(0, max) : trimmed;
};

export const buildDeviceHeartbeatPayload = (
  facts: DeviceHeartbeatFacts,
): DeviceHeartbeatPayload | null => {
  const installationId = clamp(facts.installationId, 120);
  if (!installationId) return null;
  const runtimeVersion = clamp(facts.runtimeVersion, 64);
  return {
    installationId,
    hostname: clamp(facts.hostname, 120) ?? '',
    platform: clamp(facts.platform, 40) ?? '',
    arch: clamp(facts.arch, 40) ?? '',
    appVersion: clamp(facts.appVersion, 64) ?? '',
    ...(runtimeVersion ? { runtimeVersion } : {}),
  };
};

export type DeviceReportOutcome = 'sent' | 'skipped' | 'revoked' | 'failed';

export interface DeviceReporterDeps {
  /** Enterprise server origin; null when the client is not in enterprise mode. */
  getServerBaseUrl: () => string | null;
  getAccessToken: () => string | null;
  getFacts: () => DeviceHeartbeatFacts | null;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  warn?: (message: string, error?: unknown) => void;
  intervalMs?: number;
  /** Invoked when the server reports the device as revoked. */
  onRevoked?: () => void;
  /** Invoked when an administrator requests a client update for this device. */
  onUpdateRequested?: (request: DeviceUpdateRequest) => void;
}

export interface DeviceReporter {
  tick: () => Promise<DeviceReportOutcome>;
  start: () => void;
  stop: () => void;
  isRunning: () => boolean;
}

/**
 * Single-flight reporter. Every tick re-reads auth and facts, so login, logout
 * and enterprise configuration changes need no lifecycle plumbing.
 */
export const createDeviceReporter = (deps: DeviceReporterDeps): DeviceReporter => {
  const intervalMs = deps.intervalMs ?? ENTERPRISE_DEVICE_HEARTBEAT_INTERVAL_MS;
  const warn = deps.warn ?? ((message, error) => console.warn(message, error));
  let timer: ReturnType<typeof setInterval> | null = null;
  let inFlight = false;
  let lastUpdateSignal = '';

  const tick = async (): Promise<DeviceReportOutcome> => {
    if (inFlight) return 'skipped';
    const baseUrl = deps.getServerBaseUrl();
    const token = deps.getAccessToken();
    const facts = deps.getFacts();
    if (!baseUrl || !token || !facts) return 'skipped';
    const payload = buildDeviceHeartbeatPayload(facts);
    if (!payload) return 'skipped';

    inFlight = true;
    try {
      const response = await deps.fetch(`${baseUrl.trim().replace(/\/+$/u, '')}${ENTERPRISE_DEVICE_HEARTBEAT_PATH}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        warn(`[EnterpriseDevice] heartbeat failed with HTTP ${response.status}`);
        return 'failed';
      }
      const body = await response.json().catch((): null => null) as {
        data?: {
          status?: unknown;
          update?: { targetVersion?: unknown; requestedAt?: unknown };
        };
      } | null;
      if (body?.data?.status === 'revoked') {
        warn('[EnterpriseDevice] device was revoked by the administrator');
        deps.onRevoked?.();
        return 'revoked';
      }
      const update = body?.data?.update;
      const targetVersion = typeof update?.targetVersion === 'string'
        ? update.targetVersion.trim()
        : '';
      if (targetVersion) {
        const requestedAt = typeof update?.requestedAt === 'string' ? update.requestedAt : null;
        const signal = `${targetVersion}:${requestedAt ?? ''}`;
        if (signal !== lastUpdateSignal) {
          lastUpdateSignal = signal;
          deps.onUpdateRequested?.({ targetVersion, requestedAt });
        }
      }
      return 'sent';
    } catch (error) {
      warn('[EnterpriseDevice] heartbeat request failed', error);
      return 'failed';
    } finally {
      inFlight = false;
    }
  };

  const start = (): void => {
    if (timer) return;
    void tick();
    timer = setInterval(() => {
      void tick();
    }, intervalMs);
    // Never keep the app alive just to report a heartbeat.
    (timer as { unref?: () => void }).unref?.();
  };

  const stop = (): void => {
    if (!timer) return;
    clearInterval(timer);
    timer = null;
  };

  return { tick, start, stop, isRunning: () => timer !== null };
};

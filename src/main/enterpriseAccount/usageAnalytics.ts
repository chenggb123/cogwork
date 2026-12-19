import type {
  EnterpriseUsageOverview,
  EnterpriseUsageOverviewResult,
} from '../../shared/enterpriseAccount/usageAnalytics';

export interface EnterpriseUsageAnalyticsDeps {
  getServerBaseUrl: () => string;
  fetchWithAuth: (url: string, options?: RequestInit) => Promise<Response>;
  isRequestCurrent?: () => boolean;
  requestTimeoutMs?: number;
}

const clampDays = (value: unknown): number => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 30;
  return Math.min(Math.max(Math.trunc(parsed), 1), 365);
};

export const getEnterpriseUsageOverview = async (
  deps: EnterpriseUsageAnalyticsDeps,
  days: unknown,
): Promise<EnterpriseUsageOverviewResult> => {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    Math.max(1000, deps.requestTimeoutMs ?? 15_000),
  );
  const windowDays = clampDays(days);
  try {
    const response = await deps.fetchWithAuth(
      `${deps.getServerBaseUrl()}/api/usage/overview?days=${windowDays}`,
      {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      },
    );
    const raw = await response.json() as {
      code?: number;
      message?: string;
      data?: EnterpriseUsageOverview;
    };
    if (deps.isRequestCurrent?.() === false) {
      return { success: false, error: 'Authentication state changed' };
    }
    if (!response.ok || raw.code !== 0) {
      return {
        success: false,
        error: typeof raw.message === 'string' ? raw.message : `HTTP ${response.status}`,
      };
    }
    return { success: true, data: raw.data };
  } catch (error) {
    return {
      success: false,
      error: controller.signal.aborted
        ? 'Usage analytics request timed out'
        : error instanceof Error
          ? error.message
          : 'Usage analytics request failed',
    };
  } finally {
    clearTimeout(timeout);
  }
};

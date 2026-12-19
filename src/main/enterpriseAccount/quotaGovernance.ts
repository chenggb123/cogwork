import type {
  QuotaGovernanceApiResult,
  QuotaGovernanceRequestInput,
  QuotaGovernanceRequestRecord,
  QuotaGovernanceSummary,
} from '../../shared/enterpriseAccount/quotaGovernance';

export interface EnterpriseQuotaGovernanceDeps {
  getServerBaseUrl: () => string;
  fetchWithAuth: (url: string, options?: RequestInit) => Promise<Response>;
  isRequestCurrent?: () => boolean;
  requestTimeoutMs?: number;
}

const request = async <T>(
  deps: EnterpriseQuotaGovernanceDeps,
  enterpriseId: number,
  path: string,
  init?: RequestInit,
): Promise<QuotaGovernanceApiResult<T>> => {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    Math.max(1000, deps.requestTimeoutMs ?? 15_000),
  );
  try {
    const response = await deps.fetchWithAuth(
      `${deps.getServerBaseUrl()}/api/enterprise/${enterpriseId}${path}`,
      {
        ...init,
        headers: {
          Accept: 'application/json',
          ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
          ...(init?.headers ?? {}),
        },
        signal: controller.signal,
      },
    );
    const raw = await response.json() as {
      code?: number;
      message?: string;
      data?: T;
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
        ? 'Quota request timed out'
        : error instanceof Error
          ? error.message
          : 'Quota request failed',
    };
  } finally {
    clearTimeout(timeout);
  }
};

export const getEnterpriseQuotaGovernanceSummary = (
  deps: EnterpriseQuotaGovernanceDeps,
  enterpriseId: number,
) => request<QuotaGovernanceSummary>(deps, enterpriseId, '/quota');

export const getEnterpriseQuotaGovernanceRequests = (
  deps: EnterpriseQuotaGovernanceDeps,
  enterpriseId: number,
) => request<QuotaGovernanceRequestRecord[]>(deps, enterpriseId, '/quota-requests');

export const submitEnterpriseQuotaGovernanceRequest = (
  deps: EnterpriseQuotaGovernanceDeps,
  enterpriseId: number,
  input: QuotaGovernanceRequestInput,
) => request<{
  requestId: string;
  created: boolean;
  status: 'pending';
  request: QuotaGovernanceRequestRecord;
}>(deps, enterpriseId, '/quota-requests', {
  method: 'POST',
  body: JSON.stringify(input),
});

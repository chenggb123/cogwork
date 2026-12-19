import { describe, expect, test, vi } from 'vitest';

import {
  getEnterpriseQuotaGovernanceSummary,
  submitEnterpriseQuotaGovernanceRequest,
} from './quotaGovernance';

const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json' },
});

describe('enterprise quota governance API', () => {
  test('reads unlimited quota state without converting it to zero', async () => {
    const result = await getEnterpriseQuotaGovernanceSummary({
      getServerBaseUrl: () => 'https://server.test',
      fetchWithAuth: async () => response({
        code: 0,
        data: { mode: 'v2', unlimited: true, personal: [], sharedBudgets: [] },
      }),
    }, 1001);
    expect(result).toEqual({
      success: true,
      data: { mode: 'v2', unlimited: true, personal: [], sharedBudgets: [] },
    });
  });

  test('submits a structured request with its idempotency key', async () => {
    const fetchWithAuth = vi.fn(async () => response({
      code: 0,
      data: { requestId: 'r1', created: true, status: 'pending' },
    }));
    const result = await submitEnterpriseQuotaGovernanceRequest({
      getServerBaseUrl: () => 'https://server.test',
      fetchWithAuth,
    }, 1001, {
      targetType: 'personal',
      period: 'month',
      requestedCreditsMicros: 30_000_000,
      reason: 'project',
      idempotencyKey: 'key-1',
    });
    expect(result.success).toBe(true);
    expect(fetchWithAuth).toHaveBeenCalledWith(
      'https://server.test/api/enterprise/1001/quota-requests',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          targetType: 'personal',
          period: 'month',
          requestedCreditsMicros: 30_000_000,
          reason: 'project',
          idempotencyKey: 'key-1',
        }),
      }),
    );
  });
});

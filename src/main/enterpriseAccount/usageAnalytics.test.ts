import { describe, expect, test, vi } from 'vitest';

import { getEnterpriseUsageOverview } from './usageAnalytics';

const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json' },
});

describe('enterprise usage analytics API', () => {
  test('requests the personal overview with clamped day range', async () => {
    const fetchWithAuth = vi.fn(async () => response({
      code: 0,
      data: {
        windowDays: 365,
        generatedAt: '2026-12-18T00:00:00.000Z',
        totals: {
          requests: 1,
          inputTokens: 100,
          outputTokens: 50,
          totalTokens: 150,
          credits: 2,
          successful: 1,
          failed: 0,
          successRate: 1,
          avgLatencyMs: 200,
          sessions: 1,
          activeDays: 1,
        },
        byDay: [],
        byModel: [],
        byApplication: [],
        recent: [],
      },
    }));

    const result = await getEnterpriseUsageOverview({
      getServerBaseUrl: () => 'https://server.test',
      fetchWithAuth,
    }, 9999);

    expect(result.success).toBe(true);
    expect(fetchWithAuth).toHaveBeenCalledWith(
      'https://server.test/api/usage/overview?days=365',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    );
  });

  test('surfaces gateway errors without returning partial data', async () => {
    const result = await getEnterpriseUsageOverview({
      getServerBaseUrl: () => 'https://server.test',
      fetchWithAuth: async () => response({ code: 40000, message: 'bad range' }, 400),
    }, 0);

    expect(result).toEqual({ success: false, error: 'bad range' });
  });
});

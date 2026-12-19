import { describe, expect, test, vi } from 'vitest';

import { getPlatformModelCatalog } from './platformModels';

const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json' },
});

describe('enterprise platform model catalog API', () => {
  test('parses the capability catalog and drops secret-like fields', async () => {
    const fetchWithAuth = vi.fn(async () => response({
      code: 0,
      data: {
        byType: {
          chat: {
            configured: true,
            defaultModelId: 'pm_chat',
            models: [{
              id: 'pm_chat',
              modelType: 'chat',
              sourceKind: 'model',
              sourceId: 'chat',
              modelKey: 'gpt-main',
              displayName: 'Main',
              enabled: true,
              applicableClients: ['desktop'],
              apiKey: 'secret',
            }],
          },
          ocr: { configured: false, defaultModelId: null, models: [] },
        },
      },
    }));
    const result = await getPlatformModelCatalog({
      getServerBaseUrl: () => 'https://server.test',
      fetchWithAuth,
    });
    expect(result.success).toBe(true);
    expect(result.catalog.byType.chat.models[0]?.modelKey).toBe('gpt-main');
    expect(JSON.stringify(result)).not.toContain('secret');
    expect(fetchWithAuth).toHaveBeenCalledWith(
      'https://server.test/api/platform-models/catalog?client=desktop',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  test('discards a response after the account changed and returns a structured failure', async () => {
    const result = await getPlatformModelCatalog({
      getServerBaseUrl: () => 'https://server.test',
      fetchWithAuth: async () => response({ code: 0, data: {} }),
      isRequestCurrent: () => false,
    });
    expect(result).toMatchObject({
      success: false,
      error: expect.stringContaining('Authentication state changed'),
    });
  });
});

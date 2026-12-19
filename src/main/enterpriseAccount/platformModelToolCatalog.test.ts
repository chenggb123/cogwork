import { describe, expect, test, vi } from 'vitest';

import {
  emptyPlatformModelCatalog,
  type PlatformModelCatalogResult,
  PlatformModelType,
} from '../../shared/enterpriseAccount/platformModels';
import { createPlatformModelToolCatalog } from './platformModelToolCatalog';

const configuredCatalog = (): PlatformModelCatalogResult => {
  const catalog = emptyPlatformModelCatalog();
  catalog.byType.ocr = {
    configured: true,
    defaultModelId: 'ocr-1',
    matchedRule: null,
    models: [{
      id: 'ocr-1',
      providerId: 'provider-1',
      modelType: PlatformModelType.Ocr,
      sourceKind: 'ocr_model',
      sourceId: 'ocr-1',
      modelKey: 'vision-ocr',
      displayName: 'Vision OCR',
      description: '',
      enabled: true,
      sortOrder: 0,
      applicableClients: ['desktop'],
    }],
  };
  return { success: true, catalog };
};

describe('platform model tool catalog', () => {
  test('hides OCR before the catalog is configured and exposes it after refresh', async () => {
    const load = vi.fn(async () => configuredCatalog());
    const tools = createPlatformModelToolCatalog({
      getContextKey: () => '7:12',
      load,
    });

    expect(tools.isConfigured(PlatformModelType.Ocr)).toBe(false);
    await tools.refresh();
    expect(tools.isConfigured(PlatformModelType.Ocr)).toBe(true);
  });

  test('does not leak a previous member catalog across account switches', async () => {
    let key: string | null = '7:12';
    const resolvers: Array<(result: PlatformModelCatalogResult) => void> = [];
    const tools = createPlatformModelToolCatalog({
      getContextKey: () => key,
      load: () => new Promise(resolve => {
        resolvers.push(resolve);
      }),
    });

    const refresh = tools.refresh();
    key = '7:13';
    expect(tools.isConfigured(PlatformModelType.Ocr)).toBe(false);
    resolvers[0]?.(configuredCatalog());
    await refresh;
    expect(tools.isConfigured(PlatformModelType.Ocr)).toBe(false);
  });

  test('refreshes stale configuration in the background', async () => {
    let currentTime = 0;
    const load = vi.fn(async () => configuredCatalog());
    const tools = createPlatformModelToolCatalog({
      getContextKey: () => '7:12',
      load,
      now: () => currentTime,
      ttlMs: 100,
    });

    await tools.refresh();
    expect(load).toHaveBeenCalledTimes(1);
    currentTime = 101;
    expect(tools.isConfigured(PlatformModelType.Ocr)).toBe(true);
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  });
});

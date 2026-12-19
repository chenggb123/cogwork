import { describe, expect, test } from 'vitest';

import {
  normalizePlatformModelCatalog,
  PlatformModelType,
} from './platformModels';

describe('platform model catalog normalization', () => {
  test('keeps capabilities separate and preserves an unconfigured OCR capability', () => {
    const catalog = normalizePlatformModelCatalog({
      schemaVersion: 1,
      client: 'desktop',
      byType: {
        chat: {
          configured: true,
          defaultModelId: 'chat-1',
          models: [{
            id: 'chat-1',
            modelType: 'chat',
            sourceKind: 'model',
            sourceId: 'source-chat',
            modelKey: 'gpt-main',
            displayName: 'Main',
            enabled: true,
            applicableClients: ['desktop'],
          }],
        },
        ocr: {
          configured: false,
          defaultModelId: null,
          models: [],
        },
      },
    });
    expect(catalog.byType.chat.models).toHaveLength(1);
    expect(catalog.byType.ocr).toMatchObject({
      configured: false,
      defaultModelId: null,
      models: [],
    });
    expect(catalog.byType.video).toMatchObject({ configured: false, models: [] });
    expect(catalog.byType.chat.models[0]?.modelType).toBe(PlatformModelType.Chat);
  });

  test('drops models from the wrong capability and never exposes unknown fields', () => {
    const catalog = normalizePlatformModelCatalog({
      byType: {
        ocr: {
          configured: true,
          defaultModelId: 'image-1',
          models: [{
            id: 'image-1',
            modelType: 'image',
            modelKey: 'wrong-type',
            displayName: 'Wrong',
            apiKey: 'must-not-survive',
          }],
        },
      },
    });
    expect(catalog.byType.ocr.configured).toBe(true);
    expect(catalog.byType.ocr.models).toEqual([]);
    expect(JSON.stringify(catalog)).not.toContain('must-not-survive');
  });
});

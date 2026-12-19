import { describe, expect, test } from 'vitest';

import { hasProviderConfigurationChange } from './customModelPolicy';

describe('enterprise custom model policy', () => {
  test('detects provider changes without treating key-order or unrelated settings changes as edits', () => {
    const previous = {
      model: 'model-a',
      providers: {
        custom: { apiKey: 'secret', baseUrl: 'https://one.example/v1', models: [{ id: 'a' }] },
      },
    };
    expect(hasProviderConfigurationChange(previous, {
      model: 'model-b',
      providers: {
        custom: { models: [{ id: 'a' }], baseUrl: 'https://one.example/v1', apiKey: 'secret' },
      },
    })).toBe(false);
    expect(hasProviderConfigurationChange(previous, {
      ...previous,
      providers: {
        custom: { ...previous.providers.custom, baseUrl: 'https://two.example/v1' },
      },
    })).toBe(true);
    expect(hasProviderConfigurationChange(previous, {
      ...previous,
      providers: {
        ...previous.providers,
        second: { baseUrl: 'https://second.example/v1', models: [] },
      },
    })).toBe(true);
  });
});

import { describe, expect, test, vi } from 'vitest';

import {
  createMediaCapabilityCache,
  type MediaCapabilitiesSnapshot,
} from './mediaCapabilities';

const capabilities = (image: boolean, video: boolean): MediaCapabilitiesSnapshot => ({
  image: { available: image, defaultModelId: image ? 'image-default' : null, models: [] },
  video: { available: video, defaultModelId: video ? 'video-default' : null, models: [] },
});

describe('desktop media capability cache', () => {
  test('fails closed until backend capabilities are loaded', async () => {
    const cache = createMediaCapabilityCache({
      getContextKey: () => 'member-1',
      load: async () => ({ success: true, capabilities: capabilities(true, false) }),
    });
    expect(cache.isAvailable('image')).toBe(false);
    await cache.refresh();
    expect(cache.isAvailable('image')).toBe(true);
    expect(cache.isAvailable('video')).toBe(false);
    expect(cache.getDefaultModelId('image')).toBe('image-default');
  });

  test('drops cached capabilities when the authenticated account changes', async () => {
    let key = 'member-1';
    const cache = createMediaCapabilityCache({
      getContextKey: () => key,
      load: async () => ({ success: true, capabilities: capabilities(true, true) }),
    });
    await cache.refresh();
    key = 'member-2';
    expect(cache.isAvailable('image')).toBe(false);
    expect(cache.isAvailable('video')).toBe(false);
  });

  test('keeps only the result for the request that started the refresh', async () => {
    let key = 'member-1';
    let resolve: ((value: { success: boolean; capabilities: MediaCapabilitiesSnapshot }) => void) | null = null;
    const cache = createMediaCapabilityCache({
      getContextKey: () => key,
      load: () => new Promise(next => {
        resolve = next;
      }),
    });
    const pending = cache.refresh();
    key = 'member-2';
    resolve?.({ success: true, capabilities: capabilities(true, true) });
    await pending;
    expect(cache.isAvailable('image')).toBe(false);
    await vi.waitFor(() => expect(resolve).not.toBeNull());
  });
});

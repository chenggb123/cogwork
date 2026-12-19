import { describe, expect, test } from 'vitest';

import {
  isLegacyMediaToolName,
  LegacyMediaToolName,
  MediaToolName,
  normalizeMediaToolName,
} from './toolNames';

describe('media tool names', () => {
  test('uses image-gen and media-gen as canonical names', () => {
    expect(MediaToolName).toEqual({ Image: 'image-gen', Video: 'media-gen' });
    expect(normalizeMediaToolName('image-gen')).toBe('image-gen');
    expect(normalizeMediaToolName('media-gen')).toBe('media-gen');
  });

  test('keeps legacy names readable without exposing them as canonical names', () => {
    expect(normalizeMediaToolName(LegacyMediaToolName.Image)).toBe('image-gen');
    expect(normalizeMediaToolName(LegacyMediaToolName.Video)).toBe('media-gen');
    expect(isLegacyMediaToolName(LegacyMediaToolName.Video)).toBe(true);
    expect(isLegacyMediaToolName(MediaToolName.Video)).toBe(false);
    expect(normalizeMediaToolName('another-tool')).toBeNull();
  });
});

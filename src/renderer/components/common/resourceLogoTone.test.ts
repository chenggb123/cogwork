import { describe, expect, test } from 'vitest';

import {
  resolveResourceLogoTone,
  RESOURCE_LOGO_TONE_COUNT,
  resourceLogoClassName,
} from './resourceLogoTone';

describe('resource logo tones', () => {
  test('assigns a stable palette tone to the same resource id', () => {
    expect(resolveResourceLogoTone('skill-manager')).toBe(resolveResourceLogoTone('skill-manager'));
    expect(resolveResourceLogoTone('skill-manager')).toBeGreaterThanOrEqual(0);
    expect(resolveResourceLogoTone('skill-manager')).toBeLessThan(RESOURCE_LOGO_TONE_COUNT);
  });

  test('varies colors across different resource ids and includes the tile contract', () => {
    const tones = new Set(
      ['skill-manager', 'office-documents', 'cvm-ai-doctor', 'Tencent Cloud Infra']
        .map(resolveResourceLogoTone),
    );
    expect(tones.size).toBeGreaterThan(1);
    expect(resourceLogoClassName('skill-manager')).toMatch(
      /^cog-resource-logo-tile cog-resource-logo-tone-[0-7]$/,
    );
  });
});

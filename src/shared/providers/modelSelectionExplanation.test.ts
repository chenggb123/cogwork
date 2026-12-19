import { describe, expect, test } from 'vitest';

import {
  ModelAccessStrategy,
  parseModelSelectionExplanation,
} from './modelSelectionExplanation';

describe('model selection explanation', () => {
  test('parses access and route metadata', () => {
    expect(parseModelSelectionExplanation({
      access: { strategy: 'allow-policy', visibilityRestricted: false },
      routing: { routeCount: 2, fallbackEnabled: true, weighted: true },
    })).toEqual({
      access: {
        strategy: ModelAccessStrategy.AllowPolicy,
        visibilityRestricted: false,
      },
      routing: {
        routeCount: 2,
        fallbackEnabled: true,
        weighted: true,
      },
    });
  });

  test('drops malformed metadata and impossible fallback claims', () => {
    expect(parseModelSelectionExplanation({
      access: { strategy: 'unknown', visibilityRestricted: false },
      routing: { routeCount: 1, fallbackEnabled: true, weighted: true },
    })).toBeUndefined();
    expect(parseModelSelectionExplanation({
      access: { strategy: 'default-allow', visibilityRestricted: false },
      routing: { routeCount: 1, fallbackEnabled: true, weighted: true },
    })).toEqual({
      access: {
        strategy: ModelAccessStrategy.DefaultAllow,
        visibilityRestricted: false,
      },
      routing: {
        routeCount: 1,
        fallbackEnabled: false,
        weighted: false,
      },
    });
  });
});

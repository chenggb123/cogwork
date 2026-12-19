import { describe, expect, test } from 'vitest';

import {
  fillUsageOverviewDays,
  formatUsageOverviewCompact,
  formatUsageOverviewCredits,
  maxUsageOverviewMetric,
  UsageOverviewMetric,
} from './usageAnalyticsView';

describe('usage analytics view helpers', () => {
  test('fills missing UTC days in chronological order', () => {
    const days = fillUsageOverviewDays([
      {
        day: '2026-12-18',
        requests: 2,
        credits: 5,
        inputTokens: 300,
        outputTokens: 200,
        totalTokens: 500,
        failed: 0,
      },
    ], 7, Date.UTC(2026, 11, 18, 8));

    expect(days.map(day => day.day)).toEqual([
      '2026-12-12',
      '2026-12-13',
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
    ]);
    expect(days[days.length - 1]?.credits).toBe(5);
    expect(days[0]).toMatchObject({ credits: 0, totalTokens: 0, requests: 0 });
  });

  test('formats compact usage values and credit precision', () => {
    expect(formatUsageOverviewCompact(999)).toBe('999');
    expect(formatUsageOverviewCompact(1200)).toBe('1.2K');
    expect(formatUsageOverviewCompact(2_000_000)).toBe('2M');
    expect(formatUsageOverviewCompact(2_340_000_000)).toBe('2.3B');
    expect(formatUsageOverviewCredits(12.345)).toBe('12.35');
  });

  test('picks the chart maximum for the selected metric', () => {
    const points = fillUsageOverviewDays([
      {
        day: '2026-12-17',
        requests: 1,
        credits: 20,
        inputTokens: 100,
        outputTokens: 100,
        totalTokens: 200,
        failed: 0,
      },
      {
        day: '2026-12-18',
        requests: 1,
        credits: 10,
        inputTokens: 500,
        outputTokens: 500,
        totalTokens: 1000,
        failed: 0,
      },
    ], 2, Date.UTC(2026, 11, 18, 8));

    expect(maxUsageOverviewMetric(points, UsageOverviewMetric.Credits)).toBe(20);
    expect(maxUsageOverviewMetric(points, UsageOverviewMetric.Tokens)).toBe(1000);
  });
});

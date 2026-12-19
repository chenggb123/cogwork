import type { EnterpriseUsageOverviewDay } from '../../../shared/enterpriseAccount/usageAnalytics';

export const USAGE_OVERVIEW_RANGE_DAYS = [7, 30, 90] as const;
export type UsageOverviewRangeDays = typeof USAGE_OVERVIEW_RANGE_DAYS[number];

export const UsageOverviewMetric = {
  Credits: 'credits',
  Tokens: 'tokens',
} as const;
export type UsageOverviewMetric =
  typeof UsageOverviewMetric[keyof typeof UsageOverviewMetric];

export type UsageOverviewChartPoint = EnterpriseUsageOverviewDay;

const emptyDay = (day: string): EnterpriseUsageOverviewDay => ({
  day,
  requests: 0,
  credits: 0,
  inputTokens: 0,
  outputTokens: 0,
  totalTokens: 0,
  failed: 0,
});

/** Align returned rows to a complete UTC day axis so charts never skip dates. */
export const fillUsageOverviewDays = (
  rows: readonly EnterpriseUsageOverviewDay[],
  days: number,
  now: number = Date.now(),
): UsageOverviewChartPoint[] => {
  const count = Math.max(1, Math.min(365, Math.round(days)));
  const byDay = new Map(rows.map(row => [row.day, row]));
  const end = new Date(now);
  const todayUtc = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  return Array.from({ length: count }, (_, index) => {
    const key = new Date(todayUtc - (count - 1 - index) * 86_400_000).toISOString().slice(0, 10);
    return byDay.get(key) ?? emptyDay(key);
  });
};

export const usageOverviewMetricValue = (
  point: UsageOverviewChartPoint,
  metric: UsageOverviewMetric,
): number => (metric === UsageOverviewMetric.Credits ? point.credits : point.totalTokens);

export const maxUsageOverviewMetric = (
  points: readonly UsageOverviewChartPoint[],
  metric: UsageOverviewMetric,
): number => points.reduce(
  (max, point) => Math.max(max, usageOverviewMetricValue(point, metric)),
  0,
);

export const formatUsageOverviewCompact = (value: number): string => {
  const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
  if (safe >= 1_000_000_000) return `${(safe / 1_000_000_000).toFixed(1).replace(/\.0$/u, '')}B`;
  if (safe >= 1_000_000) return `${(safe / 1_000_000).toFixed(1).replace(/\.0$/u, '')}M`;
  if (safe >= 1_000) return `${(safe / 1_000).toFixed(1).replace(/\.0$/u, '')}K`;
  return Math.round(safe).toLocaleString();
};

export const formatUsageOverviewCredits = (value: number): string => {
  const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
  return safe.toLocaleString(undefined, { maximumFractionDigits: 2 });
};

export const formatUsageOverviewShortDate = (day: string): string => (
  day.length >= 10 ? `${day.slice(5, 7)}/${day.slice(8, 10)}` : day
);

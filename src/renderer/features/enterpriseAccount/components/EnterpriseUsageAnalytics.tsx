import { ArrowPathIcon, ChartBarIcon } from '@heroicons/react/24/outline';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';

import type { EnterpriseUsageOverview } from '../../../../shared/enterpriseAccount/usageAnalytics';
import {
  SettingsCard,
  SettingsSection,
} from '../../../components/settings/SettingsLayout';
import { i18nService } from '../../../services/i18n';
import type { RootState } from '../../../store';
import { selectEnterpriseAccountContext } from '../selectors';
import {
  fillUsageOverviewDays,
  formatUsageOverviewCompact,
  formatUsageOverviewCredits,
  formatUsageOverviewShortDate,
  maxUsageOverviewMetric,
  USAGE_OVERVIEW_RANGE_DAYS,
  UsageOverviewMetric,
  usageOverviewMetricValue,
  type UsageOverviewRangeDays,
} from '../usageAnalyticsView';

const RANGE_LABEL_KEYS: Record<UsageOverviewRangeDays, string> = {
  7: 'enterpriseUsageRange7',
  30: 'enterpriseUsageRange30',
  90: 'enterpriseUsageRange90',
};

const DetailTab = {
  Models: 'models',
  Applications: 'applications',
  Recent: 'recent',
} as const;
type DetailTab = typeof DetailTab[keyof typeof DetailTab];

const isSuccessfulStatus = (status: string): boolean => {
  const normalized = status.toLowerCase();
  return normalized === 'completed' || normalized === 'streamed' || normalized === 'succeeded';
};

const formatPercent = (rate: number): string => `${Math.round(Math.max(0, rate) * 100)}%`;

const formatRecordTime = (value: string): string => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export function EnterpriseUsageAnalytics() {
  const context = useSelector((state: RootState) => selectEnterpriseAccountContext(state));
  const [rangeDays, setRangeDays] = useState<UsageOverviewRangeDays>(30);
  const [metric, setMetric] = useState<UsageOverviewMetric>(UsageOverviewMetric.Credits);
  const [detailTab, setDetailTab] = useState<DetailTab>(DetailTab.Models);
  const [overview, setOverview] = useState<EnterpriseUsageOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(0);

  const load = useCallback(async () => {
    if (!context) return;
    const currentRequest = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      const result = await window.electron.enterpriseAccount.getUsageOverview(rangeDays);
      if (currentRequest !== requestId.current) return;
      if (!result.success || !result.data) {
        console.warn('[EnterpriseUsageAnalytics] failed to load usage overview:', result.error);
        setOverview(null);
        setError(i18nService.t('enterpriseUsageLoadFailed'));
        return;
      }
      setOverview(result.data);
    } catch (caught) {
      if (currentRequest !== requestId.current) return;
      console.warn('[EnterpriseUsageAnalytics] failed to load usage overview:', caught);
      setOverview(null);
      setError(i18nService.t('enterpriseUsageLoadFailed'));
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  }, [context, rangeDays]);

  useEffect(() => {
    setOverview(null);
    setError('');
    void load();
  }, [context?.enterpriseId, context?.memberId, rangeDays, load]);

  useEffect(() => () => {
    requestId.current += 1;
  }, []);

  const series = useMemo(
    () => (overview ? fillUsageOverviewDays(overview.byDay, rangeDays) : []),
    [overview, rangeDays],
  );
  const seriesMax = useMemo(
    () => maxUsageOverviewMetric(series, metric),
    [metric, series],
  );

  if (!context) return null;

  const totals = overview?.totals;
  const models = overview?.byModel ?? [];
  const applications = overview?.byApplication ?? [];
  const recent = overview?.recent ?? [];
  const totalCredits = totals?.credits ?? 0;
  const totalTokens = totals?.totalTokens ?? 0;
  const empty = !totals || totals.requests === 0;
  const creditsDisplay = totalCredits >= 100_000
    ? formatUsageOverviewCompact(totalCredits)
    : formatUsageOverviewCredits(totalCredits);
  const firstDay = series[0]?.day;
  const middleDay = series[Math.floor(series.length / 2)]?.day;
  const lastDay = series[series.length - 1]?.day;
  const metricLabel = i18nService.t(
    metric === UsageOverviewMetric.Credits
      ? 'enterpriseUsageMetricCredits'
      : 'enterpriseUsageMetricTokens',
  );

  const statCards = totals ? [
    {
      label: i18nService.t('enterpriseUsageTotalCredits'),
      value: creditsDisplay,
      hint: i18nService.t('enterpriseUsageRequestsCount')
        .replace('{count}', totals.requests.toLocaleString()),
    },
    {
      label: i18nService.t('enterpriseUsageTotalTokens'),
      value: formatUsageOverviewCompact(totalTokens),
      hint: i18nService.t('enterpriseUsageTokenSummary')
        .replace('{input}', formatUsageOverviewCompact(totals.inputTokens))
        .replace('{output}', formatUsageOverviewCompact(totals.outputTokens)),
    },
    {
      label: i18nService.t('enterpriseUsageRequests'),
      value: totals.requests.toLocaleString(),
      hint: i18nService.t('enterpriseUsageRequestsRateSummary')
        .replace('{rate}', formatPercent(totals.successRate))
        .replace('{days}', totals.activeDays.toLocaleString()),
    },
  ] : [];

  const detailTabs: Array<{ id: DetailTab; label: string; count: number }> = [
    { id: DetailTab.Models, label: i18nService.t('enterpriseUsageTabModels'), count: models.length },
    { id: DetailTab.Applications, label: i18nService.t('enterpriseUsageTabApps'), count: applications.length },
    { id: DetailTab.Recent, label: i18nService.t('enterpriseUsageTabRecent'), count: recent.length },
  ];

  return (
    <SettingsSection
      title={i18nService.t('enterpriseUsageAnalyticsTitle')}
      description={i18nService.t('enterpriseUsageAnalyticsDesc')}
      icon={<ChartBarIcon />}
      action={(
        <div className="flex flex-wrap items-center justify-end gap-2">
          <div
            role="group"
            aria-label={i18nService.t('enterpriseUsageAnalyticsTitle')}
            className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-surface-raised p-0.5"
          >
            {USAGE_OVERVIEW_RANGE_DAYS.map(days => (
              <button
                key={days}
                type="button"
                aria-pressed={rangeDays === days}
                onClick={() => setRangeDays(days)}
                className={`h-7 rounded-md px-2 text-[11px] font-medium transition-colors ${
                  rangeDays === days
                    ? 'bg-surface text-foreground shadow-subtle'
                    : 'text-secondary hover:text-foreground'
                }`}
              >
                {i18nService.t(RANGE_LABEL_KEYS[days])}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            aria-label={i18nService.t('homeCreditsRefresh')}
            title={i18nService.t('homeCreditsRefresh')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-secondary transition-colors hover:bg-surface-raised hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ArrowPathIcon className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        </div>
      )}
    >
      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="shrink-0 text-xs font-medium underline-offset-2 hover:underline"
          >
            {i18nService.t('homeCreditsRefresh')}
          </button>
        </div>
      )}

      {loading && !overview ? (
        <div className="space-y-2.5" aria-hidden="true">
          <div className="grid gap-2.5 sm:grid-cols-3">
            {[0, 1, 2].map(index => (
              <div key={index} className="h-[88px] animate-pulse rounded-xl border border-border bg-surface p-4">
                <div className="h-3 w-16 rounded bg-surface-raised" />
                <div className="mt-3 h-6 w-20 rounded bg-surface-raised" />
                <div className="mt-2 h-2.5 w-28 rounded bg-surface-raised" />
              </div>
            ))}
          </div>
          <div className="h-[248px] animate-pulse rounded-xl border border-border bg-surface" />
          <div className="h-[210px] animate-pulse rounded-xl border border-border bg-surface" />
        </div>
      ) : overview && empty ? (
        <SettingsCard>
          <div className="flex flex-col items-center px-4 py-12 text-center">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface-raised text-secondary">
              <ChartBarIcon className="h-5 w-5" aria-hidden="true" />
            </span>
            <h5 className="mt-3 text-sm font-semibold text-foreground">
              {i18nService.t('enterpriseUsageEmptyTitle')}
            </h5>
            <p className="mt-1 max-w-md text-xs leading-5 text-secondary">
              {i18nService.t('enterpriseUsageEmptyDesc')}
            </p>
          </div>
        </SettingsCard>
      ) : overview && totals ? (
        <>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {statCards.map(card => (
              <div key={card.label} className="rounded-xl border border-border bg-surface p-4">
                <div className="text-xs font-medium text-secondary">{card.label}</div>
                <div className="mt-2.5 text-2xl font-semibold leading-none tracking-[-0.02em] text-foreground tabular-nums">
                  {card.value}
                </div>
                <div className="mt-2 truncate text-[11px] text-secondary">{card.hint}</div>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h5 className="text-sm font-semibold text-foreground">
                  {i18nService.t('enterpriseUsageTrendTitle')}
                </h5>
                <p className="mt-0.5 text-[11px] text-secondary">{metricLabel}</p>
              </div>
              <div className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-surface-raised p-0.5">
                {[
                  [UsageOverviewMetric.Credits, 'enterpriseUsageMetricCredits'],
                  [UsageOverviewMetric.Tokens, 'enterpriseUsageMetricTokens'],
                ].map(([value, labelKey]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={metric === value}
                    onClick={() => setMetric(value as UsageOverviewMetric)}
                    className={`h-7 rounded-md px-2.5 text-[11px] font-medium transition-colors ${
                      metric === value
                        ? 'bg-surface text-foreground shadow-subtle'
                        : 'text-secondary hover:text-foreground'
                    }`}
                  >
                    {i18nService.t(labelKey)}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4">
              <div className="flex items-center justify-between text-[11px] text-secondary">
                <span>{i18nService.t('enterpriseUsagePeakLabel')}</span>
                <span className="tabular-nums">
                  {metric === UsageOverviewMetric.Credits
                    ? i18nService.t('enterpriseUsageCreditsValue')
                      .replace('{value}', formatUsageOverviewCredits(seriesMax))
                    : i18nService.t('enterpriseUsageTokensValue')
                      .replace('{value}', formatUsageOverviewCompact(seriesMax))}
                </span>
              </div>
              <div
                role="img"
                aria-label={i18nService.t('enterpriseUsageTrendTitle')}
                className="mt-2 flex h-[168px] items-end gap-px rounded-lg bg-surface-raised/35 px-1 pb-1 pt-3"
              >
                {series.map(point => {
                  const value = usageOverviewMetricValue(point, metric);
                  const percent = seriesMax > 0 ? (value / seriesMax) * 100 : 0;
                  const valueLabel = metric === UsageOverviewMetric.Credits
                    ? i18nService.t('enterpriseUsageCreditsValue')
                      .replace('{value}', formatUsageOverviewCredits(value))
                    : i18nService.t('enterpriseUsageTokensValue')
                      .replace('{value}', formatUsageOverviewCompact(value));
                  return (
                    <div
                      key={point.day}
                      title={`${formatUsageOverviewShortDate(point.day)} · ${valueLabel}`}
                      className="group flex h-full min-w-0 flex-1 items-end"
                    >
                      <div
                        className={`w-full rounded-t-[2px] transition-colors ${
                          value > 0
                            ? 'bg-primary/70 group-hover:bg-primary'
                            : 'bg-transparent'
                        }`}
                        style={{ height: value > 0 ? `${Math.max(2, percent)}%` : '0%' }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="mt-1.5 flex justify-between text-[11px] text-secondary">
                <span>{firstDay ? formatUsageOverviewShortDate(firstDay) : ''}</span>
                <span>{middleDay ? formatUsageOverviewShortDate(middleDay) : ''}</span>
                <span>{lastDay ? formatUsageOverviewShortDate(lastDay) : ''}</span>
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-border bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div
                role="tablist"
                aria-label={i18nService.t('enterpriseUsageDetailTitle')}
                className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-surface-raised p-0.5"
              >
                {detailTabs.map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={detailTab === tab.id}
                    onClick={() => setDetailTab(tab.id)}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-medium transition-colors ${
                      detailTab === tab.id
                        ? 'bg-surface text-foreground shadow-subtle'
                        : 'text-secondary hover:text-foreground'
                    }`}
                  >
                    {tab.label}
                    {tab.count > 0 && (
                      <span className={`rounded-full px-1.5 text-[10px] ${
                        detailTab === tab.id ? 'bg-primary-muted text-primary' : 'bg-surface text-secondary'
                      }`}>
                        {tab.count}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-border">
              {detailTab === DetailTab.Models && (
                models.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-secondary">
                    {i18nService.t('enterpriseUsageNoModelUsage')}
                  </div>
                ) : models.slice(0, 5).map((model) => {
                  const basisTotal = totalCredits > 0 ? totalCredits : totalTokens;
                  const basisValue = totalCredits > 0 ? model.credits : model.totalTokens;
                  const share = basisTotal > 0
                    ? Math.max(0, Math.min(100, Math.round((basisValue / basisTotal) * 100)))
                    : 0;
                  return (
                    <div key={model.modelKey} className="px-4 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="min-w-0 truncate text-sm font-medium text-foreground">
                          {model.modelKey}
                        </span>
                        <span className="shrink-0 text-[11px] font-medium text-secondary">
                          {i18nService.t('enterpriseUsageShareValue')
                            .replace('{percent}', String(share))}
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-raised">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${share}%` }}
                        />
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-secondary">
                        <span>
                          {i18nService.t('enterpriseUsageTokensValue')
                            .replace('{value}', formatUsageOverviewCompact(model.totalTokens))}
                        </span>
                        <span>
                          {i18nService.t('enterpriseUsageRequestsCount')
                            .replace('{count}', model.requests.toLocaleString())}
                          {' · '}
                          {i18nService.t('enterpriseUsageCreditsValue')
                            .replace('{value}', formatUsageOverviewCredits(model.credits))}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}

              {detailTab === DetailTab.Applications && (
                applications.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-secondary">—</div>
                ) : applications.slice(0, 6).map(application => (
                  <div key={application.application} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-foreground">
                        {application.application}
                      </div>
                      <div className="mt-0.5 text-[11px] text-secondary">
                        {i18nService.t('enterpriseUsageRequestsCount')
                          .replace('{count}', application.requests.toLocaleString())}
                      </div>
                    </div>
                    <div className="shrink-0 text-right text-[11px] text-secondary">
                      <div>
                        {i18nService.t('enterpriseUsageCreditsValue')
                          .replace('{value}', formatUsageOverviewCredits(application.credits))}
                      </div>
                      <div className="mt-0.5">
                        {i18nService.t('enterpriseUsageTokensValue')
                          .replace('{value}', formatUsageOverviewCompact(application.totalTokens))}
                      </div>
                    </div>
                  </div>
                ))
              )}

              {detailTab === DetailTab.Recent && (
                recent.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-secondary">—</div>
                ) : recent.slice(0, 8).map((row) => {
                  const success = isSuccessfulStatus(row.status);
                  return (
                    <div key={row.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium text-foreground">
                          {row.modelKey}
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-secondary">
                          {formatRecordTime(row.createdAt)} · {row.application}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="hidden text-[11px] text-secondary sm:inline">
                          {i18nService.t('enterpriseUsageRecentSummary')
                            .replace('{tokens}', formatUsageOverviewCompact(row.totalTokens))
                            .replace('{credits}', formatUsageOverviewCredits(row.credits))}
                        </span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          success
                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'bg-red-500/10 text-red-700 dark:text-red-300'
                        }`}>
                          {i18nService.t(success ? 'enterpriseUsageStatusSuccess' : 'enterpriseUsageStatusFailed')}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </>
      ) : null}
    </SettingsSection>
  );
}

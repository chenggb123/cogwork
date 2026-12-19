import { ArrowPathIcon, ChartBarIcon } from '@heroicons/react/24/outline';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';

import type {
  QuotaGovernanceBalance,
  QuotaGovernanceRequestRecord,
  QuotaGovernanceSummary,
} from '../../../../shared/enterpriseAccount/quotaGovernance';
import {
  SETTINGS_ACTION_BUTTON_CLASS,
  SETTINGS_PRIMARY_BUTTON_CLASS,
  SettingsCard,
  SettingsItem,
  SettingsSection,
  SettingsStatusBadge,
  SettingsStatusTone,
} from '../../../components/settings/SettingsLayout';
import { i18nService } from '../../../services/i18n';
import type { RootState } from '../../../store';
import { selectEnterpriseAccountContext } from '../selectors';

const MICROS_PER_CREDIT = 1_000_000;

const formatCredits = (micros: number): string => (
  (micros / MICROS_PER_CREDIT).toLocaleString(undefined, { maximumFractionDigits: 2 })
);

const formatResetTime = (value: string | null): string => (
  value ? new Date(value).toLocaleString() : ''
);

const periodLabelKey = (period: QuotaGovernanceBalance['period']): string => {
  if (period === 'week') return 'enterpriseQuotaWeek';
  if (period === 'month') return 'enterpriseQuotaMonth';
  return 'enterpriseQuotaLegacy';
};

const scopeLabelKey = (scopeType: QuotaGovernanceBalance['scopeType']): string => {
  if (scopeType === 'department') return 'enterpriseQuotaDepartmentTarget';
  if (scopeType === 'organization') return 'enterpriseQuotaOrganizationTarget';
  return 'enterpriseQuotaPersonal';
};

const requestTargetLabelKey = (targetType: QuotaGovernanceRequestRecord['targetType']): string => {
  if (targetType === 'department_budget') return 'enterpriseQuotaDepartmentTarget';
  if (targetType === 'organization_budget') return 'enterpriseQuotaOrganizationTarget';
  return 'enterpriseQuotaPersonalTarget';
};

const requestStatus = (status: QuotaGovernanceRequestRecord['status']): {
  labelKey: string;
  className: string;
} => {
  if (status === 'approved') {
    return {
      labelKey: 'enterpriseQuotaApproved',
      className: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    };
  }
  if (status === 'rejected') {
    return {
      labelKey: 'enterpriseQuotaRejected',
      className: 'bg-red-500/10 text-red-700 dark:text-red-300',
    };
  }
  return {
    labelKey: 'enterpriseQuotaPending',
    className: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  };
};

const progressPercent = (row: QuotaGovernanceBalance): number => {
  const total = Math.max(0, row.limitMicros + row.grantMicros);
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((row.usedMicros / total) * 100)));
};

const BalanceCard: React.FC<{
  row: QuotaGovernanceBalance;
  compact?: boolean;
}> = ({ row, compact = false }) => {
  const total = Math.max(0, row.limitMicros + row.grantMicros);
  const percent = progressPercent(row);
  const resetTime = formatResetTime(row.resetsAt);
  return (
    <div className={`rounded-xl border border-border bg-surface ${compact ? 'px-4 py-3' : 'p-4'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-medium text-secondary">
            {i18nService.t(scopeLabelKey(row.scopeType))}
          </div>
          <div className={`${compact ? 'mt-1 text-base' : 'mt-1.5 text-2xl'} font-semibold leading-none tracking-[-0.02em] text-foreground tabular-nums`}>
            {formatCredits(row.remainingMicros)}
            <span className={`ml-1.5 font-normal text-secondary ${compact ? 'text-[11px]' : 'text-xs'}`}>
              {i18nService.t('enterpriseQuotaCreditsUnit')}
            </span>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-primary-muted px-2 py-0.5 text-[11px] font-medium text-primary">
          {i18nService.t(periodLabelKey(row.period))}
        </span>
      </div>

      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-surface-raised">
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-300"
          style={{ width: `${percent}%` }}
        />
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-secondary">
        <span>
          {i18nService.t('enterpriseQuotaUsedValue')
            .replace('{used}', formatCredits(row.usedMicros))
            .replace('{limit}', formatCredits(total))}
        </span>
        {resetTime ? (
          <span>{i18nService.t('enterpriseQuotaReset').replace('{time}', resetTime)}</span>
        ) : null}
      </div>
    </div>
  );
};

export function EnterpriseQuotaSettings() {
  const context = useSelector((state: RootState) => selectEnterpriseAccountContext(state));
  const [summary, setSummary] = useState<QuotaGovernanceSummary | null>(null);
  const [requests, setRequests] = useState<QuotaGovernanceRequestRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [period, setPeriod] = useState<'week' | 'month'>('month');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const requestFormRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    if (!context) return;
    setLoading(true);
    setError('');
    try {
      const [summaryResult, requestsResult] = await Promise.all([
        window.electron.enterpriseAccount.getQuotaGovernanceSummary(),
        window.electron.enterpriseAccount.getQuotaGovernanceRequests(),
      ]);
      if (!summaryResult.success) throw new Error(summaryResult.error || 'quota summary failed');
      setSummary(summaryResult.data ?? null);
      setRequests(requestsResult.success ? requestsResult.data ?? [] : []);
    } catch (caught) {
      console.warn('[EnterpriseQuotaSettings] failed to load quota:', caught);
      setError(i18nService.t('enterpriseQuotaLoadFailed'));
    } finally {
      setLoading(false);
    }
  }, [context]);

  useEffect(() => {
    setSummary(null);
    setRequests([]);
    setNotice('');
    setError('');
    setFormOpen(false);
    void refresh();
  }, [context?.enterpriseId, context?.memberId, refresh]);

  useEffect(() => {
    if (!formOpen) return;
    const frame = window.requestAnimationFrame(() => {
      requestFormRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [error, formOpen]);

  if (!context) return null;

  const openRequestForm = () => {
    setPeriod('month');
    setAmount('');
    setReason('');
    setIdempotencyKey(crypto.randomUUID());
    setNotice('');
    setError('');
    setFormOpen(true);
  };

  const submitRequest = async () => {
    const credits = Number(amount);
    if (!Number.isFinite(credits) || credits <= 0 || !reason.trim()) {
      setError(i18nService.t('enterpriseQuotaRequestInvalid'));
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const result = await window.electron.enterpriseAccount.submitQuotaGovernanceRequest({
        targetType: 'personal',
        period,
        requestedCreditsMicros: Math.round(credits * MICROS_PER_CREDIT),
        reason: reason.trim(),
        idempotencyKey,
      });
      if (!result.success) {
        setError(result.error || i18nService.t('enterpriseQuotaSubmitFailed'));
        return;
      }
      setFormOpen(false);
      setNotice(i18nService.t('enterpriseQuotaSubmitSuccess'));
      await refresh();
    } finally {
      setSubmitting(false);
    }
  };

  const personal = summary?.personal ?? [];
  const sharedBudgets = summary?.sharedBudgets ?? [];

  return (
    <SettingsSection
      title={i18nService.t('enterpriseQuotaAllowanceTitle')}
      description={i18nService.t('enterpriseQuotaSectionDesc')}
      icon={<ChartBarIcon />}
      action={(
        <div className="flex items-center gap-2">
          <SettingsStatusBadge
            tone={summary?.unlimited ? SettingsStatusTone.Success : SettingsStatusTone.Progress}
            label={loading
              ? i18nService.t('enterpriseQuotaLoading')
              : summary?.unlimited
                ? i18nService.t('enterpriseQuotaUnlimited')
                : i18nService.t('enterpriseQuotaConfigured')}
          />
          <button
            type="button"
            onClick={() => void refresh()}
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
        <div role="alert" className="rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {loading && !summary ? (
        <div className="grid gap-2.5 sm:grid-cols-2" aria-hidden="true">
          {[0, 1].map(index => (
            <div key={index} className="h-[132px] animate-pulse rounded-xl border border-border bg-surface p-4">
              <div className="h-3 w-20 rounded bg-surface-raised" />
              <div className="mt-4 h-6 w-28 rounded bg-surface-raised" />
              <div className="mt-6 h-1.5 w-full rounded-full bg-surface-raised" />
            </div>
          ))}
        </div>
      ) : summary?.unlimited ? (
        <SettingsCard>
          <SettingsItem
            title={i18nService.t('enterpriseQuotaUnlimitedTitle')}
            description={i18nService.t('enterpriseQuotaUnlimitedDesc')}
          />
        </SettingsCard>
      ) : personal.length > 0 ? (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h5 className="text-xs font-semibold text-foreground">
              {i18nService.t('enterpriseQuotaPersonal')}
            </h5>
            <span className="text-[11px] text-secondary">
              {i18nService.t('enterpriseQuotaPersonalView')}
            </span>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {personal.map((row, index) => (
              <BalanceCard
                key={`${row.scopeType}:${row.scopeId}:${row.period}:${index}`}
                row={row}
              />
            ))}
          </div>
        </div>
      ) : summary ? (
        <SettingsCard>
          <SettingsItem
            title={i18nService.t('enterpriseQuotaUnlimitedTitle')}
            description={i18nService.t('enterpriseQuotaUnlimitedDesc')}
          />
        </SettingsCard>
      ) : null}

      {sharedBudgets.length > 0 && (
        <div className="space-y-2.5">
          <div className="px-1">
            <h5 className="text-xs font-semibold text-foreground">
              {i18nService.t('enterpriseQuotaShared')}
            </h5>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {sharedBudgets.map((row, index) => (
              <BalanceCard
                key={`${row.scopeType}:${row.scopeId}:${row.period}:${index}`}
                row={row}
                compact
              />
            ))}
          </div>
        </div>
      )}

      <SettingsCard>
        <SettingsItem
          title={i18nService.t('enterpriseQuotaRequest')}
          description={i18nService.t('enterpriseQuotaRequestDesc')}
          control={(
            <button
              type="button"
              className={SETTINGS_PRIMARY_BUTTON_CLASS}
              onClick={openRequestForm}
            >
              {i18nService.t('enterpriseQuotaRequest')}
            </button>
          )}
        />
        {formOpen && (
          <div ref={requestFormRef} className="space-y-3 px-4 py-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-medium text-secondary">
                {i18nService.t('enterpriseQuotaRequestTarget')}
                <div className="mt-1 flex h-9 items-center rounded-lg border border-border bg-surface-raised px-3 text-sm text-foreground">
                  {i18nService.t('enterpriseQuotaPersonalTarget')}
                </div>
              </label>
              <label className="block text-xs font-medium text-secondary">
                {i18nService.t('enterpriseQuotaPeriod')}
                <select
                  className="mt-1 h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                  value={period}
                  onChange={event => setPeriod(event.target.value as 'week' | 'month')}
                >
                  <option value="month">{i18nService.t('enterpriseQuotaMonth')}</option>
                  <option value="week">{i18nService.t('enterpriseQuotaWeek')}</option>
                </select>
              </label>
            </div>
            <label className="block text-xs font-medium text-secondary">
              {i18nService.t('enterpriseQuotaAmount')}
              <input
                type="number"
                min="0.01"
                step="0.01"
                className="mt-1 h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                value={amount}
                onChange={event => setAmount(event.target.value)}
              />
            </label>
            <label className="block text-xs font-medium text-secondary">
              {i18nService.t('enterpriseQuotaReason')}
              <textarea
                rows={3}
                maxLength={500}
                placeholder={i18nService.t('enterpriseQuotaReasonPlaceholder')}
                className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground placeholder-secondary focus:outline-none focus:ring-2 focus:ring-primary"
                value={reason}
                onChange={event => setReason(event.target.value)}
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className={SETTINGS_ACTION_BUTTON_CLASS}
                disabled={submitting}
                onClick={() => setFormOpen(false)}
              >
                {i18nService.t('cancel')}
              </button>
              <button
                type="button"
                className={SETTINGS_PRIMARY_BUTTON_CLASS}
                disabled={submitting}
                onClick={() => void submitRequest()}
              >
                {submitting
                  ? i18nService.t('enterpriseQuotaSubmitting')
                  : i18nService.t('enterpriseQuotaSubmit')}
              </button>
            </div>
          </div>
        )}
      </SettingsCard>

      {requests.length > 0 && (
        <SettingsCard>
          <div className="px-4 py-3 text-sm font-medium text-foreground">
            {i18nService.t('enterpriseQuotaHistory')}
          </div>
          {requests.slice(0, 10).map((request) => {
            const status = requestStatus(request.status);
            const target = i18nService.t(requestTargetLabelKey(request.targetType));
            const periodLabel = request.period === 'week'
              ? i18nService.t('enterpriseQuotaWeek')
              : i18nService.t('enterpriseQuotaMonth');
            const decidedCredits = request.decidedCreditsMicros ?? 0;
            return (
              <div key={request.id} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-foreground">
                      {i18nService.t('enterpriseQuotaPlus')}
                      {formatCredits(request.requestedCreditsMicros)}
                      {' '}
                      {i18nService.t('enterpriseQuotaCreditsUnit')}
                    </span>
                    <span className="rounded-md bg-primary-muted px-2 py-0.5 text-[11px] font-medium text-primary">
                      {target} · {periodLabel}
                    </span>
                    {request.status === 'approved' && decidedCredits > 0 && (
                      <span className="text-[11px] text-secondary">
                        {i18nService.t('enterpriseQuotaApprovedAmount')
                          .replace('{amount}', formatCredits(decidedCredits))}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs leading-5 text-secondary">
                    {request.reason}
                  </p>
                  {request.decidedReason && (
                    <p className="mt-1 text-xs leading-5 text-secondary">
                      {i18nService.t('enterpriseQuotaDecisionReason')
                        .replace('{reason}', request.decidedReason)}
                    </p>
                  )}
                </div>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${status.className}`}>
                  {i18nService.t(status.labelKey)}
                </span>
              </div>
            );
          })}
        </SettingsCard>
      )}
    </SettingsSection>
  );
}

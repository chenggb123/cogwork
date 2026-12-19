export type QuotaGovernanceTarget = 'personal' | 'department_budget' | 'organization_budget';
export type QuotaGovernancePeriod = 'week' | 'month';

export interface QuotaGovernanceBalance {
  scopeType: 'personal' | 'organization' | 'department';
  scopeId: string;
  period: 'week' | 'month' | 'legacy';
  limitMicros: number;
  usedMicros: number;
  grantMicros: number;
  remainingMicros: number;
  resetsAt: string | null;
}

export interface QuotaGovernanceSummary {
  mode: 'legacy' | 'v2';
  unlimited: boolean;
  personal: QuotaGovernanceBalance[];
  sharedBudgets: QuotaGovernanceBalance[];
}

export interface QuotaGovernanceRequestInput {
  targetType: QuotaGovernanceTarget;
  period: QuotaGovernancePeriod;
  requestedCreditsMicros: number;
  reason: string;
  idempotencyKey: string;
}

export interface QuotaGovernanceRequestRecord {
  id: string;
  status: 'pending' | 'approved' | 'rejected';
  targetType: QuotaGovernanceTarget;
  targetId: string;
  period: QuotaGovernancePeriod;
  requestedCreditsMicros: number;
  decidedCreditsMicros: number | null;
  reason: string;
  decidedReason: string;
  grantId: string | null;
  createdAt: string;
}

export interface QuotaGovernanceApiResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

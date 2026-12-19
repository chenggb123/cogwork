export interface EnterpriseUsageOverviewTotals {
  requests: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  credits: number;
  successful: number;
  failed: number;
  successRate: number;
  avgLatencyMs: number | null;
  sessions: number;
  activeDays: number;
}

export interface EnterpriseUsageOverviewDay {
  day: string;
  requests: number;
  credits: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  failed: number;
}

export interface EnterpriseUsageOverviewModel {
  modelKey: string;
  requests: number;
  credits: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  failed: number;
  successRate: number;
}

export interface EnterpriseUsageOverviewApplication {
  application: string;
  requests: number;
  credits: number;
  totalTokens: number;
  failed: number;
}

export interface EnterpriseUsageOverviewRecent {
  id: string;
  createdAt: string;
  modelKey: string;
  credits: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  status: string;
  application: string;
  sessionId: string | null;
}

export interface EnterpriseUsageOverview {
  windowDays: number;
  generatedAt: string;
  totals: EnterpriseUsageOverviewTotals;
  byDay: EnterpriseUsageOverviewDay[];
  byModel: EnterpriseUsageOverviewModel[];
  byApplication: EnterpriseUsageOverviewApplication[];
  recent: EnterpriseUsageOverviewRecent[];
}

export interface EnterpriseUsageOverviewResult {
  success: boolean;
  data?: EnterpriseUsageOverview;
  error?: string;
}

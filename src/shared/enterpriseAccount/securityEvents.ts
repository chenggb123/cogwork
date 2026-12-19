export const EnterpriseClientSecurityEventCategory = {
  SensitiveData: 'sensitive_data',
  Sandbox: 'sandbox',
  Runtime: 'runtime',
  Deletion: 'deletion',
  Skill: 'skill',
} as const;
export type EnterpriseClientSecurityEventCategory = (
  typeof EnterpriseClientSecurityEventCategory
)[keyof typeof EnterpriseClientSecurityEventCategory];

export const EnterpriseClientSecurityEventAction = {
  Allow: 'allow',
  Redact: 'redact',
  Ask: 'ask',
  Deny: 'deny',
} as const;
export type EnterpriseClientSecurityEventAction = (
  typeof EnterpriseClientSecurityEventAction
)[keyof typeof EnterpriseClientSecurityEventAction];

export interface EnterpriseClientSecurityEventInput {
  category: EnterpriseClientSecurityEventCategory;
  action: EnterpriseClientSecurityEventAction;
  surface: string;
  policyName?: string | null;
  summary: string;
  ruleNames?: string[];
  occurrenceCount?: number;
  occurredAt?: string;
}

export interface EnterpriseClientSecurityEventPayload {
  id: string;
  deviceId: string | null;
  category: EnterpriseClientSecurityEventCategory;
  action: EnterpriseClientSecurityEventAction;
  surface: string;
  policyName: string | null;
  summary: string;
  ruleNames: string[];
  occurrenceCount: number;
  occurredAt: string;
}

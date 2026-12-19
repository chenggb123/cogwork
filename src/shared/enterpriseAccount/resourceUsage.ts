export const EnterpriseResourceUsageKind = {
  Skill: 'skill',
  Expert: 'expert',
  Kit: 'kit',
  Connector: 'connector',
} as const;
export type EnterpriseResourceUsageKind = (
  typeof EnterpriseResourceUsageKind
)[keyof typeof EnterpriseResourceUsageKind];

export const EnterpriseResourceUsageAction = {
  Install: 'install',
  Invoke: 'invoke',
} as const;
export type EnterpriseResourceUsageAction = (
  typeof EnterpriseResourceUsageAction
)[keyof typeof EnterpriseResourceUsageAction];

export interface EnterpriseResourceUsageEventInput {
  resourceKind: EnterpriseResourceUsageKind;
  resourceId: string;
  action: EnterpriseResourceUsageAction;
  occurredAt?: string;
}

export interface EnterpriseResourceUsageEventPayload {
  id: string;
  deviceId: string | null;
  resourceKind: EnterpriseResourceUsageKind;
  resourceId: string;
  action: EnterpriseResourceUsageAction;
  occurredAt: string;
}

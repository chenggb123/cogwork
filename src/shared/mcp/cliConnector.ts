export const WECOM_CONNECTOR_ID = 'connector-wecom';
export const BAIDU_DRIVE_CONNECTOR_ID = 'baidu-drive';
export const cliConnectorIds = [
  WECOM_CONNECTOR_ID,
  'connector-feishu',
  'connector-dingtalk',
  BAIDU_DRIVE_CONNECTOR_ID,
] as const;
export type CliConnectorId = typeof cliConnectorIds[number];

export const CliConnectStage = {
  Preparing: 0,
  Downloading: 1,
  Installing: 2,
  Authorizing: 3,
  Finishing: 4,
} as const;
export type CliConnectStage = typeof CliConnectStage[keyof typeof CliConnectStage];

export interface CliConnectProgress {
  id: CliConnectorId;
  stage: CliConnectStage;
}

export function isCliConnectorId(id: unknown): id is CliConnectorId {
  return cliConnectorIds.some(supported => supported === id);
}

/** Baidu Drive uses an in-chat guided login instead of a native CLI login. */
export function isGuidedCliConnectorId(id: unknown): boolean {
  return id === BAIDU_DRIVE_CONNECTOR_ID;
}

export interface WecomRecoveryTask {
  sessionId: string;
  failureId: string;
}

export interface WecomRecoveryState {
  expired: boolean;
  tasks: WecomRecoveryTask[];
}

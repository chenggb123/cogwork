import { cliConnectorIds } from './cliConnector';

/**
 * Bundled connector-backed skills. They are connection descriptors rather than
 * user-facing skills: their connection state belongs to the connector manager,
 * while the bundled skill instructions always stay enabled.
 */
export const connectorSkillIds = [
  ...cliConnectorIds,
  'connector-github',
  'pkulaw',
] as const;

export type ConnectorSkillId = typeof connectorSkillIds[number];

const connectorSkillIdSet = new Set<string>(connectorSkillIds);

export function isConnectorSkillId(id: unknown): id is ConnectorSkillId {
  return typeof id === 'string' && connectorSkillIdSet.has(id);
}

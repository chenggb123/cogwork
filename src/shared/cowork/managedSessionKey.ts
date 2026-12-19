import { AgentId } from '../agent/constants';

const LOBSTERAI_SESSION_PREFIX = 'lobsterai:';

export interface ManagedSessionKey {
  agentId: string | null;
  sessionId: string;
}

/** Product conversation key used by desktop services for account and task attribution. */
export function buildManagedSessionKey(sessionId: string, agentId: string = AgentId.Main): string {
  return `agent:${agentId.trim() || AgentId.Main}:lobsterai:${sessionId.trim()}`;
}

export function parseManagedSessionKey(
  sessionKey: string | undefined | null,
): ManagedSessionKey | null {
  const raw = (sessionKey ?? '').trim();
  if (!raw) return null;

  if (raw.startsWith(LOBSTERAI_SESSION_PREFIX)) {
    const sessionId = raw.slice(LOBSTERAI_SESSION_PREFIX.length).trim();
    return sessionId ? { agentId: null, sessionId } : null;
  }

  if (!raw.startsWith('agent:')) {
    return null;
  }

  const parts = raw.split(':');
  if (parts.length < 4 || parts[0] !== 'agent' || parts[2] !== 'lobsterai') {
    return null;
  }

  const agentId = parts[1]?.trim();
  const sessionId = parts.slice(3).join(':').trim();
  if (!agentId || !sessionId) {
    return null;
  }

  return { agentId, sessionId };
}

export function isManagedSessionKey(sessionKey: string | undefined | null): boolean {
  return parseManagedSessionKey(sessionKey) !== null;
}

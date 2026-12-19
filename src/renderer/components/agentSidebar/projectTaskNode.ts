import type { CoworkSessionStatus } from '@shared/cowork/constants';
import type { ProjectRecord, ProjectSessionSummary } from '@shared/projects/types';

import type { CoworkSessionSummary } from '../../types/cowork';
import type { AgentSidebarTaskNode } from './types';
import { toAgentSidebarTaskNode } from './useAgentSidebarState';

export const mergeProjectSessionWithLive = (
  projectSession: ProjectSessionSummary,
  liveSession: CoworkSessionSummary | undefined,
  project: Pick<ProjectRecord, 'workingDirectory'>,
  fallbackAgentId: string,
): CoworkSessionSummary => {
  if (!liveSession) {
    return {
      id: projectSession.id,
      title: projectSession.title,
      scheduledTaskId: projectSession.scheduledTaskId,
      status: projectSession.status,
      pinned: projectSession.projectPinned ?? false,
      pinOrder: projectSession.projectPinOrder ?? null,
      createdAt: projectSession.createdAt,
      updatedAt: projectSession.updatedAt,
      agentId: fallbackAgentId,
      cwd: project.workingDirectory,
    };
  }

  return {
    ...liveSession,
    id: projectSession.id,
    title: liveSession.title.trim() || projectSession.title,
    scheduledTaskId: liveSession.scheduledTaskId ?? projectSession.scheduledTaskId,
    status: liveSession.status,
    pinned: projectSession.projectPinned ?? false,
    pinOrder: projectSession.projectPinOrder ?? null,
    cwd: liveSession.cwd?.trim() || project.workingDirectory,
    agentId: liveSession.agentId?.trim() || fallbackAgentId,
    createdAt: liveSession.createdAt || projectSession.createdAt,
    updatedAt: Math.max(liveSession.updatedAt, projectSession.updatedAt),
  };
};

export const buildProjectTaskNode = (
  projectSession: ProjectSessionSummary,
  liveSession: CoworkSessionSummary | undefined,
  project: Pick<ProjectRecord, 'workingDirectory'>,
  fallbackAgentId: string,
  currentSessionId: string | null,
  completedUnreadSessionIds: Set<string>,
  pendingPermissionSessionIds: Set<string>,
): AgentSidebarTaskNode => toAgentSidebarTaskNode(
  mergeProjectSessionWithLive(projectSession, liveSession, project, fallbackAgentId),
  currentSessionId,
  completedUnreadSessionIds,
  pendingPermissionSessionIds,
);

export const applyProjectSessionStatus = (
  projectSessions: Record<string, ProjectSessionSummary[]>,
  sessionId: string,
  status: CoworkSessionStatus,
  now = Date.now(),
): Record<string, ProjectSessionSummary[]> => {
  let changed = false;
  const next: Record<string, ProjectSessionSummary[]> = {};

  for (const [projectId, sessions] of Object.entries(projectSessions)) {
    if (!sessions.some(session => session.id === sessionId && session.status !== status)) {
      next[projectId] = sessions;
      continue;
    }
    changed = true;
    next[projectId] = sessions.map(session => (
      session.id === sessionId && session.status !== status
        ? { ...session, status, updatedAt: now }
        : session
    ));
  }

  return changed ? next : projectSessions;
};

export const WORKSPACE_SESSION_PREVIEW_LIMIT = 5;

export const getWorkspaceSessionPreview = (
  sessions: readonly ProjectSessionSummary[],
  expanded: boolean,
  currentSessionId: string | null,
): {
  visibleSessions: ProjectSessionSummary[];
  showAll: boolean;
  remainingCount: number;
  canToggle: boolean;
} => {
  const currentSessionIndex = currentSessionId
    ? sessions.findIndex(session => session.id === currentSessionId)
    : -1;
  const currentSessionHidden = currentSessionIndex >= WORKSPACE_SESSION_PREVIEW_LIMIT;
  const showAll = expanded || currentSessionHidden;
  const visibleSessions = showAll
    ? [...sessions]
    : sessions.slice(0, WORKSPACE_SESSION_PREVIEW_LIMIT);
  return {
    visibleSessions,
    showAll,
    remainingCount: Math.max(0, sessions.length - WORKSPACE_SESSION_PREVIEW_LIMIT),
    canToggle: !currentSessionHidden && sessions.length > WORKSPACE_SESSION_PREVIEW_LIMIT,
  };
};

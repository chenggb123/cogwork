import { CoworkSessionStatusValue } from '@shared/cowork/constants';
import type { ProjectSessionSummary } from '@shared/projects/types';
import { describe, expect, test } from 'vitest';

import type { CoworkSessionSummary } from '../../types/cowork';
import { AgentSidebarIndicator } from './constants';
import {
  applyProjectSessionStatus,
  buildProjectTaskNode,
  getWorkspaceSessionPreview,
} from './projectTaskNode';
import { toAgentSidebarTaskNode } from './useAgentSidebarState';

const project = { workingDirectory: 'C:\\Users\\cheng\\cogwork\\workspaces\\demo' };

const projectSession = (overrides: Partial<ProjectSessionSummary> = {}): ProjectSessionSummary => ({
  id: 'session-1',
  title: 'Workspace task',
  scheduledTaskId: null,
  status: CoworkSessionStatusValue.Running,
  pinned: false,
  createdAt: 100,
  updatedAt: 200,
  ...overrides,
});

const liveSession = (overrides: Partial<CoworkSessionSummary> = {}): CoworkSessionSummary => ({
  id: 'session-1',
  title: 'Workspace task',
  scheduledTaskId: null,
  status: CoworkSessionStatusValue.Running,
  pinned: false,
  pinOrder: null,
  cwd: project.workingDirectory,
  agentId: 'main',
  imPlatform: null,
  source: null,
  parentSessionId: null,
  parentSessionTitle: null,
  forkGitBranch: null,
  createdAt: 100,
  updatedAt: 200,
  ...overrides,
});

describe('buildProjectTaskNode', () => {
  test('uses the same indicator derivation as the recent conversation list', () => {
    const live = liveSession({
      status: CoworkSessionStatusValue.Running,
      updatedAt: 300,
    });
    const unread = new Set<string>(['session-1']);
    const pending = new Set<string>();

    const workspaceTask = buildProjectTaskNode(
      projectSession({ status: CoworkSessionStatusValue.Idle, updatedAt: 200 }),
      live,
      project,
      'main',
      null,
      unread,
      pending,
    );
    const recentTask = toAgentSidebarTaskNode(live, null, unread, pending);

    expect(workspaceTask).toEqual(recentTask);
    expect(workspaceTask.indicator).toBe(AgentSidebarIndicator.CompletedUnread);
  });

  test('clears the running indicator when live status becomes completed and read', () => {
    const task = buildProjectTaskNode(
      projectSession({ status: CoworkSessionStatusValue.Running }),
      liveSession({ status: CoworkSessionStatusValue.Completed }),
      project,
      'main',
      null,
      new Set(),
      new Set(),
    );

    expect(task.status).toBe(CoworkSessionStatusValue.Completed);
    expect(task.indicator).toBe(AgentSidebarIndicator.None);
  });

  test('shows the running indicator live even when the workspace snapshot is stale', () => {
    const task = buildProjectTaskNode(
      projectSession({ status: CoworkSessionStatusValue.Idle, updatedAt: 100 }),
      liveSession({ status: CoworkSessionStatusValue.Running, updatedAt: 500 }),
      project,
      'main',
      null,
      new Set(),
      new Set(),
    );

    expect(task.status).toBe(CoworkSessionStatusValue.Running);
    expect(task.indicator).toBe(AgentSidebarIndicator.Running);
    expect(task.updatedAt).toBe(500);
  });

  test('keeps pending permission above unread and running states', () => {
    const task = buildProjectTaskNode(
      projectSession(),
      liveSession({ status: CoworkSessionStatusValue.Running }),
      project,
      'main',
      null,
      new Set(['session-1']),
      new Set(['session-1']),
    );

    expect(task.indicator).toBe(AgentSidebarIndicator.PendingPermission);
  });

  test('marks the row selected when it matches the active conversation', () => {
    const task = buildProjectTaskNode(
      projectSession(),
      liveSession(),
      project,
      'main',
      'session-1',
      new Set(),
      new Set(),
    );

    expect(task.isSelected).toBe(true);
  });

  test('keeps project pinning separate from global conversation pinning', () => {
    const fromGlobalPin = buildProjectTaskNode(
      projectSession({ projectPinned: false, projectPinOrder: null }),
      liveSession({ pinned: true, pinOrder: 1234 }),
      project,
      'main',
      null,
      new Set(),
      new Set(),
    );
    const fromProjectPin = buildProjectTaskNode(
      projectSession({ projectPinned: true, projectPinOrder: 5678 }),
      liveSession({ pinned: false, pinOrder: null }),
      project,
      'main',
      null,
      new Set(),
      new Set(),
    );

    expect(fromGlobalPin.pinned).toBe(false);
    expect(fromGlobalPin.pinOrder).toBeNull();
    expect(fromProjectPin.pinned).toBe(true);
    expect(fromProjectPin.pinOrder).toBe(5678);
  });
});

describe('applyProjectSessionStatus', () => {
  test('patches the status snapshot for every workspace that contains the session', () => {
    const current = {
      alpha: [projectSession({ status: CoworkSessionStatusValue.Running })],
      beta: [projectSession({ id: 'other', status: CoworkSessionStatusValue.Idle })],
    };

    const next = applyProjectSessionStatus(
      current,
      'session-1',
      CoworkSessionStatusValue.Completed,
      999,
    );

    expect(next).not.toBe(current);
    expect(next.alpha?.[0]).toMatchObject({
      status: CoworkSessionStatusValue.Completed,
      updatedAt: 999,
    });
    expect(next.beta).toBe(current.beta);
  });

  test('returns the same reference when the status is unchanged', () => {
    const current = {
      alpha: [projectSession({ status: CoworkSessionStatusValue.Idle })],
    };

    expect(applyProjectSessionStatus(
      current,
      'session-1',
      CoworkSessionStatusValue.Idle,
    )).toBe(current);
  });
});

describe('getWorkspaceSessionPreview', () => {
  const sessions = Array.from({ length: 8 }, (_, index) => (
    projectSession({ id: `session-${index}`, updatedAt: 800 - index })
  ));

  test('shows the first five conversations with an expand-more count', () => {
    const preview = getWorkspaceSessionPreview(sessions, false, null);

    expect(preview.visibleSessions.map(session => session.id)).toEqual([
      'session-0',
      'session-1',
      'session-2',
      'session-3',
      'session-4',
    ]);
    expect(preview.remainingCount).toBe(3);
    expect(preview.canToggle).toBe(true);
    expect(preview.showAll).toBe(false);
  });

  test('shows all conversations after expansion and allows collapsing', () => {
    const preview = getWorkspaceSessionPreview(sessions, true, null);

    expect(preview.visibleSessions).toHaveLength(8);
    expect(preview.canToggle).toBe(true);
    expect(preview.showAll).toBe(true);
  });

  test('reveals a hidden active conversation without showing a collapse toggle', () => {
    const preview = getWorkspaceSessionPreview(sessions, false, 'session-7');

    expect(preview.visibleSessions).toHaveLength(8);
    expect(preview.canToggle).toBe(false);
  });
});

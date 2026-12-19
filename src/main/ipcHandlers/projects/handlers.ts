import { ipcMain } from 'electron';

import { ProjectIpcChannel } from '../../../shared/projects/constants';
import type {
  ProjectDeleteResult,
  ProjectInput,
  ProjectListResult,
  ProjectMutationResult,
  ProjectSessionPinResult,
  ProjectSessionsResult,
} from '../../../shared/projects/types';
import { ProjectStore } from '../../projects/projectStore';
import type { SqliteStore } from '../../sqliteStore';

export interface ProjectHandlerDeps {
  getStore: () => SqliteStore;
}

const errorMessage = (error: unknown, fallback: string): string => (
  error instanceof Error && error.message ? error.message : fallback
);

export function registerProjectHandlers(deps: ProjectHandlerDeps): void {
  const projects = () => new ProjectStore(deps.getStore());

  ipcMain.handle(ProjectIpcChannel.List, (): ProjectListResult => {
    try {
      const store = projects();
      store.migrateLegacyWorkspaceDirectories();
      return { success: true, projects: store.list() };
    } catch (error) {
      console.error('[Projects] failed to list projects:', error);
      return { success: false, projects: [], error: errorMessage(error, 'Failed to list projects') };
    }
  });

  ipcMain.handle(
    ProjectIpcChannel.Create,
    (_event, input: Partial<ProjectInput>): ProjectMutationResult => {
      try {
        return { success: true, project: projects().create(input) };
      } catch (error) {
        return { success: false, error: errorMessage(error, 'Failed to create project') };
      }
    },
  );

  ipcMain.handle(
    ProjectIpcChannel.Update,
    (_event, id: string, input: Partial<ProjectInput>): ProjectMutationResult => {
      try {
        const project = projects().update(id, input);
        return project
          ? { success: true, project }
          : { success: false, error: 'Project not found' };
      } catch (error) {
        return { success: false, error: errorMessage(error, 'Failed to update project') };
      }
    },
  );

  ipcMain.handle(ProjectIpcChannel.Delete, (_event, id: string): ProjectDeleteResult => {
    try {
      return projects().delete(id)
        ? { success: true, id }
        : { success: false, error: 'Project not found' };
    } catch (error) {
      console.error('[Projects] failed to delete project:', error);
      return { success: false, error: errorMessage(error, 'Failed to delete project') };
    }
  });

  ipcMain.handle(
    ProjectIpcChannel.ListSessions,
    (_event, projectId: string): ProjectSessionsResult => {
      try {
        const store = projects();
        if (!store.get(projectId)) return { success: true, sessions: [] };
        return { success: true, sessions: store.listSessions(projectId) };
      } catch (error) {
        console.error('[Projects] failed to list project sessions:', error);
        return {
          success: false,
          sessions: [],
          error: errorMessage(error, 'Failed to list project sessions'),
        };
      }
    },
  );

  ipcMain.handle(
    ProjectIpcChannel.FindBySession,
    (_event, sessionId: string): ProjectMutationResult => {
      try {
        const project = projects().findBySession(sessionId);
        return project
          ? { success: true, project }
          : { success: true };
      } catch (error) {
        console.error('[Projects] failed to find workspace for session:', error);
        return {
          success: false,
          error: errorMessage(error, 'Failed to find workspace for session'),
        };
      }
    },
  );

  ipcMain.handle(
    ProjectIpcChannel.SetSessionPinned,
    (
      _event,
      projectId: string,
      sessionId: string,
      pinned: boolean,
    ): ProjectSessionPinResult => {
      try {
        const result = projects().setSessionPinned(projectId, sessionId, pinned);
        return result
          ? { success: true, pinOrder: result.pinOrder }
          : { success: false, error: 'Project session not found' };
      } catch (error) {
        console.error('[Projects] failed to update project session pin:', error);
        return {
          success: false,
          error: errorMessage(error, 'Failed to update project session pin'),
        };
      }
    },
  );
}

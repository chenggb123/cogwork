import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { CoworkSessionStatus } from '../../shared/cowork/constants';
import type {
  ProjectInput,
  ProjectRecord,
  ProjectSessionSummary,
} from '../../shared/projects/types';
import { ProjectValidationError, validateProjectInput } from '../../shared/projects/validation';
import type { SqliteStore } from '../sqliteStore';

interface ProjectRow {
  id: string;
  name: string;
  description: string;
  instructions: string;
  working_directory: string;
  created_at: number;
  updated_at: number;
  session_count?: number | null;
}

interface ProjectSessionRow {
  id: string;
  title: string;
  scheduled_task_id: string | null;
  status: string;
  pinned: number | null;
  project_pinned: number | null;
  project_pin_order: number | null;
  created_at: number;
  updated_at: number;
}

const toProject = (row: ProjectRow): ProjectRecord => ({
  id: row.id,
  name: row.name,
  description: row.description,
  instructions: row.instructions,
  workingDirectory: row.working_directory,
  sessionCount: Math.max(0, Number(row.session_count) || 0),
  createdAt: Number(row.created_at) || 0,
  updatedAt: Number(row.updated_at) || 0,
});

const workspaceDirectoryName = (name: string, projectId: string): string => {
  const slug = name
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/gu, '-')
    .replace(/[.\s]+$/u, '')
    .replace(/\s+/gu, '-')
    .replace(/-+/gu, '-')
    .slice(0, 48);
  return `${slug || 'workspace'}-${projectId.slice(0, 8)}`;
};

export class ProjectStore {
  private readonly store: SqliteStore;

  constructor(store: SqliteStore) {
    this.store = store;
    const database = store.getDatabase();
    database.exec(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        instructions TEXT NOT NULL DEFAULT '',
        working_directory TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
    const columns = database.prepare('PRAGMA table_info(cowork_sessions)').all() as Array<{
      name?: string;
    }>;
    if (!columns.some(column => column.name === 'project_id')) {
      database.exec('ALTER TABLE cowork_sessions ADD COLUMN project_id TEXT');
    }
    if (!columns.some(column => column.name === 'project_pinned')) {
      database.exec(
        'ALTER TABLE cowork_sessions ADD COLUMN project_pinned INTEGER NOT NULL DEFAULT 0',
      );
    }
    if (!columns.some(column => column.name === 'project_pin_order')) {
      database.exec('ALTER TABLE cowork_sessions ADD COLUMN project_pin_order INTEGER');
    }
    database.exec(
      'CREATE INDEX IF NOT EXISTS idx_cowork_sessions_project_id ON cowork_sessions (project_id, updated_at DESC)',
    );
  }

  list(): ProjectRecord[] {
    const rows = this.store.getDatabase().prepare(`
      SELECT p.*,
        (SELECT COUNT(*) FROM cowork_sessions s WHERE s.project_id = p.id) AS session_count
      FROM projects p
      ORDER BY p.updated_at DESC, p.created_at DESC
    `).all() as ProjectRow[];
    return rows.map(toProject);
  }

  get(id: string): ProjectRecord | null {
    const row = this.store.getDatabase().prepare(`
      SELECT p.*,
        (SELECT COUNT(*) FROM cowork_sessions s WHERE s.project_id = p.id) AS session_count
      FROM projects p
      WHERE p.id = ?
    `).get(id) as ProjectRow | undefined;
    return row ? toProject(row) : null;
  }

  create(raw: Partial<ProjectInput>): ProjectRecord {
    const input = validateProjectInput(raw);
    if (!input.workingDirectory) {
      throw new ProjectValidationError('project workspace directory is required');
    }
    const id = randomUUID();
    const now = Date.now();
    this.store.getDatabase().prepare(`
      INSERT INTO projects
        (id, name, description, instructions, working_directory, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      input.name,
      input.description,
      input.instructions,
      input.workingDirectory,
      now,
      now,
    );
    return { id, ...input, sessionCount: 0, createdAt: now, updatedAt: now };
  }

  update(id: string, raw: Partial<ProjectInput>): ProjectRecord | null {
    const current = this.get(id);
    if (!current) return null;
    const input = validateProjectInput({
      name: raw.name ?? current.name,
      description: raw.description ?? current.description,
      instructions: raw.instructions ?? current.instructions,
      workingDirectory: raw.workingDirectory ?? current.workingDirectory,
    });
    if (!input.workingDirectory) {
      throw new ProjectValidationError('project workspace directory is required');
    }
    const now = Date.now();
    this.store.getDatabase().prepare(`
      UPDATE projects
      SET name = ?, description = ?, instructions = ?, working_directory = ?, updated_at = ?
      WHERE id = ?
    `).run(
      input.name,
      input.description,
      input.instructions,
      input.workingDirectory,
      now,
      id,
    );
    return { ...current, ...input, updatedAt: now };
  }

  delete(id: string): boolean {
    const database = this.store.getDatabase();
    const remove = database.transaction(() => {
      const existing = database.prepare('SELECT 1 FROM projects WHERE id = ?').get(id);
      if (!existing) return false;
      database.prepare('UPDATE cowork_sessions SET project_id = NULL WHERE project_id = ?').run(id);
      database.prepare('DELETE FROM projects WHERE id = ?').run(id);
      return true;
    });
    return remove();
  }

  assignSession(sessionId: string, projectId: string | null): void {
    this.store.getDatabase()
      .prepare('UPDATE cowork_sessions SET project_id = ? WHERE id = ?')
      .run(projectId, sessionId);
  }

  migrateLegacyWorkspaceDirectories(
    rootDirectory = path.join(os.homedir(), 'cogwork', 'workspaces'),
  ): number {
    const database = this.store.getDatabase();
    const legacyProjects = database.prepare(`
      SELECT id, name
      FROM projects
      WHERE trim(working_directory) = ''
      ORDER BY created_at ASC
    `).all() as Array<{ id: string; name: string }>;
    if (legacyProjects.length === 0) return 0;

    const resolvedRoot = path.resolve(rootDirectory);
    const migrate = database.transaction(() => {
      for (const project of legacyProjects) {
        const directory = path.join(
          resolvedRoot,
          workspaceDirectoryName(project.name, project.id),
        );
        fs.mkdirSync(directory, { recursive: true });
        database.prepare(`
          UPDATE projects
          SET working_directory = ?
          WHERE id = ? AND trim(working_directory) = ''
        `).run(directory, project.id);
        database.prepare(`
          UPDATE cowork_sessions
          SET cwd = ?
          WHERE project_id = ?
        `).run(directory, project.id);
      }
    });
    migrate();
    return legacyProjects.length;
  }

  findBySession(sessionId: string): ProjectRecord | null {
    const row = this.store.getDatabase().prepare(`
      SELECT p.*,
        (SELECT COUNT(*) FROM cowork_sessions all_sessions WHERE all_sessions.project_id = p.id) AS session_count
      FROM projects p
      INNER JOIN cowork_sessions s ON s.project_id = p.id
      WHERE s.id = ?
      LIMIT 1
    `).get(sessionId) as ProjectRow | undefined;
    return row ? toProject(row) : null;
  }

  listSessions(projectId: string): ProjectSessionSummary[] {
    const rows = this.store.getDatabase().prepare(`
      SELECT id, title, scheduled_task_id, status, pinned, project_pinned, project_pin_order,
             created_at, updated_at
      FROM cowork_sessions
      WHERE project_id = ?
      ORDER BY COALESCE(project_pinned, 0) DESC,
        CASE WHEN COALESCE(project_pinned, 0) = 1 THEN COALESCE(project_pin_order, 0) END DESC,
        updated_at DESC, created_at DESC
    `).all(projectId) as ProjectSessionRow[];
    return rows.map(row => ({
      id: row.id,
      title: row.title,
      scheduledTaskId: row.scheduled_task_id?.trim() || null,
      status: row.status as CoworkSessionStatus,
      pinned: Boolean(row.pinned),
      projectPinned: Boolean(row.project_pinned),
      projectPinOrder: row.project_pin_order !== null && row.project_pin_order !== undefined
        ? Number(row.project_pin_order)
        : null,
      createdAt: Number(row.created_at) || 0,
      updatedAt: Number(row.updated_at) || 0,
    }));
  }

  setSessionPinned(
    projectId: string,
    sessionId: string,
    pinned: boolean,
  ): { pinOrder: number | null } | null {
    const database = this.store.getDatabase();
    const existing = database.prepare(`
      SELECT 1
      FROM cowork_sessions
      WHERE id = ? AND project_id = ?
    `).get(sessionId, projectId);
    if (!existing) return null;

    if (!pinned) {
      database.prepare(`
        UPDATE cowork_sessions
        SET project_pinned = 0, project_pin_order = NULL
        WHERE id = ? AND project_id = ?
      `).run(sessionId, projectId);
      return { pinOrder: null };
    }

    const maxRow = database.prepare(`
      SELECT MAX(project_pin_order) AS max_pin_order
      FROM cowork_sessions
      WHERE project_id = ? AND project_pinned = 1
    `).get(projectId) as { max_pin_order?: number | null } | undefined;
    const pinOrder = Math.max(Date.now(), (maxRow?.max_pin_order ?? 0) + 1);
    database.prepare(`
      UPDATE cowork_sessions
      SET project_pinned = 1, project_pin_order = ?
      WHERE id = ? AND project_id = ?
    `).run(pinOrder, sessionId, projectId);
    return { pinOrder };
  }
}

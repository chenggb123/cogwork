import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, describe, expect, test } from 'vitest';

import type { SqliteStore } from '../sqliteStore';
import { ProjectStore } from './projectStore';

let database: Database.Database | null = null;

afterEach(() => {
  database?.close();
  database = null;
});

const createStore = (): { db: Database.Database; projects: ProjectStore } => {
  database = new Database(':memory:');
  database.exec(`
    CREATE TABLE cowork_sessions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      scheduled_task_id TEXT,
      status TEXT NOT NULL,
      pinned INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      cwd TEXT NOT NULL DEFAULT ''
    );
  `);
  const sqliteStore = {
    getDatabase: () => database,
  } as unknown as SqliteStore;
  return { db: database, projects: new ProjectStore(sqliteStore) };
};

describe('ProjectStore', () => {
  test('creates, updates and lists projects with trimmed data', () => {
    const { projects } = createStore();
    const project = projects.create({
      name: '  Website launch  ',
      description: '  Ship the new site  ',
      instructions: '  Review copy before publishing.  ',
      workingDirectory: '  C:\\work\\site  ',
    });
    expect(project).toMatchObject({
      name: 'Website launch',
      description: 'Ship the new site',
      instructions: 'Review copy before publishing.',
      workingDirectory: 'C:\\work\\site',
      sessionCount: 0,
    });
    expect(projects.list()).toHaveLength(1);

    const updated = projects.update(project.id, { name: 'Launch v2' });
    expect(updated?.name).toBe('Launch v2');
    expect(updated?.instructions).toBe('Review copy before publishing.');
    expect(projects.update('missing', { name: 'Ignored' })).toBeNull();
  });

  test('assigns sessions, lists them newest first and unlinks them on project deletion', () => {
    const { db, projects } = createStore();
    const project = projects.create({
      name: 'Research',
      description: '',
      instructions: 'Use primary sources.',
      workingDirectory: 'C:\\work\\research',
    });
    db.prepare(`
      INSERT INTO cowork_sessions
        (id, title, scheduled_task_id, status, pinned, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run('session-1', 'Older task', null, 'completed', 0, 100, 200);
    db.prepare(`
      INSERT INTO cowork_sessions
        (id, title, scheduled_task_id, status, pinned, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run('session-2', 'Newer task', 'scheduled-1', 'running', 1, 150, 300);

    projects.assignSession('session-1', project.id);
    projects.assignSession('session-2', project.id);

    expect(projects.get(project.id)?.sessionCount).toBe(2);
    expect(projects.findBySession('session-2')?.id).toBe(project.id);
    expect(projects.listSessions(project.id).map(session => session.id)).toEqual([
      'session-2',
      'session-1',
    ]);
    expect(projects.listSessions(project.id)[0]).toMatchObject({
      scheduledTaskId: 'scheduled-1',
      status: 'running',
      pinned: true,
    });

    expect(projects.delete(project.id)).toBe(true);
    expect(projects.get(project.id)).toBeNull();
    expect(
      db.prepare('SELECT COUNT(*) AS count FROM cowork_sessions').get(),
    ).toEqual({ count: 2 });
    expect(
      db.prepare('SELECT project_id FROM cowork_sessions WHERE id = ?').get('session-1'),
    ).toEqual({ project_id: null });
    expect(projects.delete(project.id)).toBe(false);
  });

  test('pins sessions within a project without changing global conversation pin state', () => {
    const { db, projects } = createStore();
    const project = projects.create({
      name: 'Pinned project',
      description: '',
      instructions: '',
      workingDirectory: 'C:\\work\\pinned',
    });
    db.prepare(`
      INSERT INTO cowork_sessions
        (id, title, scheduled_task_id, status, pinned, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run('older', 'Older task', null, 'idle', 0, 100, 200);
    db.prepare(`
      INSERT INTO cowork_sessions
        (id, title, scheduled_task_id, status, pinned, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run('newer', 'Newer task', null, 'idle', 0, 150, 300);
    projects.assignSession('older', project.id);
    projects.assignSession('newer', project.id);

    const pinned = projects.setSessionPinned(project.id, 'older', true);
    expect(pinned?.pinOrder).toBeTypeOf('number');
    expect(projects.listSessions(project.id).map(session => session.id)).toEqual([
      'older',
      'newer',
    ]);
    expect(projects.listSessions(project.id)[0]).toMatchObject({
      projectPinned: true,
      pinned: false,
    });
    expect(
      db.prepare('SELECT pinned FROM cowork_sessions WHERE id = ?').get('older'),
    ).toEqual({ pinned: 0 });

    projects.setSessionPinned(project.id, 'older', false);
    expect(projects.listSessions(project.id).map(session => session.id)).toEqual([
      'newer',
      'older',
    ]);
    expect(projects.listSessions(project.id).find(session => session.id === 'older')?.projectPinned)
      .toBe(false);
    expect(projects.setSessionPinned(project.id, 'missing', true)).toBeNull();
  });

  test('rejects invalid input before writing', () => {
    const { projects } = createStore();
    expect(() => projects.create({ name: '   ' })).toThrow(/project name is required/i);
    expect(() => projects.create({ name: 'No workspace' })).toThrow(
      /project workspace directory is required/i,
    );
    expect(() => projects.create({
      name: 'Relative',
      workingDirectory: 'work/project',
    })).toThrow(/absolute path/i);
    expect(projects.list()).toEqual([]);
  });

  test('migrates legacy groups into managed workspace directories', () => {
    const { db, projects } = createStore();
    const now = Date.now();
    db.prepare(`
      INSERT INTO projects
        (id, name, description, instructions, working_directory, created_at, updated_at)
      VALUES (?, ?, '', '', '', ?, ?)
    `).run('legacy-project-1234', '旧分组', now, now);
    db.prepare(`
      INSERT INTO cowork_sessions
        (id, title, scheduled_task_id, status, pinned, created_at, updated_at, cwd)
      VALUES (?, ?, NULL, 'completed', 0, ?, ?, ?)
    `).run('session-in-legacy-group', '旧会话', now, now, 'C:\\legacy');
    projects.assignSession('session-in-legacy-group', 'legacy-project-1234');

    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cogwork-workspaces-'));
    try {
      expect(projects.migrateLegacyWorkspaceDirectories(root)).toBe(1);
      const migrated = projects.get('legacy-project-1234');
      expect(migrated?.workingDirectory).toBe(
        path.join(root, '旧分组-legacy-p'),
      );
      expect(fs.existsSync(migrated!.workingDirectory)).toBe(true);
      expect(projects.findBySession('session-in-legacy-group')?.id).toBe('legacy-project-1234');
      expect(
        db.prepare('SELECT cwd FROM cowork_sessions WHERE id = ?').get('session-in-legacy-group'),
      ).toEqual({ cwd: migrated!.workingDirectory });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

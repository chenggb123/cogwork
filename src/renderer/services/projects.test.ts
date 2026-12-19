import { describe, expect, test } from 'vitest';

import type { ProjectRecord } from '../../shared/projects/types';
import {
  filterAndSortProjectTasks,
  filterProjects,
  movePinnedProject,
  normalizeProjectDraft,
  orderProjectsForDisplay,
  ProjectFieldError,
  sortProjects,
  validateProjectDraft,
} from './projects';

const project = (overrides: Partial<ProjectRecord> = {}): ProjectRecord => ({
  id: 'project-1',
  name: '产品发布',
  description: '整理发布计划',
  instructions: '所有输出使用中文',
  workingDirectory: 'C:\\work\\launch',
  sessionCount: 2,
  createdAt: 1,
  updatedAt: 2,
  ...overrides,
});

describe('project draft helpers', () => {
  test('trims values and validates required fields and limits', () => {
    expect(normalizeProjectDraft({
      name: '  Project  ',
      description: ' description ',
      instructions: ' instructions ',
      workingDirectory: '  C:\\work  ',
    })).toEqual({
      name: 'Project',
      description: 'description',
      instructions: 'instructions',
      workingDirectory: 'C:\\work',
    });

    expect(validateProjectDraft({
      name: '   ',
      description: '',
      instructions: '',
      workingDirectory: 'relative/path',
    })).toEqual({
      name: ProjectFieldError.NameRequired,
      workingDirectory: ProjectFieldError.WorkingDirectoryAbsolute,
    });
  });

  test('filters by name, description, instructions and directory', () => {
    const projects = [
      project(),
      project({
        id: 'project-2',
        name: '数据看板',
        description: '经营分析',
        instructions: '',
        workingDirectory: '',
      }),
    ];
    expect(filterProjects(projects, '发布')).toEqual([projects[0]]);
    expect(filterProjects(projects, '经营分析')).toEqual([projects[1]]);
    expect(filterProjects(projects, 'C:\\work')).toEqual([projects[0]]);
    expect(filterProjects(projects, '   ')).toEqual(projects);
  });

  test('sorts projects by recent activity, localized name and task count', () => {
    const projects = [
      project({ id: 'older', name: 'Beta', sessionCount: 8, updatedAt: 10 }),
      project({ id: 'newer', name: 'Alpha', sessionCount: 2, updatedAt: 30 }),
      project({ id: 'same-time', name: 'Gamma', sessionCount: 5, updatedAt: 30 }),
    ];
    expect(sortProjects(projects, 'recent').map(item => item.id)).toEqual([
      'newer',
      'same-time',
      'older',
    ]);
    expect(sortProjects(projects, 'name', 'en-US').map(item => item.id)).toEqual([
      'newer',
      'older',
      'same-time',
    ]);
    expect(sortProjects(projects, 'tasks').map(item => item.id)).toEqual([
      'older',
      'same-time',
      'newer',
    ]);
    expect(projects.map(item => item.id)).toEqual(['older', 'newer', 'same-time']);
  });

  test('places valid pinned projects first in saved order without duplicates', () => {
    const projects = [
      project({ id: 'older', name: 'Beta', sessionCount: 8, updatedAt: 10 }),
      project({ id: 'newer', name: 'Alpha', sessionCount: 2, updatedAt: 30 }),
      project({ id: 'same-time', name: 'Gamma', sessionCount: 5, updatedAt: 30 }),
    ];
    expect(orderProjectsForDisplay(
      projects,
      'tasks',
      ['older', 'missing', 'older', 'newer'],
      'en-US',
    ).map(item => item.id)).toEqual(['older', 'newer', 'same-time']);
    expect(projects.map(item => item.id)).toEqual(['older', 'newer', 'same-time']);
  });

  test('moves pinned projects across boundaries without mutating the saved list', () => {
    const pinned = ['first', 'second', 'third'];
    expect(movePinnedProject(pinned, 'third', 'up')).toEqual([
      'first',
      'third',
      'second',
    ]);
    expect(movePinnedProject(pinned, 'first', 'down')).toEqual([
      'second',
      'first',
      'third',
    ]);
    expect(movePinnedProject(pinned, 'first', 'up')).toEqual(pinned);
    expect(movePinnedProject(pinned, 'missing', 'down')).toEqual(pinned);
    expect(pinned).toEqual(['first', 'second', 'third']);
  });

  test('filters project tasks by title and status while keeping pinned tasks first', () => {
    const base = {
      scheduledTaskId: null,
      createdAt: 1,
      updatedAt: 1,
    };
    const tasks = [
      { ...base, id: 'old', title: '发布旧版本', status: 'completed' as const, pinned: false, createdAt: 10, updatedAt: 20 },
      { ...base, id: 'new', title: '发布新版本', status: 'running' as const, pinned: false, createdAt: 20, updatedAt: 40 },
      { ...base, id: 'pinned', title: '发布检查', status: 'completed' as const, pinned: true, createdAt: 5, updatedAt: 30 },
      { ...base, id: 'other', title: '整理文档', status: 'completed' as const, pinned: false, createdAt: 30, updatedAt: 50 },
    ];
    expect(filterAndSortProjectTasks(tasks, {
      query: '发布',
      status: 'completed',
      sort: 'recent',
    }).map(task => task.id)).toEqual(['pinned', 'old']);
    expect(filterAndSortProjectTasks(tasks, {
      query: '',
      status: 'all',
      sort: 'oldest',
    }).map(task => task.id)).toEqual(['pinned', 'old', 'new', 'other']);
    expect(tasks.map(task => task.id)).toEqual(['old', 'new', 'pinned', 'other']);
  });
});

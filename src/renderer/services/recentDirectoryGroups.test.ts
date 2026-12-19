import { describe, expect, test } from 'vitest';

import {
  groupRecentDirectories,
  MAX_PINNED_DIRECTORIES,
  movePinnedDirectory,
  partitionRecentDirectories,
  togglePinnedDirectory,
} from './recentDirectoryGroups';

describe('recent directory grouping', () => {
  test('groups Windows and POSIX paths by their parent directory', () => {
    expect(groupRecentDirectories([
      'C:\\work\\project-a\\docs',
      'C:\\work\\project-a\\src',
      'C:\\work\\project-b',
      '/home/user/project-a/docs',
      '/home/user/project-a/src',
    ])).toEqual([
      {
        parentPath: 'C:\\work\\project-a',
        label: 'project-a',
        folders: ['C:\\work\\project-a\\docs', 'C:\\work\\project-a\\src'],
      },
      {
        parentPath: 'C:\\work',
        label: 'work',
        folders: ['C:\\work\\project-b'],
      },
      {
        parentPath: '/home/user/project-a',
        label: 'project-a',
        folders: ['/home/user/project-a/docs', '/home/user/project-a/src'],
      },
    ]);
  });

  test('partitions pinned folders first and keeps pinned order ahead of recency', () => {
    expect(partitionRecentDirectories(
      [
        'C:\\work\\newest',
        'C:\\work\\project-a',
        'D:\\reports\\weekly',
      ],
      [
        'C:\\work\\project-a',
        'D:\\reports\\weekly\\',
        'E:\\archive',
      ],
      'win32',
    )).toEqual({
      pinned: [
        'C:\\work\\project-a',
        'D:\\reports\\weekly',
        'E:\\archive',
      ],
      recent: ['C:\\work\\newest'],
    });
  });

  test('toggles pinned folders case-insensitively on Windows and removes trailing separators', () => {
    expect(togglePinnedDirectory([], 'C:\\Work\\Project\\', 'win32')).toEqual([
      'C:\\Work\\Project',
    ]);
    expect(togglePinnedDirectory(
      ['C:\\Work\\Project'],
      'c:\\work\\project',
      'win32',
    )).toEqual([]);
  });

  test('keeps POSIX folder casing distinct and caps the pinned list', () => {
    expect(togglePinnedDirectory(['/work/Project'], '/work/project', 'linux')).toEqual([
      '/work/Project',
      '/work/project',
    ]);

    const full = Array.from(
      { length: MAX_PINNED_DIRECTORIES },
      (_, index) => `/work/project-${index}`,
    );
    expect(togglePinnedDirectory(full, '/work/one-more', 'linux')).toEqual(full);
  });

  test('moves pinned folders without mutating the saved order', () => {
    const pinned = [
      'C:\\work\\first',
      'C:\\work\\second',
      'C:\\work\\third',
    ];
    expect(movePinnedDirectory(pinned, 'c:\\work\\third', 'up', 'win32')).toEqual([
      'C:\\work\\first',
      'C:\\work\\third',
      'C:\\work\\second',
    ]);
    expect(movePinnedDirectory(pinned, 'C:\\work\\first', 'down', 'win32')).toEqual([
      'C:\\work\\second',
      'C:\\work\\first',
      'C:\\work\\third',
    ]);
    expect(movePinnedDirectory(pinned, 'C:\\work\\first', 'up', 'win32')).toEqual(pinned);
    expect(movePinnedDirectory(pinned, 'C:\\work\\missing', 'down', 'win32')).toEqual(pinned);
    expect(pinned).toEqual([
      'C:\\work\\first',
      'C:\\work\\second',
      'C:\\work\\third',
    ]);
  });
});

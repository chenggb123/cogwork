import { describe, expect, test } from 'vitest';

import { normalizeWorkspacePath, workspaceNameFromDirectory } from './workspacePath';

describe('workspacePath', () => {
  test('uses the folder basename as the default workspace name', () => {
    expect(workspaceNameFromDirectory('C:\\Users\\cheng\\Projects\\cogengine-pydantic\\'))
      .toBe('cogengine-pydantic');
    expect(workspaceNameFromDirectory('/Users/cheng/cogwork/default'))
      .toBe('default');
  });

  test('normalizes path separators and trailing separators for duplicate detection', () => {
    expect(normalizeWorkspacePath('C:\\Work\\Alpha\\')).toBe('c:/work/alpha');
    expect(normalizeWorkspacePath('c:/work/alpha')).toBe('c:/work/alpha');
  });
});

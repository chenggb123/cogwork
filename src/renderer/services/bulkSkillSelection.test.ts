import { describe, expect, test } from 'vitest';

import type { Skill } from '../types/skill';
import { getBulkUninstallableSkills } from './bulkSkillSelection';

const skill = (id: string, overrides: Partial<Skill> = {}): Skill => ({
  id,
  name: id,
  description: id,
  enabled: true,
  isOfficial: false,
  isBuiltIn: false,
  updatedAt: 1,
  prompt: '',
  skillPath: `/skills/${id}/SKILL.md`,
  ...overrides,
});

describe('bulk skill selection', () => {
  test('excludes built-in skills while keeping every user-added skill manageable', () => {
    const skills = [
      skill('optional'),
      skill('added-later'),
      skill('builtin', { isBuiltIn: true }),
    ];

    expect(getBulkUninstallableSkills(skills).map(item => item.id))
      .toEqual(['optional', 'added-later']);
  });
});

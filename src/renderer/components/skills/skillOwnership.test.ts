import { describe, expect, test } from 'vitest';

import type { MarketplaceSkill, Skill } from '../../types/skill';
import {
  selectBuiltInSkillLibrary,
  selectSkillPlazaEntries,
  sortUserAddedSkills,
} from './skillOwnership';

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

const marketplaceSkill = (id: string): MarketplaceSkill => ({
  id,
  name: id,
  description: id,
  url: `https://downloads.example.test/${id}.zip`,
  version: '1.0.0',
  source: { from: 'Cogwork', url: '' },
});

describe('skill ownership surfaces', () => {
  const skills = [
    skill('docx', { isBuiltIn: true, canDisable: false, updatedAt: 10 }),
    skill('connector-feishu', {
      isBuiltIn: true,
      canDisable: false,
      connectorInstalled: false,
    }),
    skill('added-old', { updatedAt: 2 }),
    skill('added-new', { updatedAt: 5 }),
  ];

  test('built-in library only contains always-on skills, not connector descriptors', () => {
    expect(selectBuiltInSkillLibrary(skills).map(item => item.id)).toEqual(['docx']);
  });

  test('my skills only contains user-added skills ordered newest first', () => {
    expect(sortUserAddedSkills(skills).map(item => item.id))
      .toEqual(['added-new', 'added-old']);
  });

  test('plaza only lists non-built-in, non-connector skills', () => {
    const bundledIds = new Set(['docx', 'connector-feishu', 'skill-creator']);
    const plaza = [
      marketplaceSkill('docx'),
      marketplaceSkill('connector-feishu'),
      marketplaceSkill('skill-creator'),
      marketplaceSkill('enterprise-skill'),
    ];
    expect(selectSkillPlazaEntries(plaza, bundledIds).map(item => item.id))
      .toEqual(['enterprise-skill']);
  });
});

import { describe, expect, test } from 'vitest';

import {
  matchesPromptCommandQuery,
  PROMPT_COMMAND_DEFINITIONS,
  PromptCommandId,
  resolvePromptSlashContext,
  scorePromptCommandQuery,
} from './promptCommandMenu';

describe('prompt command menu helpers', () => {
  test('resolves a slash token at the start or after whitespace', () => {
    expect(resolvePromptSlashContext('/com', 4)).toEqual({ start: 0, end: 4, query: 'com' });
    expect(resolvePromptSlashContext('请帮我 /压', 6)).toEqual({ start: 4, end: 6, query: '压' });
  });

  test('keeps paths and URLs as ordinary prompt text', () => {
    expect(resolvePromptSlashContext('C:/work', 7)).toBeNull();
    expect(resolvePromptSlashContext('https://example.com', 9)).toBeNull();
  });

  test('finds commands by name, localized title, and ordered characters', () => {
    const permission = PROMPT_COMMAND_DEFINITIONS.find(item => item.id === PromptCommandId.Permission)!;
    expect(matchesPromptCommandQuery(permission, 'perm', '权限')).toBe(true);
    expect(matchesPromptCommandQuery(permission, '权限', '权限')).toBe(true);
    expect(matchesPromptCommandQuery(permission, 'prm', '权限')).toBe(true);
    expect(matchesPromptCommandQuery(permission, 'model', '权限')).toBe(false);
    const model = PROMPT_COMMAND_DEFINITIONS.find(item => item.id === PromptCommandId.Model)!;
    expect(scorePromptCommandQuery(model, 'mo', '模型'))
      .toBeLessThan(scorePromptCommandQuery(permission, 'mo', '权限'));
  });

  test('offers Plan from the add menu with the same slash name as DSH', () => {
    const plan = PROMPT_COMMAND_DEFINITIONS.find(item => item.id === PromptCommandId.Plan);

    expect(plan).toMatchObject({
      id: PromptCommandId.Plan,
      name: 'plan',
      labelKey: 'coworkPlanMode',
      descriptionKey: 'coworkWorkModePlanDescription',
    });
  });

  test('omits skill packs and image/video generation from the composer menu', () => {
    const ids = PROMPT_COMMAND_DEFINITIONS.map(item => item.id);

    expect(ids).not.toContain(PromptCommandId.Kit);
    expect(ids).not.toContain(PromptCommandId.Media);
    expect(ids).toContain(PromptCommandId.Skill);
    expect(ids).toContain(PromptCommandId.File);
  });
});

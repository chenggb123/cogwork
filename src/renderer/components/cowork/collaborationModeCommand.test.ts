import { describe, expect, test } from 'vitest';

import { parseCoworkPlanCommand } from './collaborationModeCommand';

describe('parseCoworkPlanCommand', () => {
  test('recognizes bare /plan, /plan off, and /plan with a message', () => {
    expect(parseCoworkPlanCommand('/plan')).toEqual({
      matched: true,
      active: true,
      message: '',
    });
    expect(parseCoworkPlanCommand('/plan off')).toEqual({
      matched: true,
      active: false,
      message: '',
    });
    expect(parseCoworkPlanCommand('/plan 先帮我拆解需求')).toEqual({
      matched: true,
      active: true,
      message: '先帮我拆解需求',
    });
  });

  test('leaves ordinary prompts and similarly prefixed commands alone', () => {
    expect(parseCoworkPlanCommand('请帮我制定计划')).toEqual({ matched: false });
    expect(parseCoworkPlanCommand('/planner')).toEqual({ matched: false });
  });
});

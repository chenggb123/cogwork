import { describe, expect, test } from 'vitest';

import {
  buildProjectInstructionsPrompt,
  containsProjectInstructionsPrompt,
} from './instructions';

describe('project instruction prompts', () => {
  test('builds a stable marked prompt only when instructions exist', () => {
    expect(buildProjectInstructionsPrompt({ name: 'Launch', instructions: '   ' })).toBe('');
    const prompt = buildProjectInstructionsPrompt({
      name: 'Launch',
      instructions: '  Use concise status updates.  ',
    });
    expect(prompt).toContain('# Project Instructions');
    expect(prompt).toContain('项目「Launch」');
    expect(prompt).toContain('Use concise status updates.');
    expect(containsProjectInstructionsPrompt(prompt)).toBe(true);
    expect(containsProjectInstructionsPrompt('ordinary prompt')).toBe(false);
  });
});

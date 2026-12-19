import type { ProjectRecord } from './types';

export const PROJECT_INSTRUCTIONS_PROMPT_MARKER = '# Project Instructions';

export const buildProjectInstructionsPrompt = (
  project: Pick<ProjectRecord, 'name' | 'instructions'>,
): string => {
  const instructions = project.instructions.trim();
  if (!instructions) return '';
  return [
    PROJECT_INSTRUCTIONS_PROMPT_MARKER,
    '',
    `当前任务属于项目「${project.name}」。在本次任务中始终遵守以下项目指令：`,
    '',
    instructions,
  ].join('\n');
};

export const containsProjectInstructionsPrompt = (prompt?: string): boolean => (
  Boolean(prompt && /(?:^|\n)# Project Instructions(?:\r?\n|$)/.test(prompt))
);

export const PromptCommandSection = {
  Add: 'add',
  Commands: 'commands',
} as const;
export type PromptCommandSection =
  typeof PromptCommandSection[keyof typeof PromptCommandSection];

export const PromptCommandId = {
  File: 'file',
  Goal: 'goal',
  Plan: 'plan',
  Feedback: 'feedback',
  Skill: 'skill',
  Kit: 'kit',
  AgentPreset: 'agent-preset',
  Media: 'media',
  Compact: 'compact',
  Permission: 'permission',
  Model: 'model',
  Export: 'export',
} as const;
export type PromptCommandId = typeof PromptCommandId[keyof typeof PromptCommandId];

export interface PromptCommandDefinition {
  id: PromptCommandId;
  section: PromptCommandSection;
  name: string;
  labelKey: string;
  descriptionKey?: string;
}

/**
 * Composer actions in the same two-section order as DSH: add material first,
 * then run a command. The desktop keeps only actions backed by its own
 * features; Plan is exposed as a command instead of a persistent selector.
 */
export const PROMPT_COMMAND_DEFINITIONS: readonly PromptCommandDefinition[] = [
  { id: PromptCommandId.File, section: PromptCommandSection.Add, name: 'file', labelKey: 'promptCommandFile' },
  {
    id: PromptCommandId.Goal,
    section: PromptCommandSection.Add,
    name: 'goal',
    labelKey: 'coworkGoal',
    descriptionKey: 'promptCommandGoalDescription',
  },
  {
    id: PromptCommandId.Plan,
    section: PromptCommandSection.Add,
    name: 'plan',
    labelKey: 'coworkPlanMode',
    descriptionKey: 'coworkWorkModePlanDescription',
  },
  {
    id: PromptCommandId.Feedback,
    section: PromptCommandSection.Add,
    name: 'feedback',
    labelKey: 'promptCommandFeedback',
    descriptionKey: 'promptCommandFeedbackDescription',
  },
  {
    id: PromptCommandId.Skill,
    section: PromptCommandSection.Add,
    name: 'skill',
    labelKey: 'promptCommandSkill',
    descriptionKey: 'promptCommandSkillDescription',
  },
  {
    id: PromptCommandId.AgentPreset,
    section: PromptCommandSection.Add,
    name: 'mode',
    labelKey: 'promptCommandAgentPreset',
    descriptionKey: 'promptCommandAgentPresetDescription',
  },
  {
    id: PromptCommandId.Compact,
    section: PromptCommandSection.Commands,
    name: 'compact',
    labelKey: 'promptCommandCompact',
    descriptionKey: 'promptCommandCompactDescription',
  },
  {
    id: PromptCommandId.Permission,
    section: PromptCommandSection.Commands,
    name: 'permission',
    labelKey: 'promptCommandPermission',
    descriptionKey: 'promptCommandPermissionDescription',
  },
  {
    id: PromptCommandId.Model,
    section: PromptCommandSection.Commands,
    name: 'model',
    labelKey: 'promptCommandModel',
    descriptionKey: 'promptCommandModelDescription',
  },
  {
    id: PromptCommandId.Export,
    section: PromptCommandSection.Commands,
    name: 'export',
    labelKey: 'promptCommandExport',
    descriptionKey: 'promptCommandExportDescription',
  },
];

export interface PromptSlashContext {
  start: number;
  end: number;
  query: string;
}

/**
 * Resolve the `/` token around the caret. A slash only starts a command when
 * it begins a word, so paths such as `C:/work` and `https://...` stay normal
 * prompt text.
 */
export function resolvePromptSlashContext(text: string, cursor: number): PromptSlashContext | null {
  const clampedCursor = Math.max(0, Math.min(cursor, text.length));
  let start = clampedCursor;
  while (start > 0 && !/\s/u.test(text[start - 1])) start -= 1;
  if (text[start] !== '/') return null;
  if (start > 0 && !/\s/u.test(text[start - 1])) return null;
  if (/\s/u.test(text.slice(start, clampedCursor))) return null;

  let end = clampedCursor;
  while (end < text.length && !/\s/u.test(text[end])) end += 1;
  return {
    start,
    end,
    query: text.slice(start + 1, clampedCursor),
  };
}

const isOrderedSubsequence = (query: string, candidate: string): boolean => {
  if (!query) return true;
  let queryIndex = 0;
  for (const character of candidate) {
    if (character === query[queryIndex]) queryIndex += 1;
    if (queryIndex === query.length) return true;
  }
  return false;
};

export function scorePromptCommandQuery(
  definition: PromptCommandDefinition,
  query: string,
  localizedLabel: string,
): number {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return 0;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const candidate of [definition.name, localizedLabel].map(value => value.toLowerCase())) {
    if (candidate === normalizedQuery) bestScore = Math.min(bestScore, 0);
    else if (candidate.startsWith(normalizedQuery)) bestScore = Math.min(bestScore, 1);
    else if (candidate.includes(normalizedQuery)) bestScore = Math.min(bestScore, 2);
    else if (isOrderedSubsequence(normalizedQuery, candidate)) bestScore = Math.min(bestScore, 3);
  }
  return Number.isFinite(bestScore) ? bestScore : -1;
}

export function matchesPromptCommandQuery(
  definition: PromptCommandDefinition,
  query: string,
  localizedLabel: string,
): boolean {
  return scorePromptCommandQuery(definition, query, localizedLabel) >= 0;
}

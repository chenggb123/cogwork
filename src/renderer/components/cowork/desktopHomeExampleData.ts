import type { LocalizedQuickAction } from '../../types/quickAction';

export interface DesktopHomeExample {
  id: string;
  label: string;
  prompt: string;
  icon: string;
  categoryId: string;
  categoryLabel: string;
}

export function buildDesktopHomeExamplePages(
  actions: LocalizedQuickAction[],
  pageSize = 4,
): DesktopHomeExample[][] {
  const normalizedPageSize = Math.max(1, Math.floor(pageSize));
  const maxPromptCount = actions.reduce(
    (count, action) => Math.max(count, action.prompts.length),
    0,
  );
  const orderedExamples: DesktopHomeExample[] = [];

  for (let promptIndex = 0; promptIndex < maxPromptCount; promptIndex += 1) {
    for (const action of actions) {
      const prompt = action.prompts[promptIndex];
      if (!prompt?.prompt.trim()) continue;

      orderedExamples.push({
        id: `${action.id}:${prompt.id}`,
        label: prompt.label,
        prompt: prompt.prompt,
        icon: action.icon,
        categoryId: action.id,
        categoryLabel: action.label,
      });
    }
  }

  const pages: DesktopHomeExample[][] = [];
  for (let start = 0; start < orderedExamples.length; start += normalizedPageSize) {
    pages.push(orderedExamples.slice(start, start + normalizedPageSize));
  }
  return pages;
}

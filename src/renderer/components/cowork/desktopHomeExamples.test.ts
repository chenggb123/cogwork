import { describe, expect, test } from 'vitest';

import type { LocalizedQuickAction } from '../../types/quickAction';
import { buildDesktopHomeExamplePages } from './desktopHomeExampleData';

const actions: LocalizedQuickAction[] = [
  {
    id: 'research',
    icon: 'MagnifyingGlassCircleIcon',
    color: '#6366F1',
    skillMapping: 'web-search',
    label: 'Research',
    prompts: [
      { id: 'research-1', label: 'Research 1', description: '', prompt: 'Research prompt 1' },
      { id: 'research-2', label: 'Research 2', description: '', prompt: 'Research prompt 2' },
    ],
  },
  {
    id: 'slides',
    icon: 'PresentationChartBarIcon',
    color: '#F59E0B',
    skillMapping: 'pptx',
    label: 'Slides',
    prompts: [
      { id: 'slides-1', label: 'Slides 1', description: '', prompt: 'Slides prompt 1' },
      { id: 'slides-2', label: 'Slides 2', description: '', prompt: 'Slides prompt 2' },
    ],
  },
  {
    id: 'data',
    icon: 'ChartBarIcon',
    color: '#10B981',
    skillMapping: 'xlsx',
    label: 'Data',
    prompts: [
      { id: 'data-1', label: 'Data 1', description: '', prompt: 'Data prompt 1' },
      { id: 'data-2', label: 'Data 2', description: '', prompt: 'Data prompt 2' },
    ],
  },
];

describe('buildDesktopHomeExamplePages', () => {
  test('round-robins categories so every page contains different kinds of prompts', () => {
    const pages = buildDesktopHomeExamplePages(actions, 2);

    expect(pages).toHaveLength(3);
    expect(pages[0].map(example => example.id)).toEqual([
      'research:research-1',
      'slides:slides-1',
    ]);
    expect(pages[1].map(example => example.id)).toEqual([
      'data:data-1',
      'research:research-2',
    ]);
  });

  test('keeps every usable original prompt exactly once across pages', () => {
    const pages = buildDesktopHomeExamplePages(actions, 4);
    const ids = pages.flat().map(example => example.id);

    expect(ids).toHaveLength(6);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('slides:slides-2');
  });

  test('skips prompts without usable content', () => {
    const pages = buildDesktopHomeExamplePages([
      {
        ...actions[0],
        prompts: [{ id: 'empty', label: 'Empty', description: '', prompt: '   ' }],
      },
    ]);

    expect(pages).toEqual([]);
  });
});

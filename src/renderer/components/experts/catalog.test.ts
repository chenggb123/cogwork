import type { PresetAgent } from '@shared/agent/presets';
import { describe, expect, test } from 'vitest';

import { filterExperts } from './catalog';

const expert = (
  id: string,
  category: string,
  expertType?: PresetAgent['expertType'],
): PresetAgent => ({
  id,
  name: id,
  nameEn: id,
  description: id,
  descriptionEn: id,
  identity: id,
  identityEn: id,
  systemPrompt: id,
  systemPromptEn: id,
  category,
  tags: [{ zh: '测试', en: 'Test' }],
  starterPrompts: [{ zh: '开始', en: 'Start' }],
  icon: 'lobster',
  skillIds: [],
  ...(expertType ? { expertType } : {}),
});

describe('filterExperts hierarchy', () => {
  const categories = [
    { id: 'work', label: { zh: '工作', en: 'Work' } },
    { id: 'docs', parentId: 'work', label: { zh: '文档', en: 'Docs' } },
    { id: 'research', label: { zh: '研究', en: 'Research' } },
  ];

  test('includes child experts when a parent category is selected', () => {
    const experts = [expert('root', 'work'), expert('child', 'docs'), expert('other', 'research')];
    expect(filterExperts(experts, '', 'work', null, categories).map(item => item.id))
      .toEqual(['root', 'child']);
  });

  test('child category filters to its own experts', () => {
    const experts = [expert('root', 'work'), expert('child', 'docs')];
    expect(filterExperts(experts, '', 'docs', null, categories).map(item => item.id))
      .toEqual(['child']);
  });

  test('filters expert teams and treats missing type metadata as an expert', () => {
    const experts = [
      expert('agent', 'work'),
      expert('team', 'work', 'team'),
      expert('explicit-agent', 'work', 'agent'),
    ];
    expect(filterExperts(experts, '', null, null, categories, 'all')
      .map(item => item.id)).toEqual(['agent', 'team', 'explicit-agent']);
    expect(filterExperts(experts, '', null, null, categories, 'team')
      .map(item => item.id)).toEqual(['team']);
    expect(filterExperts(experts, '', null, null, categories, 'agent')
      .map(item => item.id)).toEqual(['agent', 'explicit-agent']);
  });
});

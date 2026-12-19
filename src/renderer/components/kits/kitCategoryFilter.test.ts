import { describe, expect, test } from 'vitest';

import type { MarketplaceKit } from '../../types/kit';
import { collectKitCategories, filterKitsByCategory } from './kitCategoryFilter';

const kits: MarketplaceKit[] = [
  {
    id: 'research',
    name: 'Research',
    description: 'Research kit',
    category: 'research',
    categoryLabel: { zh: '研究分析', en: 'Research' },
  },
  {
    id: 'writing',
    name: 'Writing',
    description: 'Writing kit',
    category: 'writing',
    categoryLabel: { zh: '文档写作', en: 'Writing' },
  },
  {
    id: 'another-research',
    name: 'Another research',
    description: 'Another kit',
    category: 'research',
    categoryLabel: { zh: '研究分析', en: 'Research' },
  },
  { id: 'uncategorized', name: 'General', description: 'General kit' },
];

describe('kit category filtering', () => {
  test('collects unique localized categories in first-seen order', () => {
    expect(collectKitCategories(kits, 'zh')).toEqual([
      { id: 'research', label: '研究分析' },
      { id: 'writing', label: '文档写作' },
    ]);
    expect(collectKitCategories(kits, 'en')).toEqual([
      { id: 'research', label: 'Research' },
      { id: 'writing', label: 'Writing' },
    ]);
  });

  test('filters by exact category and restores every kit when cleared', () => {
    expect(filterKitsByCategory(kits, 'research').map(kit => kit.id)).toEqual([
      'research',
      'another-research',
    ]);
    expect(filterKitsByCategory(kits, null)).toHaveLength(4);
  });
});

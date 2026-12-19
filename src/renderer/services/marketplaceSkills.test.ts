import { describe, expect, test } from 'vitest';

import type { MarketplaceSkill } from '../types/skill';
import { applyFeaturedMarketplaceSkills } from './marketplaceSkills';

const skill = (id: string): MarketplaceSkill => ({
  id,
  name: id,
  description: id,
  url: `https://example.test/${id}.zip`,
  version: '1.0.0',
  source: { from: 'test', url: 'https://example.test' },
});

describe('applyFeaturedMarketplaceSkills', () => {
  test('orders and marks skills from the enterprise featured contract', () => {
    const result = applyFeaturedMarketplaceSkills(
      [skill('a'), skill('b'), skill('c')],
      { enabled: true, limit: 2, ids: ['c', 'a'] },
    );
    expect(result.map(item => item.id)).toEqual(['c', 'a', 'b']);
    expect(result.slice(0, 2)).toEqual([
      expect.objectContaining({ id: 'c', featured: true, featuredOrder: 0 }),
      expect.objectContaining({ id: 'a', featured: true, featuredOrder: 1 }),
    ]);
    expect(result[2]).toMatchObject({ id: 'b', featured: false });
  });

  test('clears featured state and preserves server order when disabled', () => {
    const result = applyFeaturedMarketplaceSkills(
      [
        { ...skill('a'), featured: true, featuredOrder: 0 },
        skill('b'),
      ],
      { enabled: false, limit: 6, ids: ['a'] },
    );
    expect(result.map(item => item.id)).toEqual(['a', 'b']);
    expect(result.every(item => item.featured === false)).toBe(true);
  });

  test('deduplicates featured IDs and respects the contract limit', () => {
    const result = applyFeaturedMarketplaceSkills(
      [skill('a'), skill('b'), skill('c')],
      { enabled: true, limit: 1, ids: ['b', 'b', 'c', 'missing'] },
    );
    expect(result.map(item => item.id)).toEqual(['b', 'a', 'c']);
    expect(result[0]).toMatchObject({ id: 'b', featured: true, featuredOrder: 0 });
    expect(result[2].featured).toBe(false);
  });

  test('leaves older catalogs unchanged when the contract is absent', () => {
    const input = [skill('a'), skill('b')];
    expect(applyFeaturedMarketplaceSkills(input, undefined)).toEqual(input);
  });
});

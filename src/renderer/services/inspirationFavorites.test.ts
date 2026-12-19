import { describe, expect, test } from 'vitest';

import { getAllBuiltinShowcaseExamples } from '../../shared/homeShowcase/catalogs';
import {
  filterInspirationExamples,
  INSPIRATION_FAVORITES_STORAGE_KEY,
  type InspirationStorage,
  readInspirationFavoriteIds,
  toggleInspirationFavorite,
} from './inspirationFavorites';

const memoryStorage = (initial?: Record<string, string>): InspirationStorage & {
  values: Map<string, string>;
} => {
  const values = new Map(Object.entries(initial ?? {}));
  return {
    values,
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
};

describe('inspiration favorites and search', () => {
  test('stores favorites per account and toggles them without losing other owners', () => {
    const storage = memoryStorage();
    expect(toggleInspirationFavorite(storage, 'alice', 'site-a', false))
      .toEqual(['site-a']);
    expect(toggleInspirationFavorite(storage, 'bob', 'data-b', false))
      .toEqual(['data-b']);
    expect(toggleInspirationFavorite(storage, 'alice', 'research-c', false))
      .toEqual(['research-c', 'site-a']);
    expect(readInspirationFavoriteIds(storage, 'alice')).toEqual(['research-c', 'site-a']);

    expect(toggleInspirationFavorite(storage, 'alice', 'site-a', true))
      .toEqual(['research-c']);
    expect(readInspirationFavoriteIds(storage, 'bob')).toEqual(['data-b']);
  });

  test('ignores corrupt storage and keeps only valid unique IDs', () => {
    expect(readInspirationFavoriteIds(memoryStorage({
      [INSPIRATION_FAVORITES_STORAGE_KEY]: '{broken',
    }), 'alice')).toEqual([]);
    expect(readInspirationFavoriteIds(memoryStorage({
      [INSPIRATION_FAVORITES_STORAGE_KEY]: JSON.stringify({
        alice: ['site-a', 'site-a', 3, '', null],
        bob: 'invalid',
      }),
    }), 'alice')).toEqual(['site-a']);
  });

  test('searches localized title, description and badge while honoring favorites', () => {
    const examples = getAllBuiltinShowcaseExamples();
    const first = examples[0]!;
    const chineseWord = first.title.zh.slice(0, Math.min(2, first.title.zh.length));
    expect(filterInspirationExamples(examples, {
      query: chineseWord,
      language: 'zh',
      favoritesOnly: false,
      favoriteIds: new Set(),
    }).map(item => item.id)).toContain(first.id);

    expect(filterInspirationExamples(examples, {
      query: '',
      language: 'en',
      favoritesOnly: true,
      favoriteIds: new Set([first.id]),
    }).map(item => item.id)).toEqual([first.id]);
    expect(filterInspirationExamples(examples, {
      query: 'no-such-case-xyz',
      language: 'en',
      favoritesOnly: false,
      favoriteIds: new Set(),
    })).toEqual([]);
  });
});

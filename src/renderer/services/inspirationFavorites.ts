import type { HomeShowcaseExample } from '../../shared/homeShowcase/constants';

export const INSPIRATION_FAVORITES_STORAGE_KEY = 'lobster_inspiration_favorites_v1';
const MAX_FAVORITES_PER_OWNER = 500;

export interface InspirationStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

type FavoriteMap = Record<string, string[]>;

const normalizeOwner = (ownerKey?: string | null): string => (
  ownerKey?.trim() || 'local'
);

const readMap = (storage: InspirationStorage | null | undefined): FavoriteMap => {
  if (!storage) return {};
  try {
    const parsed = JSON.parse(storage.getItem(INSPIRATION_FAVORITES_STORAGE_KEY) ?? '{}') as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: FavoriteMap = {};
    for (const [owner, ids] of Object.entries(parsed as Record<string, unknown>)) {
      if (!Array.isArray(ids)) continue;
      const unique = [...new Set(ids.filter(
        (id): id is string => typeof id === 'string' && id.trim().length > 0,
      ))];
      if (unique.length > 0) result[owner] = unique;
    }
    return result;
  } catch {
    return {};
  }
};

const writeMap = (
  storage: InspirationStorage | null | undefined,
  values: FavoriteMap,
): void => {
  if (!storage) return;
  try {
    storage.setItem(INSPIRATION_FAVORITES_STORAGE_KEY, JSON.stringify(values));
  } catch {
    // Storage may be unavailable or full; favorites remain a best-effort local preference.
  }
};

export const readInspirationFavoriteIds = (
  storage: InspirationStorage | null | undefined,
  ownerKey?: string | null,
): string[] => readMap(storage)[normalizeOwner(ownerKey)] ?? [];

export const toggleInspirationFavorite = (
  storage: InspirationStorage | null | undefined,
  ownerKey: string | null | undefined,
  exampleId: string,
  currentlyFavorite: boolean,
): string[] => {
  const owner = normalizeOwner(ownerKey);
  const map = readMap(storage);
  const current = map[owner] ?? [];
  const next = currentlyFavorite
    ? current.filter(id => id !== exampleId)
    : [...new Set([exampleId, ...current])].slice(0, MAX_FAVORITES_PER_OWNER);
  if (next.length > 0) map[owner] = next;
  else delete map[owner];
  writeMap(storage, map);
  return next;
};

export const filterInspirationExamples = (
  examples: readonly HomeShowcaseExample[],
  options: {
    query: string;
    language: 'zh' | 'en';
    favoritesOnly: boolean;
    favoriteIds: ReadonlySet<string>;
  },
): HomeShowcaseExample[] => {
  const tokens = options.query
    .trim()
    .toLocaleLowerCase()
    .split(/\s+/u)
    .filter(Boolean);
  return examples.filter((example) => {
    if (options.favoritesOnly && !options.favoriteIds.has(example.id)) return false;
    if (tokens.length === 0) return true;
    const haystack = [
      example.title[options.language],
      example.subtitle[options.language],
      example.description[options.language],
      example.badge[options.language],
      example.title[options.language === 'zh' ? 'en' : 'zh'],
    ]
      .join(' ')
      .toLocaleLowerCase();
    return tokens.every(token => haystack.includes(token));
  });
};

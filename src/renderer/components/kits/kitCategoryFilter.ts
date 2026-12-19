import type { MarketplaceKit } from '../../types/kit';

export interface KitCategoryOption {
  id: string;
  label: string;
}

const categoryLabel = (
  kit: MarketplaceKit,
  language: 'zh' | 'en',
): string => {
  const label = kit.categoryLabel;
  if (typeof label === 'string') return label.trim();
  if (!label) return '';
  return (label[language] || label.en || label.zh || '').trim();
};

export const collectKitCategories = (
  kits: readonly MarketplaceKit[],
  language: 'zh' | 'en',
): KitCategoryOption[] => {
  const seen = new Set<string>();
  const categories: KitCategoryOption[] = [];
  for (const kit of kits) {
    const id = kit.category?.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    categories.push({ id, label: categoryLabel(kit, language) || id });
  }
  return categories;
};

export const filterKitsByCategory = (
  kits: readonly MarketplaceKit[],
  categoryId: string | null,
): MarketplaceKit[] => (
  categoryId
    ? kits.filter(kit => kit.category === categoryId)
    : [...kits]
);

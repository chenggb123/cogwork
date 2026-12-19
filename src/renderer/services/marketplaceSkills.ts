import type { MarketplaceSkill } from '../types/skill';

export interface FeaturedSkillsContract {
  enabled?: boolean;
  limit?: number;
  ids?: string[];
}

export function applyFeaturedMarketplaceSkills(
  skills: readonly MarketplaceSkill[],
  contract: FeaturedSkillsContract | null | undefined,
): MarketplaceSkill[] {
  if (!contract) return [...skills];
  if (contract.enabled !== true) {
    return skills.map(skill => ({
      ...skill,
      featured: false,
      featuredOrder: undefined,
    }));
  }
  const limit = Math.min(24, Math.max(1, Math.trunc(Number(contract.limit) || 6)));
  const ids = Array.isArray(contract.ids)
    ? [...new Set(contract.ids.filter(id => typeof id === 'string' && id.trim()))].slice(0, limit)
    : [];
  const order = new Map(ids.map((id, index) => [id, index]));
  return skills
    .map((skill, originalIndex) => {
      const featuredOrder = order.get(skill.id);
      return {
        skill: {
          ...skill,
          featured: featuredOrder !== undefined,
          featuredOrder,
        },
        originalIndex,
        featuredOrder,
      };
    })
    .sort((left, right) => {
      if (left.featuredOrder !== undefined && right.featuredOrder !== undefined) {
        return left.featuredOrder - right.featuredOrder;
      }
      if (left.featuredOrder !== undefined) return -1;
      if (right.featuredOrder !== undefined) return 1;
      return left.originalIndex - right.originalIndex;
    })
    .map(item => item.skill);
}

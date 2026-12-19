import { isConnectorSkillId } from '../../../shared/mcp/connectorSkillIds';
import type { MarketplaceSkill, Skill } from '../../types/skill';

export const isUserAddedSkill = (
  skill: Pick<Skill, 'isBuiltIn'>,
): boolean => !skill.isBuiltIn;

export const isBuiltInSkillLibraryItem = (
  skill: Pick<Skill, 'id' | 'isBuiltIn'>,
): boolean => skill.isBuiltIn && !isConnectorSkillId(skill.id);

export const sortUserAddedSkills = (
  skills: readonly Skill[],
): Skill[] => skills
  .filter(isUserAddedSkill)
  .sort((left, right) => right.updatedAt - left.updatedAt);

export const selectBuiltInSkillLibrary = (
  skills: readonly Skill[],
): Skill[] => skills.filter(isBuiltInSkillLibraryItem);

/**
 * The skills marketplace only lists skills that a user can explicitly add.
 * Bundled skills and connector descriptors live in their dedicated surfaces.
 */
export const selectSkillPlazaEntries = (
  marketplaceSkills: readonly MarketplaceSkill[],
  bundledSkillIds: ReadonlySet<string>,
): MarketplaceSkill[] => marketplaceSkills.filter(skill => (
  !bundledSkillIds.has(skill.id)
  && !isConnectorSkillId(skill.id)
));

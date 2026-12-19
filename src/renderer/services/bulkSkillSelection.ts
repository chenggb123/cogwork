import type { Skill } from '../types/skill';

export const getBulkUninstallableSkills = (skills: readonly Skill[]): Skill[] => (
  skills.filter(skill => !skill.isBuiltIn)
);

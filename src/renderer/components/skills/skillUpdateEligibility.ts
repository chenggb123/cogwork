import { type LocalResourceInstance,LocalResourceKind, LocalResourceOrigin } from '../../../shared/resources/localInstances';
import type { MarketplaceSkill, Skill } from '../../types/skill';

export const SkillInstallOrigin = {
  BuiltIn: 'builtin',
  Store: 'store',
  Personal: 'personal',
} as const;
export type SkillInstallOrigin = typeof SkillInstallOrigin[keyof typeof SkillInstallOrigin];

export const SkillCapabilityMenuKind = {
  Store: 'store',
  Local: 'local',
  None: 'none',
} as const;
export type SkillCapabilityMenuKind = (
  typeof SkillCapabilityMenuKind
)[keyof typeof SkillCapabilityMenuKind];

export const resolveSkillInstallOrigin = (
  skill: Skill,
  instance?: LocalResourceInstance | null,
): SkillInstallOrigin => {
  if (skill.isBuiltIn || instance?.origin === LocalResourceOrigin.Builtin) {
    return SkillInstallOrigin.BuiltIn;
  }
  if (instance) {
    if (
      instance.origin === LocalResourceOrigin.Store
      && !instance.forkedFromStoreId
      && !instance.localModified
    ) {
      return SkillInstallOrigin.Store;
    }
    return SkillInstallOrigin.Personal;
  }
  return skill.isOfficial ? SkillInstallOrigin.Store : SkillInstallOrigin.Personal;
};

export const canCheckSkillUpdates = (
  skill: Skill,
  instance?: LocalResourceInstance | null,
): boolean => resolveSkillInstallOrigin(skill, instance) === SkillInstallOrigin.Store;

export const resolveSkillCapabilityMenuKind = (
  skill: Skill,
  instance?: LocalResourceInstance | null,
): SkillCapabilityMenuKind => {
  const origin = resolveSkillInstallOrigin(skill, instance);
  if (origin === SkillInstallOrigin.Store) return SkillCapabilityMenuKind.Store;
  if (origin === SkillInstallOrigin.Personal) return SkillCapabilityMenuKind.Local;
  return SkillCapabilityMenuKind.None;
};

export interface StoreSkillUpdateItem {
  skill: Skill;
  marketplaceSkill: MarketplaceSkill | null;
  installedVersion: string;
  availableVersion: string | null;
  hasUpdate: boolean;
}

const parseVersion = (version: string): number[] => (
  version
    .split('.')
    .map(part => Number.parseInt(part, 10) || 0)
);

export const compareSkillVersions = (left: string, right: string): number => {
  const leftParts = parseVersion(left);
  const rightParts = parseVersion(right);
  for (let index = 0; index < Math.max(leftParts.length, rightParts.length); index += 1) {
    const difference = (leftParts[index] ?? 0) - (rightParts[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
};

export const buildStoreSkillUpdateItems = (
  skills: readonly Skill[],
  marketplaceSkills: readonly MarketplaceSkill[],
  instances: Readonly<Record<string, LocalResourceInstance>>,
): StoreSkillUpdateItem[] => {
  const marketplaceById = new Map(marketplaceSkills.map(skill => [skill.id, skill]));
  return skills
    .filter(skill => canCheckSkillUpdates(skill, instances[skill.id]))
    .map(skill => {
      const marketplaceSkill = marketplaceById.get(skill.id) ?? null;
      const installedVersion = instances[skill.id]?.installedVersion || skill.version || '0.0.0';
      const availableVersion = marketplaceSkill?.version || null;
      return {
        skill,
        marketplaceSkill,
        installedVersion,
        availableVersion,
        hasUpdate: Boolean(
          availableVersion
          && marketplaceSkill?.url
          && compareSkillVersions(availableVersion, installedVersion) > 0,
        ),
      };
    })
    .sort((left, right) => (
      Number(right.hasUpdate) - Number(left.hasUpdate)
      || left.skill.name.localeCompare(right.skill.name)
    ));
};

export const localResourceKindForSkill = LocalResourceKind.Skill;

/**
 * Skill management tabs.
 *
 * Built-in leads so the page always opens on capabilities that are guaranteed
 * to exist, while personal skills sit next to it and discover stays one click
 * away. The active tab is deliberately not persisted across visits.
 */
export const SkillTab = {
  Mine: 'mine',
  Marketplace: 'marketplace',
  BuiltIn: 'builtIn',
} as const;
export type SkillTab = typeof SkillTab[keyof typeof SkillTab];

export const SKILL_TAB_ORDER: readonly SkillTab[] = [SkillTab.BuiltIn, SkillTab.Mine, SkillTab.Marketplace];

export const SKILL_TAB_LABEL_KEYS: Record<SkillTab, string> = {
  [SkillTab.Mine]: 'skillGroupMine',
  [SkillTab.Marketplace]: 'skillTabDiscover',
  [SkillTab.BuiltIn]: 'skillGroupBuiltIn',
};

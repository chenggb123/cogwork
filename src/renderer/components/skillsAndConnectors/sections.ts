/** Skills, skill packs and connectors are sibling destinations. */
export const SkillsConnectorsSection = {
  Experts: 'experts',
  Skills: 'skills',
  Kits: 'kits',
  Connectors: 'connectors',
} as const;
export type SkillsConnectorsSection = typeof SkillsConnectorsSection[keyof typeof SkillsConnectorsSection];

export const SKILLS_CONNECTORS_SECTION_ORDER: readonly SkillsConnectorsSection[] = [
  SkillsConnectorsSection.Kits,
  SkillsConnectorsSection.Skills,
];

export const SKILLS_CONNECTORS_SECTION_LABEL_KEYS: Record<SkillsConnectorsSection, string> = {
  [SkillsConnectorsSection.Experts]: 'expertTabLabel',
  [SkillsConnectorsSection.Skills]: 'skills',
  [SkillsConnectorsSection.Kits]: 'plugins',
  [SkillsConnectorsSection.Connectors]: 'connectors',
};

import { AgentSource } from '../shared/agent/constants';
import { ExpertType, type LocalizedExpertText, type PresetAgent } from '../shared/agent/presets';
import type { CreateAgentRequest } from './coworkStore';
import { getLanguage } from './i18n';

export type { PresetAgent } from '../shared/agent/presets';

const ExpertTeamPromptText = {
  zh: {
    heading: '专家团协作约定',
    introduction: '你正在以专家团形式工作，而不是单一视角。请根据任务需要参考以下成员及其职责，合理组织分析角度和交付内容；不必强行让每位成员都发表意见。',
    memberHeading: '成员分工：',
    synthesis: '最终仍由你统一汇总、核对并交付一个完整结果。不要声称某位成员已经实际发言、调用了未提供的代理，或执行了并未实际发生的并行工作。',
  },
  en: {
    heading: 'Expert team collaboration',
    introduction: 'You are working as an expert team rather than from a single perspective. Use the following members and their responsibilities as appropriate to the task. Do not force every member to contribute when they are not relevant.',
    memberHeading: 'Member roles:',
    synthesis: 'You remain responsible for synthesizing, checking, and delivering one complete result. Do not claim that a member actually spoke, that an unprovided agent was called, or that parallel work happened unless it actually did.',
  },
} as const;

function localizedPromptText(value: LocalizedExpertText | undefined, isEn: boolean): string {
  if (!value) return '';
  const primary = isEn ? value.en : value.zh;
  const fallback = isEn ? value.zh : value.en;
  return (primary.trim() || fallback.trim()).replace(/\s+/gu, ' ');
}

/** Preserve ordinary experts, and make configured team roles part of the model's working instructions. */
export function resolvePresetSystemPrompt(preset: PresetAgent, isEn: boolean): string {
  const basePrompt = isEn ? preset.systemPromptEn : preset.systemPrompt;
  if (preset.expertType !== ExpertType.Team || !preset.teamMembers?.length) return basePrompt;

  const members = preset.teamMembers.flatMap(member => {
    const name = localizedPromptText(member.name, isEn);
    if (!name) return [];
    const role = localizedPromptText(member.role, isEn);
    return [role ? `- ${name}: ${role}` : `- ${name}`];
  });
  if (!members.length) return basePrompt;

  const copy = isEn ? ExpertTeamPromptText.en : ExpertTeamPromptText.zh;
  return [
    basePrompt.trimEnd(),
    `## ${copy.heading}`,
    copy.introduction,
    [copy.memberHeading, ...members].join('\n'),
    copy.synthesis,
  ].join('\n\n');
}

/** Resolve the official fields for an explicit installation or upgrade. */
export function presetToCreateRequest(preset: PresetAgent) {
  const isEn = getLanguage() === 'en';
  return {
    id: preset.id,
    name: isEn ? preset.nameEn : preset.name,
    description: isEn ? preset.descriptionEn : preset.description,
    identity: isEn ? preset.identityEn : preset.identity,
    systemPrompt: resolvePresetSystemPrompt(preset, isEn),
    icon: preset.icon,
    skillIds: preset.skillIds,
    ...(preset.modelSelectionMode ? { modelSelectionMode: preset.modelSelectionMode } : {}),
    ...(preset.model ? { model: preset.model } : {}),
    ...(preset.thinkingLevel ? { thinkingLevel: preset.thinkingLevel } : {}),
    ...(preset.subagentCollaborationMode
      ? { subagentCollaborationMode: preset.subagentCollaborationMode }
      : {}),
    ...(preset.memoryEnabled !== undefined ? { memoryEnabled: preset.memoryEnabled } : {}),
    source: AgentSource.Preset,
    presetId: preset.id,
    presetRevision: preset.revision,
  } satisfies CreateAgentRequest;
}

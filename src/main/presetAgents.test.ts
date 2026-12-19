import { beforeEach, describe, expect, test } from 'vitest';

import { createExpertCatalogFixture } from '../shared/agent/expertCatalogFixture';
import { AgentModelSelectionMode, SubagentCollaborationMode } from '../shared/agent/constants';
import { ExpertType, type PresetAgent } from '../shared/agent/presets';
import { ModelThinkingLevel } from '../shared/providers/modelThinking';
import { setLanguage } from './i18n';
import { presetToCreateRequest, resolvePresetSystemPrompt } from './presetAgents';

function createPreset(overrides: Partial<PresetAgent> = {}): PresetAgent {
  return { ...createExpertCatalogFixture().experts[0], ...overrides };
}

beforeEach(() => setLanguage('zh'));

describe('resolvePresetSystemPrompt', () => {
  test('leaves ordinary expert prompts unchanged', () => {
    const preset = createPreset();

    expect(resolvePresetSystemPrompt(preset, false)).toBe(preset.systemPrompt);
    expect(resolvePresetSystemPrompt(preset, true)).toBe(preset.systemPromptEn);
  });

  test('leaves teams without usable member roles unchanged', () => {
    const empty = createPreset({ expertType: ExpertType.Team, teamMembers: [] });
    const agentWithMembers = createPreset({
      teamMembers: [{ name: { zh: '产品经理', en: 'Product manager' } }],
    });

    expect(resolvePresetSystemPrompt(empty, false)).toBe(empty.systemPrompt);
    expect(resolvePresetSystemPrompt(agentWithMembers, false)).toBe(agentWithMembers.systemPrompt);
  });

  test('adds localized member names and responsibilities for a team', () => {
    const preset = createPreset({
      expertType: ExpertType.Team,
      teamMembers: [
        { name: { zh: '产品经理', en: 'Product manager' }, role: { zh: '澄清目标与范围', en: 'Clarify goals and scope' } },
        { name: { zh: '数据架构师', en: 'Data architect' }, role: { zh: '设计数据模型', en: 'Design the data model' } },
      ],
    });

    const zh = resolvePresetSystemPrompt(preset, false);
    expect(zh).toContain('## 专家团协作约定');
    expect(zh).toContain('- 产品经理: 澄清目标与范围');
    expect(zh).toContain('- 数据架构师: 设计数据模型');
    expect(zh).toContain('不要声称某位成员已经实际发言');
    expect(zh).not.toContain('Product manager');

    const en = resolvePresetSystemPrompt(preset, true);
    expect(en).toContain('## Expert team collaboration');
    expect(en).toContain('- Product manager: Clarify goals and scope');
    expect(en).toContain('- Data architect: Design the data model');
    expect(en).toContain('Do not claim that a member actually spoke');
    expect(en).not.toContain('产品经理');
  });

  test('falls back to available member text and normalizes line breaks', () => {
    const preset = createPreset({
      expertType: ExpertType.Team,
      teamMembers: [{
        name: { zh: '安全\n审计员', en: '   ' },
        role: { zh: '负责  权限复核', en: '' },
      }],
    });

    const prompt = resolvePresetSystemPrompt(preset, true);
    expect(prompt).toContain('- 安全 审计员: 负责 权限复核');
  });

  test('installation requests use the same enhanced prompt', () => {
    setLanguage('en');
    const preset = createPreset({
      expertType: ExpertType.Team,
      teamMembers: [{ name: { zh: '产品经理', en: 'Product manager' }, role: { zh: '明确目标', en: 'Define goals' } }],
    });

    expect(presetToCreateRequest(preset).systemPrompt).toContain('- Product manager: Define goals');
  });

  test('installation requests carry enterprise model and collaboration policy', () => {
    const preset = createPreset({
      modelSelectionMode: AgentModelSelectionMode.Explicit,
      model: 'qwen4-35b-a3b-ud-q4_k_xl',
      thinkingLevel: ModelThinkingLevel.High,
      subagentCollaborationMode: SubagentCollaborationMode.Disabled,
      memoryEnabled: false,
    });

    expect(presetToCreateRequest(preset)).toMatchObject({
      modelSelectionMode: AgentModelSelectionMode.Explicit,
      model: 'qwen4-35b-a3b-ud-q4_k_xl',
      thinkingLevel: ModelThinkingLevel.High,
      subagentCollaborationMode: SubagentCollaborationMode.Disabled,
      memoryEnabled: false,
    });
  });
});

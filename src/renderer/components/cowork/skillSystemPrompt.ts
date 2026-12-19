import {
  ASK_MODE_PROMPT_MARKER,
  PLAN_MODE_PROMPT_MARKER,
} from '../../../shared/cowork/planMode';

const normalizePromptPart = (value?: string): string => value?.trim() ?? '';

export const buildPlanModeSystemPrompt = (): string => [
  PLAN_MODE_PROMPT_MARKER,
  '',
  '本轮已开启规划模式（Plan Mode）。先与用户产出决策完备的实施方案，待确认后再编码实施。',
  '',
  '规则：',
  '- 规划模式优先级高于已选技能及用户“实现/开发/修复/生成”等措辞；若技能要求直接写代码，本轮仅作规划参考。',
  '- 优先用只读工具调研本地环境与源码；仅针对无法从项目推导的产品或实现决策向用户提问。',
  '- 严禁编辑或写入文件、执行修改工作区的命令、格式化/打补丁或调用任何变更类工具（write、edit、apply_patch 等）；允许只读检索与非破坏性检查。',
  '- 方案就绪后，将完整方案包裹在 `<proposed_plan>` 与 `</proposed_plan>` 中作为最终回复，不要只输出一句引导语。',
  '- 使用与用户请求相同的语言，简洁完整（通常 8-16 条要点或短段），包含：概述、实现方案、核心改动、验证方式、假设与待确认问题；涉及 UI 时补充布局、视觉方向、响应式与交互状态。',
].join('\n');

export const buildAskModeSystemPrompt = (): string => [
  ASK_MODE_PROMPT_MARKER,
  '',
  '本轮已开启问一问模式（Ask Mode）。只回答问题、解释内容和查看信息，不执行会修改文件、环境或外部状态的任务。',
  '',
  '规则：',
  '- 问一问模式优先于已选技能及用户“实现/开发/修复/生成”等执行措辞；技能只能作为问答参考，不能触发变更行为。',
  '- 可以使用只读检索、读取文件和非破坏性检查来回答问题，并明确说明结论依据。',
  '- 严禁编辑或写入文件、运行修改工作区的命令、安装组件、生成媒体、创建任务或调用其他有副作用的工具。',
  '- 如果用户需要实际改动，直接说明当前处于问一问模式，并建议切换到默认模式或想一想模式后继续。',
  '- 直接回答用户问题，不输出 `<proposed_plan>` 计划块，也不假装已经执行了修改。',
  '- 使用与用户请求相同的语言，结论清晰简洁。',
].join('\n');

export const buildCoworkSystemPrompt = (
  skillPrompt?: string,
  baseSystemPrompt?: string,
): string | undefined => {
  const combined = [
    normalizePromptPart(skillPrompt),
    normalizePromptPart(baseSystemPrompt),
  ]
    .filter(Boolean)
    .join('\n\n');

  return combined || undefined;
};

export const buildCoworkContinuationSystemPrompt = (
  skillPrompt?: string,
  baseSystemPrompt?: string,
): string | undefined => {
  if (!normalizePromptPart(skillPrompt)) {
    return undefined;
  }

  return buildCoworkSystemPrompt(skillPrompt, baseSystemPrompt);
};

import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { describe, expect, test } from 'vitest';

import {
  agentProfileSkillId,
  buildAgentProfileSkill,
  deleteAgentProfileSkill,
  writeAgentProfileSkill,
} from './agentProfileSkill';

describe('agent profile skill', () => {
  test('builds deterministic dedicated skill content for a local agent', () => {
    expect(agentProfileSkillId('agent-1')).toBe('agent-profile-agent-1');
    const content = buildAgentProfileSkill({
      id: 'agent-1',
      name: '合同助手',
      description: '审查合同的本地智能体',
      identity: '你是一名法务助理',
      systemPrompt: '先列出风险条款，再给建议。',
    });
    expect(content).toContain('name: agent-profile-agent-1');
    expect(content).toContain('# 合同助手');
    expect(content).toContain('## Identity');
    expect(content).toContain('## Instructions');
    expect(content).toContain('Never modify plaza');
  });

  test('writes and overwrites the dedicated skill file', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'agent-profile-skill-'));
    try {
      const file = await writeAgentProfileSkill(root, {
        id: 'agent-1',
        name: '合同助手',
        systemPrompt: 'v1',
      });
      expect(file).toBe(path.join(root, 'agent-profile-agent-1', 'SKILL.md'));
      expect(await readFile(file, 'utf8')).toContain('v1');
      await writeAgentProfileSkill(root, {
        id: 'agent-1',
        name: '合同助手',
        systemPrompt: 'v2',
      });
      expect(await readFile(file, 'utf8')).toContain('v2');
      await deleteAgentProfileSkill(root, 'agent-1');
      await expect(access(file)).rejects.toThrow();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

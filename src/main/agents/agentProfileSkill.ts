export interface AgentProfileSkillSource {
  id: string;
  name: string;
  description?: string;
  identity?: string;
  systemPrompt?: string;
}

export const agentProfileSkillId = (agentId: string): string => (
  `agent-profile-${agentId}`
);

/**
 * Builds the dedicated built-in skill content for a local agent. The skill is
 * regenerated whenever the agent's instructions change so conversations can
 * use the same profile as direct agent settings.
 */
export const buildAgentProfileSkill = (agent: AgentProfileSkillSource): string => {
  const description = (agent.description || agent.name || 'Local agent profile').trim();
  const identity = (agent.identity || '').trim();
  const prompt = (agent.systemPrompt || '').trim();
  return [
    '---',
    `name: ${agentProfileSkillId(agent.id)}`,
    `description: ${JSON.stringify(description)}`,
    'official: true',
    'version: 1.0.0',
    'disable-model-invocation: true',
    '---',
    '',
    `# ${agent.name}`,
    '',
    identity ? `## Identity\n\n${identity}\n` : '',
    prompt ? `## Instructions\n\n${prompt}\n` : '',
    '## Scope',
    '',
    'This skill describes the current local agent profile. Changes requested inside',
    'this agent conversation apply only to this agent. Changes made from the main',
    'agent apply only to agents owned by the signed-in member. Never modify plaza',
    'templates or other members\' agents.',
    '',
  ].filter(line => line !== undefined).join('\n');
};
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';


/** Writes the dedicated skill directory used by the desktop skill directory. */
export const writeAgentProfileSkill = async (
  skillsRoot: string,
  agent: AgentProfileSkillSource,
): Promise<string> => {
  const directory = path.join(skillsRoot, agentProfileSkillId(agent.id));
  await mkdir(directory, { recursive: true });
  const filePath = path.join(directory, 'SKILL.md');
  await writeFile(filePath, buildAgentProfileSkill(agent), 'utf8');
  return filePath;
};

export const deleteAgentProfileSkill = async (
  skillsRoot: string,
  agentId: string,
): Promise<void> => {
  await rm(path.join(skillsRoot, agentProfileSkillId(agentId)), {
    recursive: true,
    force: true,
  });
};

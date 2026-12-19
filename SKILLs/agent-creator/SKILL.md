---
name: agent-creator
description: Create or update a member's local agents through conversation. Use when the user wants a new local agent, wants to change an existing local agent's instructions, skills, tools, model, memory or starter prompts, or wants to adjust the current agent from inside its own conversation.
official: true
version: 1.0.0
---

# Agent Creator

Create and modify only the signed-in member's local agents.

## Rules

- Never modify enterprise agent templates from the plaza. Installed plaza agents are
  local copies and may be customized locally.
- Inside an agent conversation, only the current local agent may be changed.
- From the main agent, any local agent owned by the current member may be changed.
- Never modify another member's agent.
- Preserve local edits; do not reset a customized agent to its source template
  unless the user explicitly asks.
- Keep the agent's dedicated profile skill `agent-profile-<agentId>` in sync with
  its instructions and personality.

## Create an agent

1. Confirm the agent's name, purpose, tone, starter prompts, model preference and
   which installed skills or connectors it may use.
2. Create a local agent owned by the current member.
3. Create or update the dedicated built-in skill `agent-profile-<agentId>`.
4. Bind only skills and connectors the member has installed or connected.
5. Mark the local instance as locally modified and report what was created.

## Modify an agent

1. Identify the target local agent and confirm it belongs to the current member.
2. Change only the requested fields (identity, system prompt, model, skills,
   connectors, memory, collaboration or starter prompts).
3. Update `agent-profile-<agentId>` when behavior or instructions change.
4. Record a local revision; never write changes back to the enterprise catalog.

import { McpOAuthState } from '../../shared/mcp/auth';
import { isCliConnectorId, isGuidedCliConnectorId } from '../../shared/mcp/cliConnector';
import type { MarketplaceKit } from '../types/kit';
import type { McpServerConfig } from '../types/mcp';
import type { Skill } from '../types/skill';
import { mcpService } from './mcp';
import {
  buildOAuthRegistryInstallData,
  isOAuthRegistryEntry,
} from './mcpMarketplaceInstall';
import { resolveLocalizedText, skillService } from './skill';

export const PluginComponentState = {
  Ready: 'ready',
  Connected: 'connected',
  NeedsAuth: 'needs_auth',
  NeedsConfig: 'needs_config',
  NotInstalled: 'not_installed',
  Disabled: 'disabled',
} as const;
export type PluginComponentState =
  typeof PluginComponentState[keyof typeof PluginComponentState];

export interface PluginRuntimeSnapshot {
  servers: McpServerConfig[];
  oauthStates: Record<string, McpOAuthState>;
  skills: Skill[];
}

interface ConnectorComponent {
  id?: unknown;
  name?: unknown;
  registryId?: unknown;
  description?: unknown;
}

interface CliToolComponent {
  id?: unknown;
  name?: unknown;
  version?: unknown;
}

const asArray = <T>(value: unknown): T[] => (Array.isArray(value) ? value as T[] : []);

const text = (value: unknown): string => (
  typeof value === 'string' ? value.trim() : ''
);

export const pluginConnectorComponents = (kit: MarketplaceKit): ConnectorComponent[] => (
  asArray<ConnectorComponent>(kit.connectors)
);

export const pluginCliComponents = (kit: MarketplaceKit): CliToolComponent[] => (
  asArray<CliToolComponent>(kit.cliTools)
);

export async function loadPluginRuntimeSnapshot(): Promise<PluginRuntimeSnapshot> {
  const [servers, oauthStates, skills] = await Promise.all([
    mcpService.loadServers(),
    mcpService.oauthStatus(),
    skillService.loadSkills(),
  ]);
  return { servers, oauthStates, skills };
}

export function getPluginComponentState(
  component: ConnectorComponent | CliToolComponent,
  kind: 'connector' | 'cli',
  snapshot: PluginRuntimeSnapshot,
): PluginComponentState {
  const id = text(component.id);
  if (!id) return PluginComponentState.NeedsConfig;

  if (kind === 'cli') {
    const skill = snapshot.skills.find(item => item.id === id);
    if (!skill?.connectorInstalled) return PluginComponentState.NotInstalled;
    return skill.enabled ? PluginComponentState.Connected : PluginComponentState.Disabled;
  }

  const registryId = text((component as ConnectorComponent).registryId) || id;
  const server = snapshot.servers.find(item => (
    item.id === id || item.registryId === registryId || item.registryId === id
  ));
  if (!server) return PluginComponentState.NotInstalled;
  if (server.auth === 'oauth' && snapshot.oauthStates[server.id] !== McpOAuthState.Authorized) {
    return server.enabled ? PluginComponentState.NeedsAuth : PluginComponentState.Disabled;
  }
  return server.enabled ? PluginComponentState.Connected : PluginComponentState.Disabled;
}

export interface ConnectPluginResult {
  success: boolean;
  connected: string[];
  needsConfig: string[];
  error?: string;
}

export async function connectPluginComponents(kit: MarketplaceKit): Promise<ConnectPluginResult> {
  const connected: string[] = [];
  const needsConfig: string[] = [];
  const snapshot = await loadPluginRuntimeSnapshot();
  const registry = (
    await mcpService.fetchMarketplace()
  )?.registry ?? mcpService.getCachedMarketplace()?.registry ?? [];

  const enableMatchingSkill = async (id: string): Promise<void> => {
    const skill = snapshot.skills.find(item => item.id === id);
    if (!skill) return;
    if (skill.enabled) return;
    await skillService.setSkillEnabled(id, true);
  };

  for (const tool of pluginCliComponents(kit)) {
    const id = text(tool.id);
    const name = text(tool.name) || id;
    if (!id) continue;
    const currentState = getPluginComponentState(tool, 'cli', snapshot);
    if (currentState === PluginComponentState.Connected) continue;
    if (currentState === PluginComponentState.Disabled) {
      await enableMatchingSkill(id);
      connected.push(name);
      continue;
    }
    if (!isCliConnectorId(id)) {
      needsConfig.push(name);
      continue;
    }
    if (!isGuidedCliConnectorId(id)) {
      await window.electron.mcp.connectCli(id, false, text(tool.version) || undefined);
    }
    await enableMatchingSkill(id);
    connected.push(name);
  }

  for (const component of pluginConnectorComponents(kit)) {
    const id = text(component.id);
    const registryId = text(component.registryId) || id;
    const name = text(component.name) || id;
    if (!id) continue;
    const currentState = getPluginComponentState(component, 'connector', snapshot);
    if (currentState === PluginComponentState.Connected) continue;
    if (currentState === PluginComponentState.Disabled) {
      const existing = snapshot.servers.find(item => (
        item.registryId === id || item.registryId === registryId || item.id === id
      ));
      const authorized = existing?.auth !== 'oauth'
        || snapshot.oauthStates[existing.id] === McpOAuthState.Authorized;
      if (existing && authorized) {
        if (!existing.enabled) await mcpService.setServerEnabled(existing.id, true);
        await enableMatchingSkill(id);
        connected.push(name);
        continue;
      }
    }

    const entry = registry.find(item => item.id === id || item.id === registryId);
    if (!entry) {
      needsConfig.push(name);
      continue;
    }

    if (entry.transportType === 'skill' && isCliConnectorId(entry.id)) {
      await window.electron.mcp.connectCli(
        entry.id,
        false,
        entry.connector?.cliVersion,
      );
      await enableMatchingSkill(entry.id);
      connected.push(name);
      continue;
    }

    if (!isOAuthRegistryEntry(entry)) {
      needsConfig.push(name);
      continue;
    }

    let server = mcpService.getServers().find(item => (
      item.registryId === entry.id || item.id === id || item.id === registryId
    ));
    if (!server) {
      const built = buildOAuthRegistryInstallData(entry, {
        name,
        description: text(component.description)
          || `${resolveLocalizedText(kit.name)} 配套连接器`,
      });
      if (!built.ok) {
        needsConfig.push(name);
        continue;
      }
      const created = await mcpService.createServer(built.data);
      if (!created.success) {
        return {
          success: false,
          connected,
          needsConfig,
          error: created.error || `无法创建连接器：${name}`,
        };
      }
      server = mcpService.getServers().find(item => item.registryId === entry.id);
    }
    if (!server) {
      needsConfig.push(name);
      continue;
    }
    if (!server.enabled) {
      await mcpService.setServerEnabled(server.id, true);
    }
    const oauth = await mcpService.oauthLogin(server.id);
    if (!oauth.success) {
      return {
        success: false,
        connected,
        needsConfig,
        error: oauth.error,
      };
    }
    await enableMatchingSkill(id);
    connected.push(name);
  }

  return {
    success: needsConfig.length === 0,
    connected,
    needsConfig,
    ...(needsConfig.length > 0
      ? { error: `以下组件需要前往连接器管理完成配置：${needsConfig.join('、')}` }
      : {}),
  };
}

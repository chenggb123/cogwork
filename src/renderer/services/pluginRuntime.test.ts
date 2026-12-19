import { beforeEach, describe, expect, test, vi } from 'vitest';

import { McpOAuthState } from '../../shared/mcp/auth';
import type { MarketplaceKit } from '../types/kit';
import type { McpRegistryEntry, McpServerConfig } from '../types/mcp';

vi.mock('./mcp', () => ({
  mcpService: {
    loadServers: vi.fn(),
    oauthStatus: vi.fn(),
    fetchMarketplace: vi.fn(),
    getCachedMarketplace: vi.fn(),
    getServers: vi.fn(),
    createServer: vi.fn(),
    setServerEnabled: vi.fn(),
    oauthLogin: vi.fn(),
  },
}));

vi.mock('./skill', () => ({
  resolveLocalizedText: (value: unknown): string => (
    typeof value === 'string'
      ? value
      : value && typeof value === 'object'
        ? String((value as { zh?: string; en?: string }).zh
          || (value as { en?: string }).en
          || '')
        : ''
  ),
  skillService: {
    loadSkills: vi.fn(),
    setSkillEnabled: vi.fn(),
  },
}));

import { mcpService } from './mcp';
import {
  connectPluginComponents,
  getPluginComponentState,
  PluginComponentState,
  type PluginRuntimeSnapshot,
} from './pluginRuntime';
import { skillService } from './skill';

const connectCli = vi.fn();

const kit = (overrides: Partial<MarketplaceKit> = {}): MarketplaceKit => ({
  id: 'plugin-test',
  name: '测试插件',
  description: '测试',
  connectors: [],
  cliTools: [],
  skills: { bundle: '', list: [] },
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('window', {
    electron: {
      mcp: { connectCli },
    },
  });
  vi.mocked(mcpService.loadServers).mockResolvedValue([]);
  vi.mocked(mcpService.oauthStatus).mockResolvedValue({});
  vi.mocked(mcpService.getCachedMarketplace).mockReturnValue(null);
  vi.mocked(skillService.loadSkills).mockResolvedValue([]);
  vi.mocked(skillService.setSkillEnabled).mockResolvedValue([]);
});

describe('plugin component state', () => {
  const snapshot = (
    overrides: Partial<PluginRuntimeSnapshot> = {},
  ): PluginRuntimeSnapshot => ({
    servers: [],
    oauthStates: {},
    skills: [],
    ...overrides,
  });

  test('distinguishes missing, disabled, unauthorized and connected connectors', () => {
    const component = { id: 'connector-github' };
    expect(getPluginComponentState(component, 'connector', snapshot()))
      .toBe(PluginComponentState.NotInstalled);

    const server = {
      id: 'server-1',
      registryId: 'connector-github',
      enabled: false,
      auth: 'oauth',
    } as McpServerConfig;
    expect(getPluginComponentState(component, 'connector', snapshot({
      servers: [server],
    }))).toBe(PluginComponentState.Disabled);
    expect(getPluginComponentState(component, 'connector', snapshot({
      servers: [{ ...server, enabled: true }],
    }))).toBe(PluginComponentState.NeedsAuth);
    expect(getPluginComponentState(component, 'connector', snapshot({
      servers: [{ ...server, enabled: true }],
      oauthStates: { 'server-1': McpOAuthState.Authorized },
    }))).toBe(PluginComponentState.Connected);
  });

  test('requires an installed CLI package before reporting connected', () => {
    const tool = { id: 'connector-feishu' };
    expect(getPluginComponentState(tool, 'cli', snapshot())).toBe(PluginComponentState.NotInstalled);
    expect(getPluginComponentState(tool, 'cli', snapshot({
      skills: [{
        id: 'connector-feishu',
        enabled: true,
        connectorInstalled: false,
      } as never],
    }))).toBe(PluginComponentState.NotInstalled);
    expect(getPluginComponentState(tool, 'cli', snapshot({
      skills: [{
        id: 'connector-feishu',
        enabled: false,
        connectorInstalled: true,
      } as never],
    }))).toBe(PluginComponentState.Disabled);
    expect(getPluginComponentState(tool, 'cli', snapshot({
      skills: [{
        id: 'connector-feishu',
        enabled: true,
        connectorInstalled: true,
      } as never],
    }))).toBe(PluginComponentState.Connected);
  });
});

describe('connectPluginComponents', () => {
  test('connects CLI and OAuth components and enables their matching skills', async () => {
    const registry: McpRegistryEntry[] = [
      {
        id: 'connector-feishu',
        name: '飞书',
        descriptionKey: '',
        category: 'productivity',
        categoryKey: '',
        transportType: 'skill',
        command: '',
        defaultArgs: [],
      },
      {
        id: 'connector-github',
        name: 'GitHub',
        descriptionKey: '',
        category: 'developer',
        categoryKey: '',
        transportType: 'http',
        command: '',
        defaultArgs: [],
        connector: {
          url: 'https://api.githubcopilot.com/mcp/',
          auth: 'oauth',
        },
      },
    ];
    vi.mocked(mcpService.fetchMarketplace).mockResolvedValue({
      registry,
      categories: [],
    });
    vi.mocked(skillService.loadSkills).mockResolvedValue([
      { id: 'connector-feishu', enabled: false, connectorInstalled: false } as never,
      { id: 'connector-github', enabled: false } as never,
    ]);
    const createdServer = {
      id: 'server-github',
      registryId: 'connector-github',
      enabled: false,
      auth: 'oauth',
    } as McpServerConfig;
    vi.mocked(mcpService.createServer).mockResolvedValue({
      success: true,
      servers: [createdServer],
    });
    vi.mocked(mcpService.getServers)
      .mockReturnValueOnce([])
      .mockReturnValue([createdServer]);
    vi.mocked(mcpService.setServerEnabled).mockResolvedValue([{ ...createdServer, enabled: true }]);
    vi.mocked(mcpService.oauthLogin).mockResolvedValue({
      success: true,
      state: McpOAuthState.Authorized,
    });

    const result = await connectPluginComponents(kit({
      cliTools: [{
        id: 'connector-feishu',
        name: '飞书 CLI',
        version: '1.0.101',
      }],
      connectors: [{
        id: 'connector-github',
        name: 'GitHub',
        description: '代码协作',
      }],
    }));

    expect(result).toEqual({
      success: true,
      connected: ['飞书 CLI', 'GitHub'],
      needsConfig: [],
    });
    expect(connectCli).toHaveBeenCalledWith('connector-feishu', false, '1.0.101');
    expect(mcpService.createServer).toHaveBeenCalledWith(expect.objectContaining({
      registryId: 'connector-github',
      auth: 'oauth',
    }));
    expect(mcpService.oauthLogin).toHaveBeenCalledWith('server-github');
    expect(skillService.setSkillEnabled).toHaveBeenCalledWith('connector-feishu', true);
    expect(skillService.setSkillEnabled).toHaveBeenCalledWith('connector-github', true);
  });

  test('does not repeat authorization for components that are already connected', async () => {
    vi.mocked(mcpService.loadServers).mockResolvedValue([{
      id: 'server-github',
      registryId: 'connector-github',
      enabled: true,
      auth: 'oauth',
    } as McpServerConfig]);
    vi.mocked(mcpService.oauthStatus).mockResolvedValue({
      'server-github': McpOAuthState.Authorized,
    });
    vi.mocked(skillService.loadSkills).mockResolvedValue([{
      id: 'connector-feishu',
      enabled: true,
      connectorInstalled: true,
    } as never]);

    const result = await connectPluginComponents(kit({
      cliTools: [{ id: 'connector-feishu', name: '飞书 CLI' }],
      connectors: [{ id: 'connector-github', name: 'GitHub' }],
    }));

    expect(result).toEqual({
      success: true,
      connected: [],
      needsConfig: [],
    });
    expect(connectCli).not.toHaveBeenCalled();
    expect(mcpService.oauthLogin).not.toHaveBeenCalled();
  });

  test('re-enables disabled installed components without repeating authorization', async () => {
    vi.mocked(mcpService.fetchMarketplace).mockResolvedValue(null);
    vi.mocked(mcpService.loadServers).mockResolvedValue([{
      id: 'server-github',
      registryId: 'connector-github',
      enabled: false,
      auth: 'oauth',
    } as McpServerConfig]);
    vi.mocked(mcpService.oauthStatus).mockResolvedValue({
      'server-github': McpOAuthState.Authorized,
    });
    vi.mocked(skillService.loadSkills).mockResolvedValue([
      {
        id: 'connector-feishu',
        enabled: false,
        connectorInstalled: true,
      } as never,
      { id: 'connector-github', enabled: false } as never,
    ]);

    const result = await connectPluginComponents(kit({
      cliTools: [{ id: 'connector-feishu', name: '飞书 CLI' }],
      connectors: [{ id: 'connector-github', name: 'GitHub' }],
    }));

    expect(result).toEqual({
      success: true,
      connected: ['飞书 CLI', 'GitHub'],
      needsConfig: [],
    });
    expect(connectCli).not.toHaveBeenCalled();
    expect(mcpService.oauthLogin).not.toHaveBeenCalled();
    expect(mcpService.setServerEnabled).toHaveBeenCalledWith('server-github', true);
    expect(skillService.setSkillEnabled).toHaveBeenCalledWith('connector-feishu', true);
    expect(skillService.setSkillEnabled).toHaveBeenCalledWith('connector-github', true);
  });
});

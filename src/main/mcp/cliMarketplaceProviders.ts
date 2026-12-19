import { join } from 'node:path';

import { app } from 'electron';

import type { CliConnectorId } from '../../shared/mcp/cliConnector';

export const cliMarketplaceProviders = {
  'connector-wecom': {
    packageName: '@wecom/cli',
    version: '1.3.4',
    pkg: '@wecom/cli@1.3.4',
    domains: ['work.weixin.qq.com'],
  },
  'connector-feishu': {
    packageName: '@larksuite/cli',
    version: '1.0.100',
    pkg: '@larksuite/cli@1.0.100',
    domains: ['feishu.cn', 'larksuite.com'],
  },
  'connector-dingtalk': {
    packageName: 'dingtalk-workspace-cli',
    version: '1.0.70',
    pkg: 'dingtalk-workspace-cli@1.0.70',
    domains: ['login.dingtalk.com'],
  },
} satisfies Record<
  Exclude<CliConnectorId, 'baidu-drive'>,
  { packageName: string; version: string; pkg: string; domains: string[] }
>;

const CLI_VERSION_RE = /^[0-9][0-9A-Za-z._+-]{0,63}$/u;

export const cliMarketplacePackageNames = Object.values(cliMarketplaceProviders)
  .map(provider => provider.packageName);

/**
 * Supports a server-approved version only for the hard-coded official package.
 * Catalogue data can never select a different package or registry.
 */
export function cliPackageSpec(
  id: Exclude<CliConnectorId, 'baidu-drive'>,
  requestedVersion?: string,
): string {
  const provider = cliMarketplaceProviders[id];
  const normalized = typeof requestedVersion === 'string'
    ? requestedVersion.trim().replace(/^v/iu, '')
    : '';
  const version = CLI_VERSION_RE.test(normalized) ? normalized : provider.version;
  return `${provider.packageName}@${version}`;
}

export function windowsConnectorPreloadPath(): string {
  const resources = app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'resources');
  return join(resources, 'connector-cli', 'windows-hide.cjs');
}

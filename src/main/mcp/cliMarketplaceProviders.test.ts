import { expect, test } from 'vitest';

import { cliPackageSpec } from './cliMarketplaceProviders';

test('uses an approved version only for the fixed official package', () => {
  expect(cliPackageSpec('connector-wecom')).toBe('@wecom/cli@1.3.4');
  expect(cliPackageSpec('connector-wecom', 'v1.3.6')).toBe('@wecom/cli@1.3.6');
  expect(cliPackageSpec('connector-wecom', 'latest')).toBe('@wecom/cli@1.3.4');
  expect(cliPackageSpec('connector-feishu', '1.0.101')).toBe('@larksuite/cli@1.0.101');
  expect(cliPackageSpec('connector-dingtalk', '1.0.73'))
    .toBe('dingtalk-workspace-cli@1.0.73');
});

import type { InstalledKit, MarketplaceKit } from '../types/kit';

export const RequiredKitActionType = {
  Install: 'install',
  Update: 'update',
} as const;
export type RequiredKitActionType = (
  typeof RequiredKitActionType
)[keyof typeof RequiredKitActionType];

export interface RequiredKitAction {
  key: string;
  action: RequiredKitActionType;
  kit: MarketplaceKit;
}

const compareVersions = (left: string, right: string): number => {
  const leftParts = left.split('.').map(part => Number.parseInt(part, 10) || 0);
  const rightParts = right.split('.').map(part => Number.parseInt(part, 10) || 0);
  for (let index = 0; index < Math.max(leftParts.length, rightParts.length); index += 1) {
    const a = leftParts[index] || 0;
    const b = rightParts[index] || 0;
    if (a > b) return 1;
    if (a < b) return -1;
  }
  return 0;
};

export const isRequiredEnterpriseKit = (
  kit: Pick<MarketplaceKit, 'installationPolicy'>,
): boolean => kit.installationPolicy === 'required';

export const findRequiredEnterpriseKitActions = (
  marketplaceKits: readonly MarketplaceKit[],
  installedKits: Readonly<Record<string, InstalledKit>>,
): RequiredKitAction[] => {
  const actions: RequiredKitAction[] = [];
  for (const kit of marketplaceKits) {
    if (!isRequiredEnterpriseKit(kit) || !kit.skills?.bundle?.trim()) continue;
    const installed = installedKits[kit.id];
    if (!installed) {
      actions.push({
        key: `${kit.id}:${kit.version ?? '0.0.0'}:install`,
        action: RequiredKitActionType.Install,
        kit,
      });
      continue;
    }
    if (compareVersions(kit.version ?? '0.0.0', installed.version || '0.0.0') > 0) {
      actions.push({
        key: `${kit.id}:${kit.version ?? '0.0.0'}:update:${installed.version || ''}`,
        action: RequiredKitActionType.Update,
        kit,
      });
    }
  }
  return actions;
};

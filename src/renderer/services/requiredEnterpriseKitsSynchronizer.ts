import type { InstalledKit } from '../types/kit';
import { kitService } from './kit';
import { findRequiredEnterpriseKitActions } from './requiredEnterpriseKits';

export interface RequiredKitSynchronizationResult {
  changed: boolean;
  installedKits: Record<string, InstalledKit> | null;
}

let activeScopeKey = '';
const attemptedActions = new Set<string>();
let inFlight: Promise<RequiredKitSynchronizationResult> | null = null;

export const REQUIRED_KITS_UPDATED_EVENT = 'enterprise-required-kits-updated';

export const synchronizeRequiredEnterpriseKits = async (
  scopeKey: string,
  options: { installDisabled?: boolean } = {},
): Promise<RequiredKitSynchronizationResult> => {
  if (scopeKey !== activeScopeKey) {
    activeScopeKey = scopeKey;
    attemptedActions.clear();
  }
  if (!scopeKey || options.installDisabled) {
    return { changed: false, installedKits: null };
  }
  if (inFlight) return inFlight;

  inFlight = (async () => {
    let changed = false;
    let installedKits: Record<string, InstalledKit> | null = null;
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const [catalog, installed] = await Promise.all([
        kitService.fetchMarketplaceCatalog({ forceRefresh: true }),
        kitService.getInstalledKits(),
      ]);
      installedKits = installed;
      const nextAction = findRequiredEnterpriseKitActions(catalog.kits, installed)
        .find(action => !attemptedActions.has(action.key));
      if (!nextAction) break;
      attemptedActions.add(nextAction.key);
      const result = await kitService.installKit(nextAction.kit);
      if (!result.success) continue;
      changed = true;
      installedKits = await kitService.getInstalledKits();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(REQUIRED_KITS_UPDATED_EVENT, {
          detail: { kitId: nextAction.kit.id },
        }));
      }
    }
    return { changed, installedKits };
  })().finally(() => {
    inFlight = null;
  });
  return inFlight;
};

export const resetRequiredEnterpriseKitSynchronizerForTest = (): void => {
  activeScopeKey = '';
  attemptedActions.clear();
  inFlight = null;
};

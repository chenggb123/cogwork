import type { EnterpriseConsoleManifest } from '../../shared/enterpriseAccount/consoleUrl';
import { resolveEnterpriseMobileAppUrl } from '../../shared/enterpriseAccount/consoleUrl';
import { configService } from './config';

export const isTestModeEnabled = () => {
  return configService.getConfig().app?.testMode === true;
};

export const MobileAppEntryKind = {
  AppDownload: 'app_download',
} as const;

export interface MobileAppEntry {
  kind: typeof MobileAppEntryKind[keyof typeof MobileAppEntryKind];
  url: string;
}

export const resolveMobileAppEntry = (
  landingUrl: string | null | undefined,
): Readonly<MobileAppEntry> | null => {
  const candidate = landingUrl?.trim();
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    if (
      (url.protocol !== 'http:' && url.protocol !== 'https:')
      || url.username
      || url.password
      || url.hash
    ) {
      return null;
    }
    return Object.freeze({ kind: MobileAppEntryKind.AppDownload, url: url.toString() });
  } catch {
    return null;
  }
};

let mobileAppEntry: Readonly<MobileAppEntry> | null = null;

/**
 * Cache the self-hosted entry derived from enterprise_config. There is no
 * public product URL fallback.
 */
export const configureRendererEndpoints = (
  manifest: EnterpriseConsoleManifest | null | undefined,
): void => {
  mobileAppEntry = resolveMobileAppEntry(resolveEnterpriseMobileAppUrl(manifest));
};

export const getMobileAppEntry = (): Readonly<MobileAppEntry> | null => mobileAppEntry;

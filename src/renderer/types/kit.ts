import type { InstalledKitRecord, KitSource, LocalizedText } from '../../shared/kit/constants';
import type { SkinWorkflowKind } from '../../shared/skin/constants';

export interface KitSkillRef {
  id: string;
  name: string | LocalizedText;
  description?: string | LocalizedText;
}

export interface KitSkillBundle {
  bundle: string;
  bundleSha256?: string;
  bundleSignature?: {
    algorithm: string;
    keyId: string;
    signature: string;
    publicKey: string;
  };
  list: KitSkillRef[];
}

export interface MarketplaceKit {
  id: string;
  source?: KitSource;
  name: string | LocalizedText;
  description: string | LocalizedText;
  icon?: string;
  category?: string;
  categoryLabel?: string | LocalizedText;
  author?: string;
  version?: string;
  installationPolicy?: 'optional' | 'required';
  workflowKind?: SkinWorkflowKind;
  downloadCount?: string;
  tryAsking?: (string | LocalizedText)[];
  skills?: KitSkillBundle;
  mcpServers?: unknown[] | null;
  connectors?: unknown[] | null;
  cliTools?: unknown[] | null;
}

export type InstalledKit = InstalledKitRecord;

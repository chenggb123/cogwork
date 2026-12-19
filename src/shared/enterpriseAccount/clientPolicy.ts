import type { EnterpriseLibraryPolicy } from './libraryPolicy';
import type { EnterpriseNavigationPolicy } from './navigation';
import type { EnterpriseNewConversationPolicy } from './newConversation';
import type { EnterpriseOperationSlotPolicy } from './operationSlot';
import type { EnterpriseSandboxPolicy } from './sandboxPolicy';

export const EnterpriseLandingView = {
  Cowork: 'cowork',
  Experts: 'experts',
  Projects: 'projects',
  Kits: 'kits',
  Skills: 'skills',
  Connectors: 'connectors',
  ScheduledTasks: 'scheduledTasks',
  Library: 'library',
  EnterpriseCustomMenu: 'enterpriseCustomMenu',
} as const;
export type EnterpriseLandingView = (
  typeof EnterpriseLandingView
)[keyof typeof EnterpriseLandingView];

export const ENTERPRISE_LANDING_VIEWS: readonly EnterpriseLandingView[] = (
  Object.values(EnterpriseLandingView)
);

export const isEnterpriseLandingView = (value: unknown): value is EnterpriseLandingView => (
  typeof value === 'string'
  && ENTERPRISE_LANDING_VIEWS.includes(value as EnterpriseLandingView)
);

export interface EnterpriseClientPolicy {
  defaultLandingView?: EnterpriseLandingView;
  defaultCustomMenuId?: string;
  requiredSkillIds?: string[];
  requiredKitIds?: string[];
  libraryPolicy?: EnterpriseLibraryPolicy;
  features?: Partial<Record<EnterpriseClientFeature, boolean>>;
  navigation?: EnterpriseNavigationPolicy;
  newConversation?: EnterpriseNewConversationPolicy;
  operationSlot?: EnterpriseOperationSlotPolicy;
  sandboxPolicy?: EnterpriseSandboxPolicy;
}

export const EnterpriseClientFeature = {
  SkillInstall: 'skillInstall',
  HighRiskSkillInstall: 'highRiskSkillInstall',
  BrowserControl: 'browserControl',
  ComputerUse: 'computerUse',
  CustomModelManagement: 'customModelManagement',
  CustomMcpManagement: 'customMcpManagement',
  CustomSkillManagement: 'customSkillManagement',
  TerminalExecution: 'terminalExecution',
  NodeExecution: 'nodeExecution',
  PythonExecution: 'pythonExecution',
  DshPlugins: 'dshPlugins',
  CustomDshPluginManagement: 'customDshPluginManagement',
  CloudSharing: 'cloudSharing',
  CloudSharingFiles: 'cloudSharingFiles',
  CloudSharingVideos: 'cloudSharingVideos',
  CloudSharingSites: 'cloudSharingSites',
  CloudSharingPublicAccess: 'cloudSharingPublicAccess',
  Library: 'library',
  FullAccess: 'fullAccess',
  ImChannels: 'imChannels',
  ImWeixin: 'imWeixin',
  ImWecom: 'imWecom',
  ImQq: 'imQq',
  ImDingtalk: 'imDingtalk',
  ImFeishu: 'imFeishu',
} as const;
export type EnterpriseClientFeature = (
  typeof EnterpriseClientFeature
)[keyof typeof EnterpriseClientFeature];

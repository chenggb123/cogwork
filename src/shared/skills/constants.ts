export const SkillIpcChannel = {
  SetEnabled: 'skills:setEnabled',
  SubmitToStore: 'skills:submitToStore',
  ListSubmissions: 'skills:listSubmissions',
} as const;

export interface SetSkillEnabledRequest {
  id: string;
  enabled: boolean;
  disconnectConnector?: boolean;
}

export const SkillSubmissionMode = {
  New: 'new',
  Update: 'update',
} as const;
export type SkillSubmissionMode =
  typeof SkillSubmissionMode[keyof typeof SkillSubmissionMode];

export const SkillSubmissionStatus = {
  Pending: 'pending',
  Approved: 'approved',
  Rejected: 'rejected',
} as const;
export type SkillSubmissionStatus =
  typeof SkillSubmissionStatus[keyof typeof SkillSubmissionStatus];

export interface SkillSubmissionRequest {
  requestId: string;
  skillId: string;
  mode: SkillSubmissionMode;
  requestedName: string;
  requestedNameEn?: string;
  description?: string;
  descriptionEn?: string;
  submitterNote?: string;
}

export interface SkillSubmissionRecord {
  id: string;
  requestId: string;
  mode: SkillSubmissionMode;
  sourceSkillId: string | null;
  requestedName: string;
  requestedNameEn: string | null;
  description: string;
  descriptionEn: string | null;
  submitterNote: string;
  baseVersion: string | null;
  localVersion: string | null;
  localRevision: number;
  contentSha256: string;
  sizeBytes: number;
  scanStatus: 'passed' | 'warning' | 'blocked';
  scanReport?: { findings?: Array<{ severity?: string; message?: string; entry?: string }> };
  status: SkillSubmissionStatus;
  reviewAction: 'update' | 'new' | null;
  approvedSkillId: string | null;
  approvedVersion: string | null;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SkillSubmissionResult {
  success: boolean;
  submission?: SkillSubmissionRecord;
  submissions?: SkillSubmissionRecord[];
  error?: string;
}

/**
 * Why OpenClaw will not auto-load a skill from its SKILL.md. Its loader skips
 * a skill whose frontmatter cannot be parsed or has no description, so the
 * skills manager flags these instead of showing them as working.
 */
export const SkillLoadIssue = {
  InvalidFrontmatter: 'invalid_frontmatter',
  MissingDescription: 'missing_description',
} as const;
export type SkillLoadIssue = typeof SkillLoadIssue[keyof typeof SkillLoadIssue];

export const CoreSkillId = {
  AgentCreator: 'agent-creator',
  Docx: 'docx',
  WebSearch: 'web-search',
  Xlsx: 'xlsx',
  Pptx: 'pptx',
  Pdf: 'pdf',
  ImageProcessing: 'lobsterai-image-processing',
  FrontendDesign: 'frontend-design',
  Email: 'imap-smtp-email',
  SkillCreator: 'skill-creator',
} as const;
export type CoreSkillId = typeof CoreSkillId[keyof typeof CoreSkillId];

export const EMAIL_SKILL_CONFIG_DIR_NAME = 'email-skill';
export const SKIN_PACK_RESOURCE_DIR_NAME = 'skin-pack';

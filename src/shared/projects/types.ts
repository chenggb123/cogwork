import type { CoworkSessionStatus } from '../cowork/constants';

export interface ProjectRecord {
  id: string;
  name: string;
  description: string;
  instructions: string;
  workingDirectory: string;
  sessionCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface ProjectInput {
  name: string;
  description: string;
  instructions: string;
  workingDirectory: string;
}

export interface ProjectSessionSummary {
  id: string;
  title: string;
  scheduledTaskId: string | null;
  status: CoworkSessionStatus;
  pinned: boolean;
  projectPinned?: boolean;
  projectPinOrder?: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface ProjectListResult {
  success: boolean;
  projects: ProjectRecord[];
  error?: string;
}

export interface ProjectMutationResult {
  success: boolean;
  project?: ProjectRecord;
  error?: string;
}

export interface ProjectDeleteResult {
  success: boolean;
  id?: string;
  error?: string;
}

export interface ProjectSessionsResult {
  success: boolean;
  sessions: ProjectSessionSummary[];
  error?: string;
}

export interface ProjectSessionPinResult {
  success: boolean;
  pinOrder?: number | null;
  error?: string;
}

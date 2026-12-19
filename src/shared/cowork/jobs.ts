export const DshJobStatus = {
  Running: 'running',
  Stopping: 'stopping',
  Completed: 'completed',
  Killed: 'killed',
  Failed: 'failed',
} as const;
export type DshJobStatus = typeof DshJobStatus[keyof typeof DshJobStatus];

export interface DshJobSummary {
  id: string;
  kind: string;
  label: string;
  status: DshJobStatus;
  progress?: string;
  detail?: string;
  startedAt: number;
  finishedAt?: number;
  outputBytes?: number;
}

export interface DshJobListResult {
  success: boolean;
  jobs?: DshJobSummary[];
  error?: string;
}

export interface DshJobKillResult {
  success: boolean;
  outcome?: 'requested' | 'already-finished';
  error?: string;
}

export const ProjectIpcChannel = {
  List: 'projects:list',
  Create: 'projects:create',
  Update: 'projects:update',
  Delete: 'projects:delete',
  ListSessions: 'projects:listSessions',
  FindBySession: 'projects:findBySession',
  SetSessionPinned: 'projects:setSessionPinned',
} as const;
export type ProjectIpcChannel = typeof ProjectIpcChannel[keyof typeof ProjectIpcChannel];

export const PROJECT_LIMITS = {
  name: 80,
  description: 240,
  instructions: 12_000,
  workingDirectory: 4_096,
} as const;

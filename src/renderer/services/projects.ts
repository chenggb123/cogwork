import { PROJECT_LIMITS } from '../../shared/projects/constants';
import type {
  ProjectDeleteResult,
  ProjectInput,
  ProjectListResult,
  ProjectMutationResult,
  ProjectRecord,
  ProjectSessionPinResult,
  ProjectSessionsResult,
  ProjectSessionSummary,
} from '../../shared/projects/types';

export const ProjectFieldError = {
  NameRequired: 'nameRequired',
  NameTooLong: 'nameTooLong',
  DescriptionTooLong: 'descriptionTooLong',
  InstructionsTooLong: 'instructionsTooLong',
  WorkingDirectoryTooLong: 'workingDirectoryTooLong',
  WorkingDirectoryAbsolute: 'workingDirectoryAbsolute',
} as const;
export type ProjectFieldError = typeof ProjectFieldError[keyof typeof ProjectFieldError];

export type ProjectDraftErrors = Partial<
  Record<'name' | 'description' | 'instructions' | 'workingDirectory', ProjectFieldError>
>;

export type ProjectSortMode = 'recent' | 'name' | 'tasks';
export type PinnedProjectMoveDirection = 'up' | 'down';
export type ProjectTaskStatusFilter = 'all' | 'idle' | 'running' | 'completed' | 'error';
export type ProjectTaskSortMode = 'recent' | 'oldest';

const length = (value: string): number => Array.from(value).length;
const looksAbsolute = (value: string): boolean => (
  /^(?:[A-Za-z]:[\\/]|\\\\|\/)/u.test(value)
);

export const validateProjectDraft = (input: ProjectInput): ProjectDraftErrors => {
  const errors: ProjectDraftErrors = {};
  const name = input.name.trim();
  const description = input.description.trim();
  const instructions = input.instructions.trim();
  const workingDirectory = input.workingDirectory.trim();
  if (!name) errors.name = ProjectFieldError.NameRequired;
  else if (length(name) > PROJECT_LIMITS.name) errors.name = ProjectFieldError.NameTooLong;
  if (length(description) > PROJECT_LIMITS.description) {
    errors.description = ProjectFieldError.DescriptionTooLong;
  }
  if (length(instructions) > PROJECT_LIMITS.instructions) {
    errors.instructions = ProjectFieldError.InstructionsTooLong;
  }
  if (workingDirectory.length > PROJECT_LIMITS.workingDirectory) {
    errors.workingDirectory = ProjectFieldError.WorkingDirectoryTooLong;
  } else if (workingDirectory && !looksAbsolute(workingDirectory)) {
    errors.workingDirectory = ProjectFieldError.WorkingDirectoryAbsolute;
  }
  return errors;
};

export const normalizeProjectDraft = (input: ProjectInput): ProjectInput => ({
  name: input.name.trim(),
  description: input.description.trim(),
  instructions: input.instructions.trim(),
  workingDirectory: input.workingDirectory.trim(),
});

export const filterProjects = (
  projects: readonly ProjectRecord[],
  query: string,
): ProjectRecord[] => {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return [...projects];
  return projects.filter((project) => {
    const haystack = [
      project.name,
      project.description,
      project.instructions,
      project.workingDirectory,
    ].join('\n').toLocaleLowerCase();
    return haystack.includes(needle);
  });
};

export const sortProjects = (
  projects: readonly ProjectRecord[],
  mode: ProjectSortMode,
  locale = 'zh-CN',
): ProjectRecord[] => {
  const sorted = [...projects];
  if (mode === 'name') {
    return sorted.sort((left, right) => (
      left.name.localeCompare(right.name, locale)
      || right.updatedAt - left.updatedAt
    ));
  }
  if (mode === 'tasks') {
    return sorted.sort((left, right) => (
      right.sessionCount - left.sessionCount
      || right.updatedAt - left.updatedAt
    ));
  }
  return sorted.sort((left, right) => (
    right.updatedAt - left.updatedAt
    || right.createdAt - left.createdAt
  ));
};

export const orderProjectsForDisplay = (
  projects: readonly ProjectRecord[],
  mode: ProjectSortMode,
  pinnedProjectIds: readonly string[],
  locale = 'zh-CN',
): ProjectRecord[] => {
  const sorted = sortProjects(projects, mode, locale);
  const byId = new Map(sorted.map(project => [project.id, project]));
  const pinnedIds = new Set<string>();
  const pinned: ProjectRecord[] = [];
  for (const projectId of pinnedProjectIds) {
    if (pinnedIds.has(projectId)) continue;
    const project = byId.get(projectId);
    if (!project) continue;
    pinnedIds.add(projectId);
    pinned.push(project);
  }
  return [
    ...pinned,
    ...sorted.filter(project => !pinnedIds.has(project.id)),
  ];
};

export const movePinnedProject = (
  pinnedProjectIds: readonly string[],
  projectId: string,
  direction: PinnedProjectMoveDirection,
): string[] => {
  const currentIndex = pinnedProjectIds.indexOf(projectId);
  if (currentIndex < 0) return [...pinnedProjectIds];
  const nextIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
  if (nextIndex < 0 || nextIndex >= pinnedProjectIds.length) {
    return [...pinnedProjectIds];
  }
  const reordered = [...pinnedProjectIds];
  const [current] = reordered.splice(currentIndex, 1);
  if (current === undefined) return [...pinnedProjectIds];
  reordered.splice(nextIndex, 0, current);
  return reordered;
};

export const filterAndSortProjectTasks = (
  tasks: readonly ProjectSessionSummary[],
  options: {
    query?: string;
    status?: ProjectTaskStatusFilter;
    sort?: ProjectTaskSortMode;
  } = {},
): ProjectSessionSummary[] => {
  const needle = options.query?.trim().toLocaleLowerCase() ?? '';
  const status = options.status ?? 'all';
  const sort = options.sort ?? 'recent';
  return [...tasks]
    .filter(task => (
      (status === 'all' || task.status === status)
      && (!needle || task.title.toLocaleLowerCase().includes(needle))
    ))
    .sort((left, right) => (
      Number(right.pinned) - Number(left.pinned)
      || (sort === 'oldest'
        ? left.createdAt - right.createdAt
        : right.updatedAt - left.updatedAt)
      || right.createdAt - left.createdAt
    ));
};

const unavailableList = (): ProjectListResult => ({
  success: false,
  projects: [],
  error: 'Projects API not available',
});

const unavailableMutation = (): ProjectMutationResult => ({
  success: false,
  error: 'Projects API not available',
});

export const projectsService = {
  async list(): Promise<ProjectListResult> {
    const api = window.electron?.projects;
    return api ? api.list() : unavailableList();
  },

  async create(input: ProjectInput): Promise<ProjectMutationResult> {
    const api = window.electron?.projects;
    return api ? api.create(input) : unavailableMutation();
  },

  async update(id: string, input: ProjectInput): Promise<ProjectMutationResult> {
    const api = window.electron?.projects;
    return api ? api.update(id, input) : unavailableMutation();
  },

  async delete(id: string): Promise<ProjectDeleteResult> {
    const api = window.electron?.projects;
    return api ? api.delete(id) : { success: false, error: 'Projects API not available' };
  },

  async listSessions(projectId: string): Promise<ProjectSessionsResult> {
    const api = window.electron?.projects;
    return api
      ? api.listSessions(projectId)
      : { success: false, sessions: [], error: 'Projects API not available' };
  },

  async findBySession(sessionId: string): Promise<ProjectMutationResult> {
    const api = window.electron?.projects;
    return api
      ? api.findBySession(sessionId)
      : unavailableMutation();
  },

  async setSessionPinned(
    projectId: string,
    sessionId: string,
    pinned: boolean,
  ): Promise<ProjectSessionPinResult> {
    const api = window.electron?.projects;
    return api
      ? api.setSessionPinned(projectId, sessionId, pinned)
      : { success: false, error: 'Projects API not available' };
  },
};

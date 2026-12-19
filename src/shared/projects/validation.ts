import { PROJECT_LIMITS } from './constants';
import type { ProjectInput } from './types';

export class ProjectValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProjectValidationError';
  }
}

const length = (value: string): number => Array.from(value).length;

const looksAbsolute = (value: string): boolean => (
  /^(?:[A-Za-z]:[\\/]|\\\\|\/)/u.test(value)
);

export const validateProjectInput = (raw: Partial<ProjectInput> | null | undefined): ProjectInput => {
  const input = raw ?? {};
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const description = typeof input.description === 'string' ? input.description.trim() : '';
  const instructions = typeof input.instructions === 'string' ? input.instructions.trim() : '';
  const workingDirectory = typeof input.workingDirectory === 'string'
    ? input.workingDirectory.trim()
    : '';
  if (!name) throw new ProjectValidationError('project name is required');
  if (length(name) > PROJECT_LIMITS.name) {
    throw new ProjectValidationError(`project name cannot exceed ${PROJECT_LIMITS.name} characters`);
  }
  if (length(description) > PROJECT_LIMITS.description) {
    throw new ProjectValidationError(
      `project description cannot exceed ${PROJECT_LIMITS.description} characters`,
    );
  }
  if (length(instructions) > PROJECT_LIMITS.instructions) {
    throw new ProjectValidationError(
      `project instructions cannot exceed ${PROJECT_LIMITS.instructions} characters`,
    );
  }
  if (workingDirectory.length > PROJECT_LIMITS.workingDirectory) {
    throw new ProjectValidationError('project working directory is too long');
  }
  if (workingDirectory && !looksAbsolute(workingDirectory)) {
    throw new ProjectValidationError('project working directory must be an absolute path');
  }
  return { name, description, instructions, workingDirectory };
};

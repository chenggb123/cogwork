const TRAILING_SEPARATORS = /[\\/]+$/u;

export const workspaceNameFromDirectory = (directory: string): string => {
  const trimmed = directory.trim().replace(TRAILING_SEPARATORS, '');
  if (!trimmed) return '';
  const segments = trimmed.split(/[\\/]/u).filter(Boolean);
  return segments[segments.length - 1] ?? trimmed;
};

export const normalizeWorkspacePath = (directory: string): string => (
  directory.trim().replace(/[\\/]+/gu, '/').replace(TRAILING_SEPARATORS, '').toLowerCase()
);

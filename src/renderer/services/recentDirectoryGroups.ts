export interface RecentDirectoryGroup {
  parentPath: string;
  label: string;
  folders: string[];
}

export const MAX_PINNED_DIRECTORIES = 20;

export interface RecentDirectorySections {
  pinned: string[];
  recent: string[];
}

export type PinnedDirectoryMoveDirection = 'up' | 'down';

const normalizeDirectory = (folder: string): string => folder.trim().replace(/[\\/]+$/u, '');

const directoryKey = (folder: string, platform: string): string => {
  const normalized = normalizeDirectory(folder);
  return platform === 'win32' ? normalized.toLocaleLowerCase() : normalized;
};

const splitParent = (folder: string): { parentPath: string; label: string } => {
  const normalized = folder.replace(/[\\/]+$/u, '');
  const separatorIndex = Math.max(normalized.lastIndexOf('/'), normalized.lastIndexOf('\\'));
  if (separatorIndex < 0) return { parentPath: '', label: normalized || folder };
  const parentPath = normalized.slice(0, separatorIndex) || normalized.slice(0, 1);
  const parentParts = parentPath.split(/[\\/]/u).filter(Boolean);
  return {
    parentPath,
    label: parentParts[parentParts.length - 1] ?? parentPath,
  };
};

export const groupRecentDirectories = (
  folders: readonly string[],
): RecentDirectoryGroup[] => {
  const groups = new Map<string, RecentDirectoryGroup>();
  for (const folder of folders) {
    const { parentPath, label } = splitParent(folder);
    const group = groups.get(parentPath) ?? { parentPath, label, folders: [] };
    if (!group.folders.includes(folder)) group.folders.push(folder);
    groups.set(parentPath, group);
  }
  return [...groups.values()];
};

export const togglePinnedDirectory = (
  pinnedDirectories: readonly string[],
  folder: string,
  platform: string,
): string[] => {
  const targetKey = directoryKey(folder, platform);
  if (!targetKey) return [...pinnedDirectories];

  const existingIndex = pinnedDirectories.findIndex(
    candidate => directoryKey(candidate, platform) === targetKey,
  );
  if (existingIndex >= 0) {
    return pinnedDirectories.filter((_, index) => index !== existingIndex);
  }
  if (pinnedDirectories.length >= MAX_PINNED_DIRECTORIES) {
    return [...pinnedDirectories];
  }

  const normalized = normalizeDirectory(folder);
  if (!normalized) return [...pinnedDirectories];
  return [...pinnedDirectories, normalized];
};

export const movePinnedDirectory = (
  pinnedDirectories: readonly string[],
  folder: string,
  direction: PinnedDirectoryMoveDirection,
  platform: string,
): string[] => {
  const targetKey = directoryKey(folder, platform);
  const currentIndex = pinnedDirectories.findIndex(
    candidate => directoryKey(candidate, platform) === targetKey,
  );
  if (currentIndex < 0) return [...pinnedDirectories];
  const nextIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
  if (nextIndex < 0 || nextIndex >= pinnedDirectories.length) {
    return [...pinnedDirectories];
  }
  const reordered = [...pinnedDirectories];
  const [current] = reordered.splice(currentIndex, 1);
  if (current === undefined) return [...pinnedDirectories];
  reordered.splice(nextIndex, 0, current);
  return reordered;
};

export const partitionRecentDirectories = (
  recentDirectories: readonly string[],
  pinnedDirectories: readonly string[],
  platform: string,
): RecentDirectorySections => {
  const recentByKey = new Map(
    recentDirectories.map(folder => [directoryKey(folder, platform), folder]),
  );
  const pinnedKeys = new Set<string>();
  const pinned: string[] = [];

  for (const candidate of pinnedDirectories) {
    const key = directoryKey(candidate, platform);
    if (!key || pinnedKeys.has(key)) continue;
    pinnedKeys.add(key);
    pinned.push(recentByKey.get(key) ?? normalizeDirectory(candidate));
  }

  return {
    pinned,
    recent: recentDirectories.filter(
      folder => !pinnedKeys.has(directoryKey(folder, platform)),
    ),
  };
};

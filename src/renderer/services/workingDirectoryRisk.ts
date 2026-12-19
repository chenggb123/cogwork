export const WorkingDirectoryRiskLevel = {
  Normal: 'normal',
  Caution: 'caution',
  Warning: 'warning',
  Blocked: 'blocked',
} as const;
export type WorkingDirectoryRiskLevel = (
  typeof WorkingDirectoryRiskLevel
)[keyof typeof WorkingDirectoryRiskLevel];

export const WorkingDirectoryRiskCode = {
  Unset: 'unset',
  Normal: 'normal',
  FilesystemRoot: 'filesystem-root',
  HomeDirectory: 'home-directory',
  PersonalFolder: 'personal-folder',
  SystemFolder: 'system-folder',
  SensitiveFolder: 'sensitive-folder',
  NetworkShare: 'network-share',
} as const;
export type WorkingDirectoryRiskCode = (
  typeof WorkingDirectoryRiskCode
)[keyof typeof WorkingDirectoryRiskCode];

export interface WorkingDirectoryRisk {
  level: WorkingDirectoryRiskLevel;
  code: WorkingDirectoryRiskCode;
}

export function workingDirectoryRiskTitleKey(
  code: WorkingDirectoryRiskCode,
): string | null {
  switch (code) {
    case WorkingDirectoryRiskCode.FilesystemRoot:
      return 'workingDirectoryRiskBlockedTitle';
    case WorkingDirectoryRiskCode.HomeDirectory:
      return 'workingDirectoryRiskHomeTitle';
    case WorkingDirectoryRiskCode.PersonalFolder:
      return 'workingDirectoryRiskPersonalTitle';
    case WorkingDirectoryRiskCode.SystemFolder:
      return 'workingDirectoryRiskSystemTitle';
    case WorkingDirectoryRiskCode.SensitiveFolder:
      return 'workingDirectoryRiskSensitiveTitle';
    case WorkingDirectoryRiskCode.NetworkShare:
      return 'workingDirectoryRiskNetworkTitle';
    default:
      return null;
  }
}

const risk = (
  level: WorkingDirectoryRiskLevel,
  code: WorkingDirectoryRiskCode,
): WorkingDirectoryRisk => ({ level, code });

const PERSONAL_FOLDER_NAMES = new Set([
  'desktop',
  'downloads',
  'documents',
  'pictures',
  'videos',
  'music',
  'onedrive',
]);

const SENSITIVE_FOLDER_NAMES = new Set([
  '.ssh',
  '.aws',
  '.gnupg',
  '.azure',
  '.kube',
  'keychains',
]);

const POSIX_SYSTEM_ROOTS = [
  '/etc',
  '/usr',
  '/var',
  '/bin',
  '/sbin',
  '/system',
  '/library',
  '/applications',
  '/private',
];

const isWindowsDriveRoot = (normalizedPath: string): boolean => (
  /^[a-z]:$/i.test(normalizedPath)
);

const isUserHomeRoot = (normalizedPath: string): boolean => (
  /^\/(?:users|home)\/[^/]+$/i.test(normalizedPath)
  || /^[a-z]:\/users\/[^/]+$/i.test(normalizedPath)
  || /^\/root$/i.test(normalizedPath)
);

const isWindowsSystemPath = (normalizedLower: string): boolean => (
  /^[a-z]:\/(?:windows|program files|program files \(x86\)|programdata)(?:$|\/)/i
    .test(normalizedLower)
  || /^[a-z]:\/users\/[^/]+\/appdata(?:$|\/)/i.test(normalizedLower)
);

const isPosixSystemPath = (normalizedLower: string): boolean => (
  POSIX_SYSTEM_ROOTS.some(root => (
    normalizedLower === root || normalizedLower.startsWith(`${root}/`)
  ))
);

export function classifyWorkingDirectoryRisk(
  directoryPath: string,
  platform: string,
): WorkingDirectoryRisk {
  const trimmed = directoryPath.trim();
  if (!trimmed) return risk(WorkingDirectoryRiskLevel.Normal, WorkingDirectoryRiskCode.Unset);

  const slashPath = trimmed.replace(/\\/g, '/');
  const normalized = slashPath.length > 1 ? slashPath.replace(/\/+$/, '') : slashPath;
  const normalizedLower = normalized.toLowerCase();

  if (
    normalized === '/'
    || isWindowsDriveRoot(normalized)
  ) {
    return risk(
      WorkingDirectoryRiskLevel.Blocked,
      WorkingDirectoryRiskCode.FilesystemRoot,
    );
  }
  if (normalized.startsWith('//')) {
    return risk(
      WorkingDirectoryRiskLevel.Caution,
      WorkingDirectoryRiskCode.NetworkShare,
    );
  }
  if (isUserHomeRoot(normalized)) {
    return risk(
      WorkingDirectoryRiskLevel.Warning,
      WorkingDirectoryRiskCode.HomeDirectory,
    );
  }

  const segments = normalized.split('/').filter(Boolean);
  const lastSegment = segments[segments.length - 1]?.toLowerCase() ?? '';
  if (SENSITIVE_FOLDER_NAMES.has(lastSegment)) {
    return risk(
      WorkingDirectoryRiskLevel.Warning,
      WorkingDirectoryRiskCode.SensitiveFolder,
    );
  }
  if (PERSONAL_FOLDER_NAMES.has(lastSegment)) {
    return risk(
      WorkingDirectoryRiskLevel.Warning,
      WorkingDirectoryRiskCode.PersonalFolder,
    );
  }
  if (
    (platform === 'win32' && isWindowsSystemPath(normalizedLower))
    || (platform !== 'win32' && isPosixSystemPath(normalizedLower))
  ) {
    return risk(
      WorkingDirectoryRiskLevel.Warning,
      WorkingDirectoryRiskCode.SystemFolder,
    );
  }
  return risk(WorkingDirectoryRiskLevel.Normal, WorkingDirectoryRiskCode.Normal);
}

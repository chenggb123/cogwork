export interface EnterpriseLibraryPolicy {
  autoCollectEnabled: boolean;
  manualAddEnabled: boolean;
  cloudFilesEnabled: boolean;
}

export const DEFAULT_ENTERPRISE_LIBRARY_POLICY: EnterpriseLibraryPolicy = {
  autoCollectEnabled: true,
  manualAddEnabled: true,
  cloudFilesEnabled: true,
};

const isRecord = (value: unknown): value is Record<string, unknown> => (
  !!value && typeof value === 'object' && !Array.isArray(value)
);

export const normalizeEnterpriseLibraryPolicy = (
  value: unknown,
): EnterpriseLibraryPolicy | undefined => {
  if (!isRecord(value)) return undefined;
  return {
    autoCollectEnabled: typeof value.autoCollectEnabled === 'boolean'
      ? value.autoCollectEnabled
      : true,
    manualAddEnabled: typeof value.manualAddEnabled === 'boolean'
      ? value.manualAddEnabled
      : true,
    cloudFilesEnabled: typeof value.cloudFilesEnabled === 'boolean'
      ? value.cloudFilesEnabled
      : true,
  };
};

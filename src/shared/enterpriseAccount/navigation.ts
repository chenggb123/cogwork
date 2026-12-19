export const EnterpriseNavigationItemId = {
  ScheduledTasks: 'scheduledTasks',
  Experts: 'experts',
  Projects: 'projects',
  Capabilities: 'capabilities',
  Kits: 'kits',
  Skills: 'skills',
  Connectors: 'connectors',
  Library: 'library',
} as const;
export type EnterpriseNavigationItemId = (
  typeof EnterpriseNavigationItemId
)[keyof typeof EnterpriseNavigationItemId];

export interface EnterpriseNavigationItem {
  id: EnterpriseNavigationItemId;
  visible: boolean;
  label: string | null;
  labelEn?: string | null;
  icon?: string | null;
}

export interface EnterpriseNavigationPolicy {
  version: number;
  items: EnterpriseNavigationItem[];
  customItems?: EnterpriseCustomNavigationMenu[];
}

export interface EnterpriseCustomNavigationMenu {
  id: string;
  nameZh: string;
  nameEn: string;
  url: string;
  description: string;
  icon: string | null;
  enabled: boolean;
  applicationId?: string | null;
}

export const ENTERPRISE_CUSTOM_MENU_PARTITION_PREFIX = 'persist:cogwork-enterprise-menu:';

export const getEnterpriseCustomMenuPartition = (menuId: string): string => (
  `${ENTERPRISE_CUSTOM_MENU_PARTITION_PREFIX}${menuId.replace(/[^a-zA-Z0-9_-]/g, '-')}`
);

export const DEFAULT_ENTERPRISE_NAVIGATION_ITEMS: readonly EnterpriseNavigationItem[] = [
  { id: EnterpriseNavigationItemId.ScheduledTasks, visible: true, label: null },
  { id: EnterpriseNavigationItemId.Experts, visible: true, label: null },
  { id: EnterpriseNavigationItemId.Projects, visible: true, label: null },
  { id: EnterpriseNavigationItemId.Capabilities, visible: true, label: null },
  { id: EnterpriseNavigationItemId.Kits, visible: true, label: null },
  { id: EnterpriseNavigationItemId.Skills, visible: true, label: null },
  { id: EnterpriseNavigationItemId.Connectors, visible: true, label: null },
  { id: EnterpriseNavigationItemId.Library, visible: true, label: null },
];

const knownIds = new Set<string>(Object.values(EnterpriseNavigationItemId));

const isNavigationItemId = (value: unknown): value is EnterpriseNavigationItemId => (
  typeof value === 'string' && knownIds.has(value)
);

const MAX_ICON_BYTES = 200 * 1024;

const decodeBase64Bytes = (value: string): string | null => {
  try {
    const decoded = atob(value);
    return decoded.length >= 0 ? decoded : null;
  } catch {
    return null;
  }
};

const isSafeNavigationIcon = (value: unknown): value is string => {
  if (typeof value !== 'string') return false;
  const match = /^data:(image\/(?:png|jpeg|svg\+xml));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) return false;
  const mimeType = match[1] ?? '';
  const decoded = decodeBase64Bytes(match[2] ?? '');
  if (!decoded || decoded.length === 0 || decoded.length > MAX_ICON_BYTES) return false;
  if (
    mimeType === 'image/png'
    && decoded.slice(0, 8) !== '\x89PNG\r\n\x1a\n'
  ) {
    return false;
  }
  if (
    mimeType === 'image/jpeg'
    && !(decoded.charCodeAt(0) === 0xff && decoded.charCodeAt(1) === 0xd8 && decoded.charCodeAt(2) === 0xff)
  ) {
    return false;
  }
  if (mimeType === 'image/svg+xml') {
    const normalized = decoded.replace(/^\uFEFF/, '').trim();
    if (!/^(?:<\?xml[\s\S]*?\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg\b/i.test(normalized)) {
      return false;
    }
    if (
      /<\s*(?:script|foreignobject|iframe|object|embed)\b/i.test(normalized)
      || /\son[a-z]+\s*=/i.test(normalized)
      || /\b(?:href|xlink:href)\s*=/i.test(normalized)
      || /(?:javascript:|data:text\/html|url\s*\()/i.test(normalized)
    ) {
      return false;
    }
  }
  return true;
};

const normalizeOptionalLabel = (value: unknown): string | null => (
  typeof value === 'string'
    ? Array.from(value.trim()).slice(0, 40).join('') || null
    : null
);

const normalizeCustomItem = (
  value: unknown,
  index: number,
): EnterpriseCustomNavigationMenu | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const id = typeof record.id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(record.id)
    ? record.id
    : `menu-${index + 1}`;
  const nameZh = normalizeOptionalLabel(record.nameZh);
  const nameEn = normalizeOptionalLabel(record.nameEn);
  if (!nameZh || !nameEn || typeof record.url !== 'string') return null;
  let url: URL;
  try {
    url = new URL(record.url.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  const description = typeof record.description === 'string'
    ? Array.from(record.description.trim()).slice(0, 160).join('')
    : '';
  const applicationId = typeof record.applicationId === 'string'
    && /^[a-zA-Z0-9_-]{1,80}$/.test(record.applicationId)
    ? record.applicationId
    : undefined;
  return {
    id,
    nameZh,
    nameEn,
    url: url.toString(),
    description,
    icon: isSafeNavigationIcon(record.icon) ? record.icon : null,
    enabled: record.enabled !== false,
    ...(applicationId ? { applicationId } : {}),
  };
};

export const normalizeEnterpriseNavigationPolicy = (
  value: unknown,
): EnterpriseNavigationPolicy | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.items)) return undefined;
  const seen = new Set<EnterpriseNavigationItemId>();
  const items: EnterpriseNavigationItem[] = [];
  for (const entry of record.items) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const item = entry as Record<string, unknown>;
    if (!isNavigationItemId(item.id) || seen.has(item.id)) continue;
    if (typeof item.visible !== 'boolean') continue;
    seen.add(item.id);
    const label = normalizeOptionalLabel(item.label);
    const labelEn = normalizeOptionalLabel(item.labelEn);
    const icon = isSafeNavigationIcon(item.icon) ? item.icon : null;
    items.push({
      id: item.id,
      visible: item.visible,
      label,
      ...(labelEn ? { labelEn } : {}),
      ...(icon ? { icon } : {}),
    });
  }
  if (items.length === 0) return undefined;
  for (const fallback of DEFAULT_ENTERPRISE_NAVIGATION_ITEMS) {
    if (!seen.has(fallback.id)) items.push({ ...fallback });
  }
  const rawVersion = Number(record.version);
  const rawCustomItems = Array.isArray(record.customItems) ? record.customItems.slice(0, 20) : [];
  const seenCustomIds = new Set<string>();
  const customItems: EnterpriseCustomNavigationMenu[] = [];
  for (const [index, rawItem] of rawCustomItems.entries()) {
    const customItem = normalizeCustomItem(rawItem, index);
    if (!customItem || seenCustomIds.has(customItem.id)) continue;
    seenCustomIds.add(customItem.id);
    customItems.push(customItem);
  }
  return {
    version: Number.isFinite(rawVersion) ? Math.max(0, Math.trunc(rawVersion)) : 0,
    items,
    ...(customItems.length > 0 ? { customItems } : {}),
  };
};

export const resolveEnterpriseNavigationPolicy = (
  value: unknown,
): EnterpriseNavigationPolicy => (
  normalizeEnterpriseNavigationPolicy(value) ?? {
    version: 0,
    items: DEFAULT_ENTERPRISE_NAVIGATION_ITEMS.map(item => ({ ...item })),
  }
);

export const isEnterpriseNavigationItemVisible = (
  policy: EnterpriseNavigationPolicy,
  id: EnterpriseNavigationItemId,
): boolean => policy.items.find(item => item.id === id)?.visible !== false;

export interface EnterpriseCapabilityGroupVisibility {
  experts: boolean;
  capabilities: boolean;
  kits: boolean;
  skills: boolean;
  connectors: boolean;
}

/**
 * Resolves the desktop "Experts · Skills · Connectors" destination as one group.
 * Legacy policy IDs stay independent on the server, but the child destinations
 * remain unavailable whenever their capabilities group is hidden.
 */
export const resolveEnterpriseCapabilityGroupVisibility = (
  policy: EnterpriseNavigationPolicy,
): EnterpriseCapabilityGroupVisibility => {
  const capabilities = isEnterpriseNavigationItemVisible(
    policy,
    EnterpriseNavigationItemId.Capabilities,
  );
  return {
    experts: isEnterpriseNavigationItemVisible(policy, EnterpriseNavigationItemId.Experts),
    capabilities,
    kits: capabilities && isEnterpriseNavigationItemVisible(
      policy,
      EnterpriseNavigationItemId.Kits,
    ),
    skills: capabilities && isEnterpriseNavigationItemVisible(
      policy,
      EnterpriseNavigationItemId.Skills,
    ),
    connectors: capabilities && isEnterpriseNavigationItemVisible(
      policy,
      EnterpriseNavigationItemId.Connectors,
    ),
  };
};

export const resolveEnterpriseNavigationLabel = (
  item: EnterpriseNavigationItem | undefined,
  language: 'zh' | 'en',
  fallback: string,
): string => {
  const localized = language === 'en'
    ? item?.labelEn
    : item?.label;
  return localized?.trim() || fallback;
};

export const resolveEnterpriseCustomMenuLabel = (
  item: EnterpriseCustomNavigationMenu,
  language: 'zh' | 'en',
): string => item[language === 'en' ? 'nameEn' : 'nameZh'];

export const isSafeEnterpriseCustomMenuLoginUrl = (
  loginUrl: string,
  configuredMenuUrl: string,
): boolean => {
  try {
    const candidate = new URL(loginUrl);
    const configured = new URL(configuredMenuUrl);
    if (
      candidate.protocol !== 'https:'
      || configured.protocol !== 'https:'
      || candidate.origin !== configured.origin
      || candidate.username
      || candidate.password
    ) {
      return false;
    }
    const code = candidate.searchParams.get('code');
    const issuer = candidate.searchParams.get('iss');
    const target = candidate.searchParams.get('target_link_uri');
    return Boolean(code && code.length >= 20 && issuer && target === configured.toString());
  } catch {
    return false;
  }
};

export const isEnterpriseLandingViewVisible = (
  policy: EnterpriseNavigationPolicy,
  view: string,
): boolean => {
  const id = view === 'experts'
    ? EnterpriseNavigationItemId.Experts
    : view === 'kits'
      ? EnterpriseNavigationItemId.Kits
      : view === 'skills'
        ? EnterpriseNavigationItemId.Skills
        : view === 'connectors'
          ? EnterpriseNavigationItemId.Connectors
          : view === 'scheduledTasks'
            ? EnterpriseNavigationItemId.ScheduledTasks
            : view === 'projects'
              ? EnterpriseNavigationItemId.Projects
            : view === 'library'
              ? EnterpriseNavigationItemId.Library
              : null;
  if (!id || !isEnterpriseNavigationItemVisible(policy, id)) return view === 'cowork' || !id;
  const child = id === EnterpriseNavigationItemId.Kits
    || id === EnterpriseNavigationItemId.Skills
    || id === EnterpriseNavigationItemId.Connectors;
  return !child || isEnterpriseNavigationItemVisible(policy, EnterpriseNavigationItemId.Capabilities);
};

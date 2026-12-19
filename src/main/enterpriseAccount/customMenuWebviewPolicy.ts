import {
  ENTERPRISE_CUSTOM_MENU_PARTITION_PREFIX,
  type EnterpriseCustomNavigationMenu,
} from '../../shared/enterpriseAccount/navigation';

export const isEnterpriseCustomMenuPartition = (partition: string | undefined): boolean => (
  typeof partition === 'string'
  && partition.startsWith(ENTERPRISE_CUSTOM_MENU_PARTITION_PREFIX)
);

const parseHttpsUrl = (value: string): URL | null => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
};

export const findEnterpriseCustomMenuForWebview = (
  url: string,
  partition: string | undefined,
  menus: readonly EnterpriseCustomNavigationMenu[],
): EnterpriseCustomNavigationMenu | null => {
  if (!partition?.startsWith(ENTERPRISE_CUSTOM_MENU_PARTITION_PREFIX)) return null;
  const target = parseHttpsUrl(url);
  if (!target) return null;
  for (const menu of menus) {
    if (!menu.enabled) continue;
    const expectedPartition = `${ENTERPRISE_CUSTOM_MENU_PARTITION_PREFIX}${menu.id.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
    if (partition !== expectedPartition) continue;
    const configured = parseHttpsUrl(menu.url);
    if (configured && configured.origin === target.origin) return menu;
  }
  return null;
};

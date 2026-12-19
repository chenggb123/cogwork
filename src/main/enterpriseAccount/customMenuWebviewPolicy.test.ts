import { describe, expect, test } from 'vitest';

import {
  ENTERPRISE_CUSTOM_MENU_PARTITION_PREFIX,
  type EnterpriseCustomNavigationMenu,
  getEnterpriseCustomMenuPartition,
} from '../../shared/enterpriseAccount/navigation';
import {
  findEnterpriseCustomMenuForWebview,
  isEnterpriseCustomMenuPartition,
} from './customMenuWebviewPolicy';

const portal: EnterpriseCustomNavigationMenu = {
  id: 'portal',
  nameZh: '知识门户',
  nameEn: 'Knowledge Portal',
  url: 'https://portal.example.com/home',
  description: '',
  icon: null,
  enabled: true,
};

describe('enterprise custom menu webview policy', () => {
  test('allows only the enabled menu matching the partition and HTTPS origin', () => {
    const partition = getEnterpriseCustomMenuPartition(portal.id);
    expect(partition.startsWith(ENTERPRISE_CUSTOM_MENU_PARTITION_PREFIX)).toBe(true);
    expect(isEnterpriseCustomMenuPartition(partition)).toBe(true);
    expect(findEnterpriseCustomMenuForWebview(
      'https://portal.example.com/section/page',
      partition,
      [portal],
    )).toEqual(portal);
    expect(findEnterpriseCustomMenuForWebview(
      'https://other.example.com/home',
      partition,
      [portal],
    )).toBeNull();
    expect(findEnterpriseCustomMenuForWebview(
      'http://portal.example.com/home',
      partition,
      [portal],
    )).toBeNull();
    expect(findEnterpriseCustomMenuForWebview(
      'https://portal.example.com/home',
      getEnterpriseCustomMenuPartition('other'),
      [portal],
    )).toBeNull();
    expect(findEnterpriseCustomMenuForWebview(
      'https://portal.example.com/home',
      partition,
      [{ ...portal, enabled: false }],
    )).toBeNull();
  });
});

import { describe, expect, test } from 'vitest';

import {
  DEFAULT_ENTERPRISE_NAVIGATION_ITEMS,
  EnterpriseNavigationItemId,
  isEnterpriseLandingViewVisible,
  isSafeEnterpriseCustomMenuLoginUrl,
  normalizeEnterpriseNavigationPolicy,
  resolveEnterpriseCapabilityGroupVisibility,
  resolveEnterpriseCustomMenuLabel,
  resolveEnterpriseNavigationLabel,
  resolveEnterpriseNavigationPolicy,
} from './navigation';

const PNG_ICON = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('enterprise navigation policy', () => {
  test('normalizes custom order, visibility and labels while appending missing defaults', () => {
    const normalized = normalizeEnterpriseNavigationPolicy({
      version: 3,
      items: [
        { id: 'library', visible: true, label: ' 企业资料 ' },
        { id: 'experts', visible: false, label: '' },
        { id: 'library', visible: false, label: 'duplicate should be ignored' },
        { id: 'unknown', visible: true, label: 'ignored' },
      ],
    });
    expect(normalized?.version).toBe(3);
    expect(normalized?.items.slice(0, 2)).toEqual([
      { id: EnterpriseNavigationItemId.Library, visible: true, label: '企业资料' },
      { id: EnterpriseNavigationItemId.Experts, visible: false, label: null },
    ]);
    expect(normalized?.items).toHaveLength(DEFAULT_ENTERPRISE_NAVIGATION_ITEMS.length);
    expect(normalized?.items.some(item => item.id === EnterpriseNavigationItemId.Skills)).toBe(true);
  });

  test('falls back to complete defaults for invalid policy payloads', () => {
    expect(resolveEnterpriseNavigationPolicy(null)).toEqual({
      version: 0,
      items: DEFAULT_ENTERPRISE_NAVIGATION_ITEMS,
    });
    expect(resolveEnterpriseNavigationPolicy({ version: 9, items: 'invalid' }).items)
      .toHaveLength(DEFAULT_ENTERPRISE_NAVIGATION_ITEMS.length);
    expect(DEFAULT_ENTERPRISE_NAVIGATION_ITEMS.some(
      item => item.id === EnterpriseNavigationItemId.Projects && item.visible,
    )).toBe(true);
  });

  test('normalizes ordered HTTPS custom menus and drops insecure entries', () => {
    const normalized = normalizeEnterpriseNavigationPolicy({
      version: 5,
      items: [{ id: 'library', visible: true, label: null }],
      customItems: [
        {
          id: 'portal',
          nameZh: '知识门户',
          nameEn: 'Knowledge Portal',
          url: 'https://portal.example.com/home',
          description: ' 企业知识入口 ',
          icon: PNG_ICON,
          enabled: true,
          applicationId: 'app_portal',
        },
        {
          id: 'insecure',
          nameZh: '不安全页面',
          nameEn: 'Insecure',
          url: 'http://example.com/',
          description: '',
          icon: null,
          enabled: true,
        },
        {
          id: 'disabled',
          nameZh: '流程中心',
          nameEn: 'Workflow',
          url: 'https://workflow.example.com/',
          description: '',
          icon: null,
          enabled: false,
        },
      ],
    });
    expect(normalized?.customItems).toHaveLength(2);
    expect(normalized?.customItems?.[0]).toMatchObject({
      id: 'portal',
      description: '企业知识入口',
      url: 'https://portal.example.com/home',
      icon: PNG_ICON,
      applicationId: 'app_portal',
    });
    expect(normalized?.customItems?.[1]?.enabled).toBe(false);
    expect(resolveEnterpriseCustomMenuLabel(normalized!.customItems![0]!, 'zh')).toBe('知识门户');
    expect(resolveEnterpriseCustomMenuLabel(normalized!.customItems![0]!, 'en'))
      .toBe('Knowledge Portal');
  });

  test('accepts only same-origin HTTPS sign-in URLs carrying a one-time code', () => {
    const menuUrl = 'https://portal.example.com/home';
    const valid = 'https://portal.example.com/sso/login?code=abcdefghijklmnopqrstuvwxyz012345&iss=https%3A%2F%2Fcogwork.example.com&target_link_uri=https%3A%2F%2Fportal.example.com%2Fhome';
    expect(isSafeEnterpriseCustomMenuLoginUrl(valid, menuUrl)).toBe(true);
    expect(isSafeEnterpriseCustomMenuLoginUrl(
      valid.replace('portal.example.com/sso', 'login.example.com/sso'),
      menuUrl,
    )).toBe(false);
    expect(isSafeEnterpriseCustomMenuLoginUrl(
      valid.replace('https://portal.example.com/sso', 'http://portal.example.com/sso'),
      menuUrl,
    )).toBe(false);
    expect(isSafeEnterpriseCustomMenuLoginUrl(
      'https://portal.example.com/sso/login?code=short',
      menuUrl,
    )).toBe(false);
    expect(isSafeEnterpriseCustomMenuLoginUrl(
      'https://portal.example.com/sso/login?code=abcdefghijklmnopqrstuvwxyz012345',
      menuUrl,
    )).toBe(false);
  });

  test('normalizes bilingual labels, safe icons and localized fallbacks', () => {
    const normalized = normalizeEnterpriseNavigationPolicy({
      version: 4,
      items: [
        {
          id: 'library',
          visible: true,
          label: ' 企业资料 ',
          labelEn: ' Enterprise Library ',
          icon: PNG_ICON,
        },
        {
          id: 'experts',
          visible: true,
          label: null,
          labelEn: 'Experts Hub',
          icon: 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+',
        },
      ],
    });
    const library = normalized?.items.find(item => item.id === EnterpriseNavigationItemId.Library);
    const experts = normalized?.items.find(item => item.id === EnterpriseNavigationItemId.Experts);
    expect(library).toMatchObject({
      label: '企业资料',
      labelEn: 'Enterprise Library',
      icon: PNG_ICON,
    });
    expect(experts?.icon).toBeUndefined();
    expect(resolveEnterpriseNavigationLabel(library, 'zh', '默认资料')).toBe('企业资料');
    expect(resolveEnterpriseNavigationLabel(library, 'en', 'Default Library')).toBe('Enterprise Library');
    expect(resolveEnterpriseNavigationLabel(experts, 'zh', '默认专家')).toBe('默认专家');
    expect(resolveEnterpriseNavigationLabel(experts, 'en', 'Default Experts')).toBe('Experts Hub');
  });

  test('treats hidden capability children or a hidden group as unavailable landing targets', () => {
    const hiddenKit = resolveEnterpriseNavigationPolicy({
      version: 1,
      items: [
        { id: 'kits', visible: false, label: null },
        { id: 'skills', visible: true, label: null },
        { id: 'connectors', visible: true, label: null },
      ],
    });
    expect(isEnterpriseLandingViewVisible(hiddenKit, 'kits')).toBe(false);
    expect(isEnterpriseLandingViewVisible(hiddenKit, 'skills')).toBe(true);
    expect(isEnterpriseLandingViewVisible(hiddenKit, 'cowork')).toBe(true);

    const hiddenGroup = resolveEnterpriseNavigationPolicy({
      version: 1,
      items: [{ id: 'capabilities', visible: false, label: null }],
    });
    expect(isEnterpriseLandingViewVisible(hiddenGroup, 'skills')).toBe(false);
    expect(isEnterpriseLandingViewVisible(hiddenGroup, 'library')).toBe(true);

    const hiddenProjects = resolveEnterpriseNavigationPolicy({
      version: 1,
      items: [{ id: 'projects', visible: false, label: null }],
    });
    expect(isEnterpriseLandingViewVisible(hiddenProjects, 'projects')).toBe(false);
    expect(isEnterpriseLandingViewVisible(hiddenProjects, 'experts')).toBe(true);
  });

  test('resolves the combined desktop capability group from legacy policy items', () => {
    expect(resolveEnterpriseCapabilityGroupVisibility(
      resolveEnterpriseNavigationPolicy(null),
    )).toEqual({
      experts: true,
      capabilities: true,
      kits: true,
      skills: true,
      connectors: true,
    });

    const hiddenCapabilities = resolveEnterpriseNavigationPolicy({
      version: 1,
      items: [
        { id: 'experts', visible: true, label: null },
        { id: 'capabilities', visible: false, label: null },
        { id: 'kits', visible: true, label: null },
        { id: 'skills', visible: true, label: null },
        { id: 'connectors', visible: true, label: null },
      ],
    });
    expect(resolveEnterpriseCapabilityGroupVisibility(hiddenCapabilities)).toEqual({
      experts: true,
      capabilities: false,
      kits: false,
      skills: false,
      connectors: false,
    });
  });
});

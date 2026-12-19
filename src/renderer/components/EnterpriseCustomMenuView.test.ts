import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';

import { i18nService } from '../services/i18n';
import EnterpriseCustomMenuView from './EnterpriseCustomMenuView';

describe('EnterpriseCustomMenuView', () => {
  test('renders the configured HTTPS page in its dedicated enterprise partition', () => {
    const originalLanguage = i18nService.getLanguage();
    i18nService.setLanguage('zh', { persist: false });
    try {
      const html = renderToStaticMarkup(React.createElement(EnterpriseCustomMenuView, {
        menu: {
          id: 'knowledge-portal',
          nameZh: '企业知识门户',
          nameEn: 'Knowledge Portal',
          url: 'https://portal.example.com/home',
          description: '制度与流程知识入口',
          icon: null,
          enabled: true,
        },
        isSidebarCollapsed: false,
        isWindows: true,
        isMac: false,
        onToggleSidebar: vi.fn(),
        onNewChat: vi.fn(),
      }));

      expect(html).toContain('data-enterprise-custom-menu-view="knowledge-portal"');
      expect(html).toContain('企业知识门户');
      expect(html).toContain('制度与流程知识入口');
      expect(html).toContain('src="https://portal.example.com/home"');
      expect(html).toContain('partition="persist:cogwork-enterprise-menu:knowledge-portal"');
      expect(html).toContain(i18nService.t('enterpriseCustomMenuReload'));
      expect(html).toContain(i18nService.t('enterpriseCustomMenuOpenExternal'));
    } finally {
      i18nService.setLanguage(originalLanguage, { persist: false });
    }
  });

  test('waits for a server-issued one-time URL instead of loading a bound menu directly', () => {
    const originalLanguage = i18nService.getLanguage();
    i18nService.setLanguage('zh', { persist: false });
    try {
      const html = renderToStaticMarkup(React.createElement(EnterpriseCustomMenuView, {
        menu: {
          id: 'knowledge-portal',
          nameZh: '企业知识门户',
          nameEn: 'Knowledge Portal',
          url: 'https://portal.example.com/home',
          description: '',
          icon: null,
          enabled: true,
          applicationId: 'app_portal',
        },
        isSidebarCollapsed: false,
        isWindows: true,
        isMac: false,
        onToggleSidebar: vi.fn(),
        onNewChat: vi.fn(),
      }));

      expect(html).toContain(i18nService.t('enterpriseCustomMenuLoading'));
      expect(html).not.toContain('src="https://portal.example.com/home"');
    } finally {
      i18nService.setLanguage(originalLanguage, { persist: false });
    }
  });
});

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';

import { i18nService } from '../services/i18n';
import EnterpriseSidebarOperationSlot from './EnterpriseSidebarOperationSlot';

describe('EnterpriseSidebarOperationSlot', () => {
  test('renders localized enterprise copy, safe navigation controls and daily dismissal', () => {
    const originalLanguage = i18nService.getLanguage();
    i18nService.setLanguage('zh', { persist: false });
    try {
      const html = renderToStaticMarkup(React.createElement(
        EnterpriseSidebarOperationSlot,
        {
          enterpriseId: 1001,
          onNavigate: vi.fn(),
          policy: {
            enabled: true,
            fallbackToPlatform: true,
            startDate: null,
            endDate: null,
            slides: [
              {
                id: 'guide',
                title: { zh: '新员工指南', en: 'New starter guide' },
                body: { zh: '了解常用工具与企业规范', en: 'Explore tools and guidance' },
                buttonLabel: { zh: '立即查看', en: 'Open guide' },
                targetType: 'internal',
                target: 'library',
              },
              {
                id: 'expert',
                title: { zh: '本周专家', en: 'Expert of the week' },
                body: { zh: '', en: '' },
                buttonLabel: { zh: '查看', en: 'Open' },
                targetType: 'external',
                target: 'https://example.com/campaign',
              },
            ],
          },
        },
      ));

      expect(html).toContain('aria-roledescription="carousel"');
      expect(html).toContain(i18nService.t('enterpriseOperationSlotLabel'));
      expect(html).toContain('新员工指南');
      expect(html).toContain('了解常用工具与企业规范');
      expect(html).toContain('立即查看');
      expect(html).toContain(i18nService.t('enterpriseOperationSlotPause'));
      expect(html).toContain(i18nService.t('sidebarCarouselPrevious'));
      expect(html).toContain(i18nService.t('sidebarCarouselNext'));
      expect(html).toContain(i18nService.t('close'));
    } finally {
      i18nService.setLanguage(originalLanguage, { persist: false });
    }
  });
});

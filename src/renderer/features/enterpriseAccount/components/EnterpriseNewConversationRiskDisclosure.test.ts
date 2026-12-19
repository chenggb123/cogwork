import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';

import { i18nService } from '../../../services/i18n';
import EnterpriseNewConversationRiskDisclosure from './EnterpriseNewConversationRiskDisclosure';

describe('EnterpriseNewConversationRiskDisclosure', () => {
  test('always shows the fixed AI prefix and renders a safe custom suffix link', () => {
    const originalLanguage = i18nService.getLanguage();
    i18nService.setLanguage('zh', { persist: false });
    try {
      const html = renderToStaticMarkup(React.createElement(
        EnterpriseNewConversationRiskDisclosure,
        {
          policy: {
            mainTitleEnabled: false,
            mainTitle: { zh: '', en: '' },
            subtitleEnabled: false,
            subtitle: { zh: '', en: '' },
            riskSuffixEnabled: true,
            riskSuffix: {
              zh: '请核对结果，详见[使用规范](https://example.com/policy)。',
              en: '',
            },
          },
        },
      ));

      expect(html).toContain('data-enterprise-risk-disclosure="true"');
      expect(html).toContain(i18nService.t('aiGeneratedDisclaimer'));
      expect(html).toContain('请核对结果，详见');
      expect(html).toContain('href="https://example.com/policy"');
      expect(html).toContain('>使用规范</a>');
    } finally {
      i18nService.setLanguage(originalLanguage, { persist: false });
    }
  });

  test('shows the fixed prefix when no enterprise suffix is configured', () => {
    const html = renderToStaticMarkup(React.createElement(
      EnterpriseNewConversationRiskDisclosure,
      {},
    ));
    expect(html).toContain(i18nService.t('aiGeneratedDisclaimer'));
    expect(html).not.toContain('<a ');
  });
});

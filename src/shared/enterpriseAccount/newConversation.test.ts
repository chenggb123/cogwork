import { describe, expect, test } from 'vitest';

import {
  EnterpriseRiskDisclosureSegmentType,
  normalizeEnterpriseNewConversationPolicy,
  parseEnterpriseRiskDisclosureSuffix,
  resolveEnterpriseNewConversationCopy,
  resolveEnterpriseRiskDisclosureSuffix,
} from './newConversation';

describe('enterprise new-conversation policy', () => {
  test('uses the current language copy and falls back to the product title per language', () => {
    const policy = {
      mainTitleEnabled: true,
      mainTitle: { zh: '企业 AI 工作台', en: '' },
      subtitleEnabled: true,
      subtitle: { zh: '从这里开始今天的工作', en: 'Start here' },
      riskSuffixEnabled: true,
      riskSuffix: { zh: '', en: '' },
    };

    expect(resolveEnterpriseNewConversationCopy(policy, 'zh', '默认标题')).toEqual({
      title: '企业 AI 工作台',
      subtitle: '从这里开始今天的工作',
    });
    expect(resolveEnterpriseNewConversationCopy(policy, 'en', 'Default title')).toEqual({
      title: 'Default title',
      subtitle: 'Start here',
    });
    expect(resolveEnterpriseNewConversationCopy(null, 'zh', '默认标题')).toEqual({
      title: '默认标题',
      subtitle: null,
    });
  });

  test('parses only http and https markdown links into actionable segments', () => {
    expect(parseEnterpriseRiskDisclosureSuffix(
      '请核对，详情见[使用规范](https://example.com/policy)。',
    )).toEqual([
      { type: EnterpriseRiskDisclosureSegmentType.Text, text: '请核对，详情见' },
      {
        type: EnterpriseRiskDisclosureSegmentType.Link,
        text: '使用规范',
        url: 'https://example.com/policy',
      },
      { type: EnterpriseRiskDisclosureSegmentType.Text, text: '。' },
    ]);
    expect(parseEnterpriseRiskDisclosureSuffix(
      '[危险](javascript:alert(1))',
    )).toEqual([
      { type: EnterpriseRiskDisclosureSegmentType.Text, text: '[危险](javascript:alert(1))' },
    ]);
  });

  test('normalizes persisted policies defensively and removes unsafe link suffixes', () => {
    const normalized = normalizeEnterpriseNewConversationPolicy({
      mainTitleEnabled: true,
      mainTitle: { zh: ` ${'字'.repeat(40)} `, en: ' Line one\nLine two ' },
      subtitleEnabled: true,
      subtitle: { zh: '副标题', en: 123 },
      riskSuffixEnabled: true,
      riskSuffix: {
        zh: '[危险](javascript:alert(1))',
        en: 'See [policy](https://example.com/policy).',
      },
    });

    expect(normalized?.mainTitle.zh).toHaveLength(30);
    expect(normalized?.mainTitle.en).toBe('Line one Line two');
    expect(normalized?.subtitle).toEqual({ zh: '副标题', en: '' });
    expect(normalized?.riskSuffix).toEqual({
      zh: '',
      en: 'See [policy](https://example.com/policy).',
    });
    expect(resolveEnterpriseRiskDisclosureSuffix(normalized, 'zh')).toBe('');
    expect(resolveEnterpriseRiskDisclosureSuffix(normalized, 'en'))
      .toBe('See [policy](https://example.com/policy).');
  });
});

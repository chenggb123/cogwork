import { describe, expect, test } from 'vitest';

import { getBlockedEnterpriseImPlatforms } from './imChannelPolicy';

describe('enterprise IM platform policy mapping', () => {
  test('maps disabled core channels to desktop platforms while leaving others available', () => {
    expect(getBlockedEnterpriseImPlatforms({
      imChannels: true,
      imWeixin: false,
      imWecom: true,
      imQq: false,
      imDingtalk: true,
      imFeishu: false,
    })).toEqual(['weixin', 'qq', 'feishu']);
  });

  test('returns no blocked platforms for missing or all-allowed policy', () => {
    expect(getBlockedEnterpriseImPlatforms(undefined)).toEqual([]);
    expect(getBlockedEnterpriseImPlatforms({
      imWeixin: true,
      imWecom: true,
      imQq: true,
      imDingtalk: true,
      imFeishu: true,
    })).toEqual([]);
  });
});

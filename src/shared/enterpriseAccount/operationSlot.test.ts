import { describe, expect, test } from 'vitest';

import {
  EnterpriseOperationSlotMode,
  EnterpriseOperationTargetType,
  getEnterpriseOperationSlotDismissKey,
  isEnterpriseOperationSlotActive,
  normalizeEnterpriseOperationSlotPolicy,
  resolveEnterpriseOperationSlideCopy,
  resolveEnterpriseOperationSlotMode,
  toLocalDateKey,
} from './operationSlot';

const validSlide = {
  id: 'guide',
  title: { zh: '新员工指南', en: 'New starter guide' },
  body: { zh: '了解常用工具', en: 'Explore everyday tools' },
  buttonLabel: { zh: '立即查看', en: 'Open guide' },
  targetType: EnterpriseOperationTargetType.Internal,
  target: 'library',
};

describe('enterprise operation-slot policy', () => {
  test('normalizes ordered slides and drops malformed or unsafe entries', () => {
    const normalized = normalizeEnterpriseOperationSlotPolicy({
      enabled: true,
      fallbackToPlatform: false,
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      slides: [
        validSlide,
        {
          ...validSlide,
          id: 'unsafe',
          targetType: EnterpriseOperationTargetType.External,
          target: 'javascript:alert(1)',
        },
        {
          ...validSlide,
          id: 'missing-translation',
          title: { zh: '只有中文', en: '' },
        },
        {
          ...validSlide,
          id: 'external',
          targetType: EnterpriseOperationTargetType.External,
          target: 'https://example.com/campaign',
        },
      ],
    });

    expect(normalized).toMatchObject({
      enabled: true,
      fallbackToPlatform: false,
      startDate: '2026-12-01',
      endDate: '2026-12-31',
    });
    expect(normalized?.slides.map(slide => slide.id)).toEqual(['guide', 'external']);
    expect(normalized?.slides[0]?.title.zh).toBe('新员工指南');
  });

  test('checks the inclusive local date window and requires enabled slides', () => {
    const policy = {
      enabled: true,
      fallbackToPlatform: true,
      startDate: '2026-12-10',
      endDate: '2026-12-12',
      slides: [validSlide],
    };
    expect(isEnterpriseOperationSlotActive(policy, '2026-12-09')).toBe(false);
    expect(isEnterpriseOperationSlotActive(policy, '2026-12-10')).toBe(true);
    expect(isEnterpriseOperationSlotActive(policy, '2026-12-12')).toBe(true);
    expect(isEnterpriseOperationSlotActive(policy, '2026-12-13')).toBe(false);
    expect(isEnterpriseOperationSlotActive({ ...policy, enabled: false }, '2026-12-10')).toBe(false);
    expect(isEnterpriseOperationSlotActive({ ...policy, slides: [] }, '2026-12-10')).toBe(false);
  });

  test('resolves enterprise, platform fallback and hidden modes', () => {
    const base = {
      enabled: true,
      fallbackToPlatform: true,
      startDate: null,
      endDate: null,
      slides: [validSlide],
    };
    expect(resolveEnterpriseOperationSlotMode(null)).toBe(EnterpriseOperationSlotMode.Platform);
    expect(resolveEnterpriseOperationSlotMode(base)).toBe(EnterpriseOperationSlotMode.Enterprise);
    expect(resolveEnterpriseOperationSlotMode({ ...base, enabled: false }))
      .toBe(EnterpriseOperationSlotMode.Platform);
    expect(resolveEnterpriseOperationSlotMode({
      ...base,
      enabled: false,
      fallbackToPlatform: false,
    })).toBe(EnterpriseOperationSlotMode.Hidden);
  });

  test('resolves localized copy and creates an account-and-day dismissal key', () => {
    expect(resolveEnterpriseOperationSlideCopy(validSlide, 'en')).toEqual({
      title: 'New starter guide',
      body: 'Explore everyday tools',
      buttonLabel: 'Open guide',
    });
    expect(getEnterpriseOperationSlotDismissKey(1001, '2026-12-15'))
      .toBe('enterprise_operation_slot.dismissed.1001.2026-12-15');
    expect(toLocalDateKey(new Date(2026, 11, 15, 12))).toBe('2026-12-15');
  });
});

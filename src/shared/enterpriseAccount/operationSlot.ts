export interface EnterpriseOperationLocalizedText {
  zh: string;
  en: string;
}

export const EnterpriseOperationTargetType = {
  Internal: 'internal',
  External: 'external',
} as const;
export type EnterpriseOperationTargetType = (
  typeof EnterpriseOperationTargetType
)[keyof typeof EnterpriseOperationTargetType];

export const EnterpriseOperationInternalView = {
  Cowork: 'cowork',
  Experts: 'experts',
  Kits: 'kits',
  Skills: 'skills',
  Connectors: 'connectors',
  ScheduledTasks: 'scheduledTasks',
  Library: 'library',
} as const;
export type EnterpriseOperationInternalView = (
  typeof EnterpriseOperationInternalView
)[keyof typeof EnterpriseOperationInternalView];

export interface EnterpriseOperationSlotSlide {
  id: string;
  title: EnterpriseOperationLocalizedText;
  body: EnterpriseOperationLocalizedText;
  buttonLabel: EnterpriseOperationLocalizedText;
  targetType: EnterpriseOperationTargetType;
  target: string;
}

export interface EnterpriseOperationSlotPolicy {
  enabled: boolean;
  fallbackToPlatform: boolean;
  startDate: string | null;
  endDate: string | null;
  slides: EnterpriseOperationSlotSlide[];
}

export const EnterpriseOperationSlotMode = {
  Enterprise: 'enterprise',
  Platform: 'platform',
  Hidden: 'hidden',
} as const;
export type EnterpriseOperationSlotMode = (
  typeof EnterpriseOperationSlotMode
)[keyof typeof EnterpriseOperationSlotMode];

export const EMPTY_ENTERPRISE_OPERATION_SLOT_POLICY: EnterpriseOperationSlotPolicy = {
  enabled: false,
  fallbackToPlatform: true,
  startDate: null,
  endDate: null,
  slides: [],
};

const internalViews = new Set<string>(Object.values(EnterpriseOperationInternalView));

const isRecord = (value: unknown): value is Record<string, unknown> => (
  !!value && typeof value === 'object' && !Array.isArray(value)
);

const sliceCodePoints = (value: string, limit: number): string => (
  Array.from(value).slice(0, limit).join('')
);

const normalizeText = (value: unknown, limit: number): string => {
  if (typeof value !== 'string') return '';
  return sliceCodePoints(value.replace(/[\r\n]+/g, ' ').trim(), limit);
};

const normalizeLocalized = (
  value: unknown,
  zhLimit: number,
  enLimit: number,
): EnterpriseOperationLocalizedText => {
  const record = isRecord(value) ? value : {};
  return {
    zh: normalizeText(record.zh, zhLimit),
    en: normalizeText(record.en, enLimit),
  };
};

const isSafeHttpUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
};

const normalizeDate = (value: unknown): string | null => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year ?? 0, (month ?? 0) - 1, day ?? 0));
  return parsed.getUTCFullYear() === year
    && parsed.getUTCMonth() + 1 === month
    && parsed.getUTCDate() === day
    ? value
    : null;
};

const normalizeSlide = (
  value: unknown,
  index: number,
): EnterpriseOperationSlotSlide | null => {
  if (!isRecord(value)) return null;
  const title = normalizeLocalized(value.title, 14, 28);
  const body = normalizeLocalized(value.body, 38, 76);
  const buttonLabel = normalizeLocalized(value.buttonLabel, 10, 20);
  if (!title.zh || !title.en || !buttonLabel.zh || !buttonLabel.en) return null;
  const targetType = value.targetType === EnterpriseOperationTargetType.External
    ? EnterpriseOperationTargetType.External
    : value.targetType === EnterpriseOperationTargetType.Internal
      ? EnterpriseOperationTargetType.Internal
      : null;
  const target = typeof value.target === 'string' ? value.target.trim() : '';
  const validTarget = targetType === EnterpriseOperationTargetType.External
    ? isSafeHttpUrl(target)
    : targetType === EnterpriseOperationTargetType.Internal && internalViews.has(target);
  if (!targetType || !validTarget) return null;
  const rawId = typeof value.id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value.id)
    ? value.id
    : `slide-${index}`;
  return {
    id: rawId,
    title,
    body,
    buttonLabel,
    targetType,
    target,
  };
};

export const normalizeEnterpriseOperationSlotPolicy = (
  value: unknown,
): EnterpriseOperationSlotPolicy | undefined => {
  if (!isRecord(value)) return undefined;
  const rawSlides = Array.isArray(value.slides) ? value.slides.slice(0, 5) : [];
  const seenIds = new Set<string>();
  const slides: EnterpriseOperationSlotSlide[] = [];
  for (const [index, rawSlide] of rawSlides.entries()) {
    const slide = normalizeSlide(rawSlide, index);
    if (!slide || seenIds.has(slide.id)) continue;
    seenIds.add(slide.id);
    slides.push(slide);
  }
  let startDate = normalizeDate(value.startDate);
  let endDate = normalizeDate(value.endDate);
  if (startDate && endDate && startDate > endDate) {
    startDate = null;
    endDate = null;
  }
  return {
    enabled: value.enabled === true,
    fallbackToPlatform: value.fallbackToPlatform !== false,
    startDate,
    endDate,
    slides,
  };
};

export const toLocalDateKey = (date: Date = new Date()): string => (
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
);

export const isEnterpriseOperationSlotActive = (
  policy: EnterpriseOperationSlotPolicy | null | undefined,
  dateKey = toLocalDateKey(),
): boolean => {
  if (!policy?.enabled || policy.slides.length === 0) return false;
  if (policy.startDate && dateKey < policy.startDate) return false;
  if (policy.endDate && dateKey > policy.endDate) return false;
  return true;
};

export const resolveEnterpriseOperationSlotMode = (
  policy: EnterpriseOperationSlotPolicy | null | undefined,
): EnterpriseOperationSlotMode => {
  if (!policy) return EnterpriseOperationSlotMode.Platform;
  if (policy.enabled) return EnterpriseOperationSlotMode.Enterprise;
  return policy.fallbackToPlatform
    ? EnterpriseOperationSlotMode.Platform
    : EnterpriseOperationSlotMode.Hidden;
};

export const getEnterpriseOperationSlotDismissKey = (
  enterpriseId: number,
  dateKey = toLocalDateKey(),
): string => `enterprise_operation_slot.dismissed.${enterpriseId}.${dateKey}`;

export const resolveEnterpriseOperationSlideCopy = (
  slide: EnterpriseOperationSlotSlide,
  language: 'zh' | 'en',
): { title: string; body: string; buttonLabel: string } => ({
  title: slide.title[language].trim(),
  body: slide.body[language].trim(),
  buttonLabel: slide.buttonLabel[language].trim(),
});

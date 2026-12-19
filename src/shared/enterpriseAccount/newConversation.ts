export interface EnterpriseLocalizedText {
  zh: string;
  en: string;
}

export interface EnterpriseNewConversationPolicy {
  mainTitleEnabled: boolean;
  mainTitle: EnterpriseLocalizedText;
  subtitleEnabled: boolean;
  subtitle: EnterpriseLocalizedText;
  riskSuffixEnabled: boolean;
  riskSuffix: EnterpriseLocalizedText;
}

export interface EnterpriseNewConversationCopy {
  title: string;
  subtitle: string | null;
}

export const EnterpriseRiskDisclosureSegmentType = {
  Text: 'text',
  Link: 'link',
} as const;
export type EnterpriseRiskDisclosureSegmentType = (
  typeof EnterpriseRiskDisclosureSegmentType
)[keyof typeof EnterpriseRiskDisclosureSegmentType];

export type EnterpriseRiskDisclosureSegment =
  | {
    type: typeof EnterpriseRiskDisclosureSegmentType.Text;
    text: string;
  }
  | {
    type: typeof EnterpriseRiskDisclosureSegmentType.Link;
    text: string;
    url: string;
  };

export const EMPTY_ENTERPRISE_NEW_CONVERSATION_POLICY: EnterpriseNewConversationPolicy = {
  mainTitleEnabled: false,
  mainTitle: { zh: '', en: '' },
  subtitleEnabled: false,
  subtitle: { zh: '', en: '' },
  riskSuffixEnabled: false,
  riskSuffix: { zh: '', en: '' },
};

const TITLE_LIMIT = 30;
const SUBTITLE_LIMIT = 50;
const RISK_SUFFIX_LIMIT = 200;
const LINK_PATTERN = /\[([^\[\]\r\n]+)\]\(([^()\r\n]+)\)/g;

const isRecord = (value: unknown): value is Record<string, unknown> => (
  !!value && typeof value === 'object' && !Array.isArray(value)
);

const sliceCodePoints = (value: string, limit: number): string => (
  Array.from(value).slice(0, limit).join('')
);

const normalizeDisplayText = (value: unknown, limit: number): string => {
  if (typeof value !== 'string') return '';
  return sliceCodePoints(value.replace(/[\r\n]+/g, ' ').trim(), limit);
};

const isSafeHttpUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
};

const hasOnlySafeLinks = (value: string): boolean => {
  let linkCount = 0;
  for (const match of value.matchAll(LINK_PATTERN)) {
    linkCount += 1;
    if (!isSafeHttpUrl((match[2] ?? '').trim())) return false;
  }
  return linkCount === (value.match(/\]\(/g)?.length ?? 0);
};

const normalizeLocalizedText = (
  value: unknown,
  limit: number,
  requireSafeLinks = false,
): EnterpriseLocalizedText => {
  const record = isRecord(value) ? value : {};
  const normalize = (item: unknown): string => {
    const text = normalizeDisplayText(item, limit);
    return requireSafeLinks && !hasOnlySafeLinks(text) ? '' : text;
  };
  return {
    zh: normalize(record.zh),
    en: normalize(record.en),
  };
};

export const normalizeEnterpriseNewConversationPolicy = (
  value: unknown,
): EnterpriseNewConversationPolicy | undefined => {
  if (!isRecord(value)) return undefined;
  return {
    mainTitleEnabled: value.mainTitleEnabled === true,
    mainTitle: normalizeLocalizedText(value.mainTitle, TITLE_LIMIT),
    subtitleEnabled: value.subtitleEnabled === true,
    subtitle: normalizeLocalizedText(value.subtitle, SUBTITLE_LIMIT),
    riskSuffixEnabled: value.riskSuffixEnabled === true,
    riskSuffix: normalizeLocalizedText(value.riskSuffix, RISK_SUFFIX_LIMIT, true),
  };
};

export const resolveEnterpriseNewConversationCopy = (
  policy: EnterpriseNewConversationPolicy | null | undefined,
  language: 'zh' | 'en',
  defaultTitle: string,
): EnterpriseNewConversationCopy => {
  if (!policy) return { title: defaultTitle, subtitle: null };
  const customTitle = policy.mainTitle[language].trim();
  const subtitle = policy.subtitle[language].trim();
  return {
    title: policy.mainTitleEnabled && customTitle ? customTitle : defaultTitle,
    subtitle: policy.subtitleEnabled && subtitle ? subtitle : null,
  };
};

export const resolveEnterpriseRiskDisclosureSuffix = (
  policy: EnterpriseNewConversationPolicy | null | undefined,
  language: 'zh' | 'en',
): string => (
  policy?.riskSuffixEnabled ? policy.riskSuffix[language].trim() : ''
);

export const parseEnterpriseRiskDisclosureSuffix = (
  value: string,
): EnterpriseRiskDisclosureSegment[] => {
  const segments: EnterpriseRiskDisclosureSegment[] = [];
  let cursor = 0;
  for (const match of value.matchAll(LINK_PATTERN)) {
    const index = match.index ?? 0;
    if (index > cursor) {
      segments.push({
        type: EnterpriseRiskDisclosureSegmentType.Text,
        text: value.slice(cursor, index),
      });
    }
    const label = match[1] ?? '';
    const url = (match[2] ?? '').trim();
    segments.push(
      isSafeHttpUrl(url)
        ? {
          type: EnterpriseRiskDisclosureSegmentType.Link,
          text: label,
          url,
        }
        : {
          type: EnterpriseRiskDisclosureSegmentType.Text,
          text: match[0],
        },
    );
    cursor = index + match[0].length;
  }
  if (cursor < value.length) {
    segments.push({
      type: EnterpriseRiskDisclosureSegmentType.Text,
      text: value.slice(cursor),
    });
  }
  return segments;
};

export const SensitiveDataAction = {
  Allow: 'allow',
  Redact: 'redact',
  Deny: 'deny',
} as const;
export type SensitiveDataAction = (
  typeof SensitiveDataAction
)[keyof typeof SensitiveDataAction];

export const EnterpriseSensitiveDataSubmissionCode = {
  ConfirmationRequired: 'ENTERPRISE_SENSITIVE_DATA_CONFIRMATION_REQUIRED',
  Blocked: 'ENTERPRISE_SENSITIVE_DATA_BLOCKED',
  ApprovalInvalid: 'ENTERPRISE_SENSITIVE_DATA_APPROVAL_INVALID',
} as const;
export type EnterpriseSensitiveDataSubmissionCode = (
  typeof EnterpriseSensitiveDataSubmissionCode
)[keyof typeof EnterpriseSensitiveDataSubmissionCode];

export interface EnterpriseSensitiveDataRule {
  id: string;
  displayName: string;
  description: string;
  regex: string;
  keywords: string[];
  entropy: number | null;
  validate: string;
  tags: string[];
  allowedActions: SensitiveDataAction[];
  enabled: boolean;
}

export interface EnterpriseSensitiveDataRuleMatch {
  ruleId: string;
  displayName: string;
  allowedActions: SensitiveDataAction[];
  count: number;
}

export interface EnterpriseSensitiveDataEvaluation {
  matches: EnterpriseSensitiveDataRuleMatch[];
  allowedActions: SensitiveDataAction[];
  redactedText: string;
}

export interface EnterpriseSensitiveDataChallenge {
  token: string;
  matches: Array<Pick<EnterpriseSensitiveDataRuleMatch, 'ruleId' | 'displayName' | 'count'>>;
  allowedActions: SensitiveDataAction[];
}

export type EnterpriseSensitiveDataSubmissionNotice =
  | EnterpriseSensitiveDataChallenge
  | {
    matches: EnterpriseSensitiveDataChallenge['matches'];
    allowedActions: SensitiveDataAction[];
  };

export interface EnterpriseSensitiveDataApproval {
  token: string;
  action: typeof SensitiveDataAction.Allow | typeof SensitiveDataAction.Redact;
}

const isRecord = (value: unknown): value is Record<string, unknown> => (
  value !== null && typeof value === 'object' && !Array.isArray(value)
);

const isAction = (value: unknown): value is SensitiveDataAction => (
  value === SensitiveDataAction.Allow
  || value === SensitiveDataAction.Redact
  || value === SensitiveDataAction.Deny
);

const canonicalAllowedActions = (
  value: readonly SensitiveDataAction[],
): SensitiveDataAction[] => {
  const unique = new Set(value);
  if (unique.has(SensitiveDataAction.Allow)) {
    return [SensitiveDataAction.Allow, SensitiveDataAction.Redact, SensitiveDataAction.Deny];
  }
  if (unique.has(SensitiveDataAction.Redact)) {
    return [SensitiveDataAction.Redact, SensitiveDataAction.Deny];
  }
  return [SensitiveDataAction.Deny];
};

const normalizeRule = (value: unknown): EnterpriseSensitiveDataRule | null => {
  if (!isRecord(value)) return null;
  const id = typeof value.id === 'string' ? value.id.trim().slice(0, 100) : '';
  const regex = typeof value.regex === 'string' ? value.regex.trim().slice(0, 1000) : '';
  if (!id || !regex || !Array.isArray(value.allowedActions)) return null;
  const actions = value.allowedActions.filter(isAction);
  if (actions.length === 0) return null;
  try {
    new RegExp(regex, 'u');
  } catch {
    return null;
  }
  const rawEntropy = value.entropy;
  const entropy = typeof rawEntropy === 'number' && Number.isFinite(rawEntropy)
    && rawEntropy >= 0 && rawEntropy <= 8
    ? rawEntropy
    : null;
  const strings = (raw: unknown, max: number, maxLength: number): string[] => (
    Array.isArray(raw)
      ? [...new Set(raw
        .filter((item): item is string => typeof item === 'string')
        .map(item => item.trim().slice(0, maxLength))
        .filter(Boolean))]
        .slice(0, max)
      : []
  );
  return {
    id,
    displayName: typeof value.displayName === 'string' && value.displayName.trim()
      ? value.displayName.trim().slice(0, 100)
      : id,
    description: typeof value.description === 'string' ? value.description.trim().slice(0, 500) : '',
    regex,
    keywords: strings(value.keywords, 50, 100),
    entropy,
    validate: typeof value.validate === 'string' ? value.validate.trim().slice(0, 100) : '',
    tags: strings(value.tags, 30, 50),
    allowedActions: canonicalAllowedActions(actions),
    enabled: value.enabled !== false,
  };
};

export const normalizeEnterpriseSensitiveDataRules = (
  value: unknown,
): EnterpriseSensitiveDataRule[] => (
  Array.isArray(value)
    ? value.slice(0, 50)
      .map(normalizeRule)
      .filter((rule): rule is EnterpriseSensitiveDataRule => rule !== null)
    : []
);

const shannonEntropy = (value: string): number => {
  const characters = [...value];
  if (characters.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const character of characters) {
    counts.set(character, (counts.get(character) ?? 0) + 1);
  }
  let entropy = 0;
  for (const count of counts.values()) {
    const probability = count / characters.length;
    entropy -= probability * Math.log2(probability);
  }
  return entropy;
};

const passesLuhn = (value: string): boolean => {
  const digits = value.replace(/\D/gu, '');
  if (digits.length < 12 || digits.length > 19) return false;
  let sum = 0;
  let double = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = Number(digits[index]);
    if (!Number.isInteger(digit)) return false;
    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    double = !double;
  }
  return sum % 10 === 0;
};

const intersectAllowedActions = (
  current: SensitiveDataAction[],
  next: readonly SensitiveDataAction[],
): SensitiveDataAction[] => {
  const allowed = new Set(next);
  return canonicalAllowedActions(current.filter(action => allowed.has(action)));
};

const applyRedactions = (
  text: string,
  ranges: Array<{ start: number; end: number }>,
): string => {
  const sorted = [...ranges].sort((left, right) => (
    left.start - right.start || right.end - left.end
  ));
  const merged: Array<{ start: number; end: number }> = [];
  for (const range of sorted) {
    const previous = merged[merged.length - 1];
    if (previous && range.start <= previous.end) {
      previous.end = Math.max(previous.end, range.end);
    } else {
      merged.push({ ...range });
    }
  }
  let result = text;
  for (let index = merged.length - 1; index >= 0; index -= 1) {
    const range = merged[index]!;
    result = `${result.slice(0, range.start)}[REDACTED]${result.slice(range.end)}`;
  }
  return result;
};

export const evaluateEnterpriseSensitiveDataPolicy = (
  policy: {
    sensitiveEnabled?: boolean;
    sensitiveRules?: EnterpriseSensitiveDataRule[];
  } | null | undefined,
  text: string,
): EnterpriseSensitiveDataEvaluation | null => {
  if (!policy?.sensitiveEnabled || !text || !policy.sensitiveRules?.length) return null;
  const lowerText = text.toLowerCase();
  const activeRules = policy.sensitiveRules.filter(rule => rule.enabled);
  if (activeRules.length === 0) return null;
  const matches: EnterpriseSensitiveDataRuleMatch[] = [];
  const ranges: Array<{ start: number; end: number }> = [];
  let allowedActions: SensitiveDataAction[] = [
    SensitiveDataAction.Allow,
    SensitiveDataAction.Redact,
    SensitiveDataAction.Deny,
  ];

  for (const rule of activeRules) {
    if (
      rule.keywords.length > 0
      && !rule.keywords.some(keyword => lowerText.includes(keyword.toLowerCase()))
    ) continue;
    let regex: RegExp;
    try {
      regex = new RegExp(rule.regex, 'gu');
    } catch {
      continue;
    }
    let count = 0;
    for (const match of text.matchAll(regex)) {
      const value = match[0];
      const start = match.index;
      if (!value || start === undefined) continue;
      if (rule.entropy !== null && shannonEntropy(value) < rule.entropy) continue;
      if (rule.validate === 'luhn' && !passesLuhn(value)) continue;
      ranges.push({ start, end: start + value.length });
      count += 1;
      if (count >= 1000) break;
    }
    if (count === 0) continue;
    allowedActions = intersectAllowedActions(allowedActions, rule.allowedActions);
    matches.push({
      ruleId: rule.id,
      displayName: rule.displayName,
      allowedActions: [...rule.allowedActions],
      count,
    });
  }
  if (matches.length === 0) return null;
  return {
    matches,
    allowedActions,
    redactedText: applyRedactions(text, ranges),
  };
};

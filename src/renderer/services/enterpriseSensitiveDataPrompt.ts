import {
  type EnterpriseSensitiveDataApproval,
  type EnterpriseSensitiveDataChallenge,
  EnterpriseSensitiveDataSubmissionCode,
  type EnterpriseSensitiveDataSubmissionNotice,
  SensitiveDataAction,
} from '../../shared/enterpriseAccount/sensitiveDataPolicy';

export type EnterpriseSensitiveDataPromptDecision = typeof SensitiveDataAction.Allow
  | typeof SensitiveDataAction.Redact
  | null;

interface PendingPrompt {
  challenge: EnterpriseSensitiveDataChallenge;
  resolve: (decision: EnterpriseSensitiveDataPromptDecision) => void;
}

const pending: PendingPrompt[] = [];
const listeners = new Set<() => void>();

const emit = (): void => {
  for (const listener of listeners) listener();
};

export const subscribeEnterpriseSensitiveDataPrompt = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const getEnterpriseSensitiveDataPrompt = (): EnterpriseSensitiveDataChallenge | null => (
  pending[0]?.challenge ?? null
);

export const requestEnterpriseSensitiveDataDecision = (
  challenge: EnterpriseSensitiveDataChallenge,
): Promise<EnterpriseSensitiveDataPromptDecision> => new Promise(resolve => {
  pending.push({ challenge, resolve });
  emit();
});

export const resolveEnterpriseSensitiveDataPrompt = (
  decision: EnterpriseSensitiveDataPromptDecision,
): void => {
  const current = pending.shift();
  if (!current) return;
  current.resolve(decision);
  emit();
};

export async function retryAfterEnterpriseSensitiveDataConfirmation<
  T extends {
    code?: string;
    enterpriseSensitiveData?: EnterpriseSensitiveDataSubmissionNotice;
  },
>(
  result: T,
  retry: (approval: EnterpriseSensitiveDataApproval) => Promise<T>,
  cancelled: T,
): Promise<T> {
  if (
    result.code !== EnterpriseSensitiveDataSubmissionCode.ConfirmationRequired
    || !result.enterpriseSensitiveData
    || !('token' in result.enterpriseSensitiveData)
  ) return result;
  const challenge = result.enterpriseSensitiveData;
  const decision = await requestEnterpriseSensitiveDataDecision(challenge);
  if (
    decision !== SensitiveDataAction.Allow
    && decision !== SensitiveDataAction.Redact
  ) return cancelled;
  return retry({ token: challenge.token, action: decision });
}

export const resetEnterpriseSensitiveDataPromptForTests = (): void => {
  while (pending.length > 0) pending.shift()?.resolve(null);
  emit();
};

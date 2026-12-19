import { afterEach, describe, expect, test, vi } from 'vitest';

import {
  type EnterpriseSensitiveDataChallenge,
  SensitiveDataAction,
} from '../../shared/enterpriseAccount/sensitiveDataPolicy';
import {
  getEnterpriseSensitiveDataPrompt,
  requestEnterpriseSensitiveDataDecision,
  resetEnterpriseSensitiveDataPromptForTests,
  resolveEnterpriseSensitiveDataPrompt,
  subscribeEnterpriseSensitiveDataPrompt,
} from './enterpriseSensitiveDataPrompt';

const challenge = (token: string): EnterpriseSensitiveDataChallenge => ({
  token,
  matches: [{ ruleId: 'key', displayName: '企业密钥', count: 1 }],
  allowedActions: [SensitiveDataAction.Redact, SensitiveDataAction.Deny],
});

afterEach(() => {
  resetEnterpriseSensitiveDataPromptForTests();
});

describe('enterprise sensitive data prompt queue', () => {
  test('queues concurrent confirmations and resolves each one independently', async () => {
    const listener = vi.fn();
    const unsubscribe = subscribeEnterpriseSensitiveDataPrompt(listener);
    const first = requestEnterpriseSensitiveDataDecision(challenge('one'));
    const second = requestEnterpriseSensitiveDataDecision(challenge('two'));
    expect(getEnterpriseSensitiveDataPrompt()?.token).toBe('one');
    expect(listener).toHaveBeenCalledTimes(2);

    resolveEnterpriseSensitiveDataPrompt(SensitiveDataAction.Redact);
    await expect(first).resolves.toBe(SensitiveDataAction.Redact);
    expect(getEnterpriseSensitiveDataPrompt()?.token).toBe('two');

    resolveEnterpriseSensitiveDataPrompt(null);
    await expect(second).resolves.toBeNull();
    expect(getEnterpriseSensitiveDataPrompt()).toBeNull();
    unsubscribe();
  });
});

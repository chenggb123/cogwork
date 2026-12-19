import { describe, expect, test, vi } from 'vitest';

import type { EnterpriseSandboxPolicy } from '../../shared/enterpriseAccount/sandboxPolicy';
import { EnterpriseBrowserNetworkPolicy } from './browserNetworkPolicy';

const policy = (): EnterpriseSandboxPolicy => ({
  policyId: 'policy-1',
  policyName: '研发网络策略',
  enabled: true,
  fileRules: [],
  commandRules: [],
  networkRules: [
    { domain: 'docs.example.com', action: 'allow' },
    { domain: '*.evil.com', action: 'deny' },
    { domain: 'paste.example.net', action: 'ask' },
  ],
});

const createGate = (
  overrides: Partial<ConstructorParameters<typeof EnterpriseBrowserNetworkPolicy>[0]> = {},
) => {
  const allowLabel = '允许继续';
  const onDecision = vi.fn();
  const askUser = vi.fn(async () => ({
    behavior: 'allow' as const,
    answers: { '是否允许访问 https://paste.example.net？': allowLabel },
  }));
  const gate = new EnterpriseBrowserNetworkPolicy({
    getPolicy: () => policy(),
    askUser,
    resolveSessionKey: sessionId => sessionId ? `key-${sessionId}` : undefined,
    translate: (key, params) => {
      if (key === 'enterpriseBrowserNetworkAllow') return allowLabel;
      if (key === 'enterpriseBrowserNetworkDeny') return '拒绝';
      if (key === 'enterpriseBrowserNetworkQuestion') {
        return `是否允许访问 ${params?.origin}？`;
      }
      return key;
    },
    onDecision,
    ...overrides,
  });
  return { gate, askUser, onDecision };
};

describe('EnterpriseBrowserNetworkPolicy', () => {
  test('allows, denies and reports matching browser requests', async () => {
    const { gate, onDecision } = createGate();
    await expect(gate.authorize('https://docs.example.com/guide', {
      sessionId: 'session-a',
    })).resolves.toEqual({ allowed: true });
    await expect(gate.authorize('https://files.evil.com/upload', {
      sessionId: 'session-a',
    })).resolves.toEqual({
      allowed: false,
      reason: expect.stringContaining('*.evil.com'),
    });
    expect(onDecision).toHaveBeenCalledTimes(2);
    await gate.authorize('https://docs.example.com/another', { sessionId: 'session-a' });
    expect(onDecision).toHaveBeenCalledTimes(2);
  });

  test('asks once per session and origin, sharing concurrent approvals', async () => {
    let resolveApproval!: (value: {
      behavior: 'allow';
      answers: Record<string, string>;
    }) => void;
    const askUser = vi.fn(() => new Promise<{
      behavior: 'allow';
      answers: Record<string, string>;
    }>(resolve => {
      resolveApproval = resolve;
    }));
    const { gate, onDecision } = createGate({ askUser });

    const first = gate.authorize('https://paste.example.net/one', { sessionId: 'session-a' });
    const second = gate.authorize('https://paste.example.net/two', { sessionId: 'session-a' });
    await vi.waitFor(() => expect(askUser).toHaveBeenCalledTimes(1));
    expect(askUser).toHaveBeenCalledWith(
      [expect.objectContaining({
        question: '是否允许访问 https://paste.example.net？',
        options: [
          expect.objectContaining({ label: '允许继续' }),
          expect.objectContaining({ label: '拒绝' }),
        ],
      })],
      120_000,
      {
        sessionKey: 'key-session-a',
        signal: undefined,
        localOnly: true,
      },
    );
    resolveApproval({
      behavior: 'allow',
      answers: { '是否允许访问 https://paste.example.net？': '允许继续' },
    });
    await expect(first).resolves.toEqual({ allowed: true });
    await expect(second).resolves.toEqual({ allowed: true });
    await expect(gate.authorize('https://paste.example.net/three', {
      sessionId: 'session-a',
    })).resolves.toEqual({ allowed: true });
    expect(askUser).toHaveBeenCalledTimes(1);
    expect(onDecision).toHaveBeenCalledTimes(1);
  });

  test('blocks when approval is denied and does not reuse it for another session', async () => {
    const askUser = vi.fn(async () => ({
      behavior: 'deny' as const,
      answers: {},
    }));
    const { gate } = createGate({ askUser });
    await expect(gate.authorize('https://paste.example.net/a', {
      sessionId: 'session-a',
    })).resolves.toEqual({
      allowed: false,
      reason: expect.stringContaining('未获批准'),
    });
    await expect(gate.authorize('https://paste.example.net/a', {
      sessionId: 'session-b',
    })).resolves.toEqual({ allowed: false, reason: expect.any(String) });
    expect(askUser).toHaveBeenCalledTimes(2);
  });

  test('does nothing without an active policy and rejects aborted signals', async () => {
    const { gate, onDecision } = createGate({ getPolicy: () => undefined });
    await expect(gate.authorize('https://files.evil.com')).resolves.toEqual({ allowed: true });
    expect(onDecision).not.toHaveBeenCalled();

    const controller = new AbortController();
    controller.abort();
    const active = createGate().gate;
    await expect(active.authorize('https://docs.example.com', {
      signal: controller.signal,
    })).resolves.toEqual({
      allowed: false,
      reason: 'Browser network access was cancelled.',
    });
  });
});

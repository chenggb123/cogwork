import { describe, expect, test } from 'vitest';

import {
  EnterpriseSensitiveDataSubmissionCode,
  EnterpriseSensitiveDataSubmissionGuard,
} from './sensitiveDataSubmissionGuard';

const policy = {
  sensitiveEnabled: true,
  sensitiveRules: [{
    id: 'company-key',
    displayName: '企业访问密钥',
    description: '',
    regex: 'AKID[0-9A-Za-z]{8,}',
    keywords: ['AKID'],
    entropy: null,
    validate: '',
    tags: [],
    allowedActions: ['allow', 'redact', 'deny'] as const,
    enabled: true,
  }],
};

describe('enterprise sensitive data submission guard', () => {
  test('challenges a match once and accepts approval with the same prompt and scope', () => {
    const guard = new EnterpriseSensitiveDataSubmissionGuard();
    const prompt = '分析 AKID12345678';
    const first = guard.prepare({ policy, prompt, scope: 'start:one' });
    expect(first).toMatchObject({
      status: 'challenge',
      code: EnterpriseSensitiveDataSubmissionCode.ConfirmationRequired,
      challenge: {
        matches: [{ ruleId: 'company-key', displayName: '企业访问密钥', count: 1 }],
        allowedActions: ['allow', 'redact', 'deny'],
      },
    });
    if (first.status !== 'challenge') throw new Error('expected challenge');
    const approved = guard.prepare({
      policy,
      prompt,
      scope: 'start:one',
      approval: { token: first.challenge.token, action: 'allow' },
    });
    expect(approved).toEqual({ status: 'allow', prompt });

    const replay = guard.prepare({
      policy,
      prompt,
      scope: 'start:one',
      approval: { token: first.challenge.token, action: 'allow' },
    });
    expect(replay).toMatchObject({
      status: 'blocked',
      code: EnterpriseSensitiveDataSubmissionCode.ApprovalInvalid,
    });
  });

  test('redacts the outbound prompt before allowing it through', () => {
    const guard = new EnterpriseSensitiveDataSubmissionGuard();
    const first = guard.prepare({
      policy,
      prompt: '密钥 AKID12345678 是否可用？',
      scope: 'continue:s1:sub1',
    });
    if (first.status !== 'challenge') throw new Error('expected challenge');
    const approved = guard.prepare({
      policy,
      prompt: '密钥 AKID12345678 是否可用？',
      scope: 'continue:s1:sub1',
      approval: { token: first.challenge.token, action: 'redact' },
    });
    expect(approved).toEqual({
      status: 'allow',
      prompt: '密钥 [REDACTED] 是否可用？',
    });
  });

  test('challenges and redacts multiple text segments under one approval', () => {
    const guard = new EnterpriseSensitiveDataSubmissionGuard();
    const segments = ['主消息 AKID12345678', '引用内容 AKID87654321'];
    const first = guard.prepareSegments({
      policy,
      segments,
      scope: 'side-chat:p:sc:sub',
    });
    if (first.status !== 'challenge') throw new Error('expected challenge');
    expect(first.challenge.matches).toEqual([
      expect.objectContaining({ ruleId: 'company-key', count: 2 }),
    ]);
    expect(guard.prepareSegments({
      policy,
      segments,
      scope: 'side-chat:p:sc:sub',
      approval: { token: first.challenge.token, action: 'redact' },
    })).toEqual({
      status: 'allow',
      segments: ['主消息 [REDACTED]', '引用内容 [REDACTED]'],
    });
  });

  test('blocks deny-only rules and rejects a token reused for different content or scope', () => {
    const guard = new EnterpriseSensitiveDataSubmissionGuard();
    const denyOnly = {
      sensitiveEnabled: true,
      sensitiveRules: [{ ...policy.sensitiveRules[0]!, allowedActions: ['deny'] }],
    };
    expect(guard.prepare({
      policy: denyOnly,
      prompt: 'AKID12345678',
      scope: 'start:deny',
    })).toMatchObject({
      status: 'blocked',
      code: EnterpriseSensitiveDataSubmissionCode.Blocked,
    });

    const first = guard.prepare({ policy, prompt: 'AKID12345678', scope: 'start:a' });
    if (first.status !== 'challenge') throw new Error('expected challenge');
    expect(guard.prepare({
      policy,
      prompt: 'AKID87654321',
      scope: 'start:a',
      approval: { token: first.challenge.token, action: 'redact' },
    })).toMatchObject({
      status: 'blocked',
      code: EnterpriseSensitiveDataSubmissionCode.ApprovalInvalid,
    });
  });

  test('automatically redacts background prompts and blocks deny-only policies', () => {
    const guard = new EnterpriseSensitiveDataSubmissionGuard();
    const audits: Array<Record<string, unknown>> = [];
    guard.setAuditHandler(event => audits.push(event));
    expect(guard.prepareBackgroundSegments({
      policy,
      segments: ['定时任务 AKID12345678', '引用 AKID87654321'],
      scope: 'scheduled:t1',
    })).toEqual({
      status: 'allow',
      segments: ['定时任务 [REDACTED]', '引用 [REDACTED]'],
      redacted: true,
    });
    const denyOnly = {
      sensitiveEnabled: true,
      sensitiveRules: [{ ...policy.sensitiveRules[0]!, allowedActions: ['deny'] }],
    };
    expect(guard.prepareBackgroundSegments({
      policy: denyOnly,
      segments: ['定时任务 AKID12345678'],
      scope: 'scheduled:t2',
    })).toMatchObject({
      status: 'blocked',
      code: EnterpriseSensitiveDataSubmissionCode.Blocked,
    });
    expect(audits).toEqual([
      expect.objectContaining({
        category: 'sensitive_data',
        action: 'redact',
        surface: 'background',
        ruleNames: ['企业访问密钥'],
        occurrenceCount: 2,
      }),
      expect.objectContaining({
        category: 'sensitive_data',
        action: 'deny',
        surface: 'background',
        occurrenceCount: 1,
      }),
    ]);
  });
});

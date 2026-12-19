import { describe, expect, test } from 'vitest';

import { normalizeEnterpriseSandboxPolicy } from './sandboxPolicy';
import {
  type EnterpriseSensitiveDataRule,
  evaluateEnterpriseSensitiveDataPolicy,
  normalizeEnterpriseSensitiveDataRules,
} from './sensitiveDataPolicy';

const rule = (
  overrides: Partial<EnterpriseSensitiveDataRule> = {},
): EnterpriseSensitiveDataRule => ({
  id: 'company-key',
  displayName: '企业访问密钥',
  description: '',
  regex: 'AKID[0-9A-Za-z]{8,}',
  keywords: ['AKID'],
  entropy: null,
  validate: '',
  tags: [],
  allowedActions: ['redact', 'deny'],
  enabled: true,
  ...overrides,
});

describe('enterprise sensitive data evaluation', () => {
  test('finds keyword-prefiltered matches and builds a redacted prompt', () => {
    const result = evaluateEnterpriseSensitiveDataPolicy({
      sensitiveEnabled: true,
      sensitiveRules: [rule()],
    }, '请分析 AKID12345678 和 AKIDABCDEFGH 两把密钥');
    expect(result).toMatchObject({
      matches: [{
        ruleId: 'company-key',
        displayName: '企业访问密钥',
        count: 2,
      }],
      allowedActions: ['redact', 'deny'],
    });
    expect(result?.redactedText).toBe('请分析 [REDACTED] 和 [REDACTED] 两把密钥');
    expect(result?.redactedText).not.toContain('AKID');
  });

  test('intersects allowed actions across matched rules and can become deny-only', () => {
    const result = evaluateEnterpriseSensitiveDataPolicy({
      sensitiveEnabled: true,
      sensitiveRules: [
        rule({ allowedActions: ['allow', 'redact', 'deny'] }),
        rule({
          id: 'exact-key',
          displayName: '指定密钥',
          keywords: [],
          allowedActions: ['deny'],
        }),
      ],
    }, 'AKID12345678');
    expect(result?.allowedActions).toEqual(['deny']);
    expect(result?.matches).toHaveLength(2);
  });

  test('applies entropy and Luhn validators', () => {
    const entropyRule = rule({
      id: 'high-entropy',
      regex: '[A-Za-z0-9]{12}',
      keywords: [],
      entropy: 3.2,
      allowedActions: ['allow', 'redact', 'deny'],
    });
    expect(evaluateEnterpriseSensitiveDataPolicy({
      sensitiveEnabled: true,
      sensitiveRules: [entropyRule],
    }, 'aaaaaaaaaaaa')).toBeNull();
    expect(evaluateEnterpriseSensitiveDataPolicy({
      sensitiveEnabled: true,
      sensitiveRules: [entropyRule],
    }, 'aB3dE7gH9jK2')).not.toBeNull();

    const cardRule = rule({
      id: 'card-number',
      regex: '[0-9 ]{12,24}',
      keywords: [],
      validate: 'luhn',
      allowedActions: ['deny'],
    });
    expect(evaluateEnterpriseSensitiveDataPolicy({
      sensitiveEnabled: true,
      sensitiveRules: [cardRule],
    }, '4242424242424242')).not.toBeNull();
    expect(evaluateEnterpriseSensitiveDataPolicy({
      sensitiveEnabled: true,
      sensitiveRules: [cardRule],
    }, '4242424242424243')).toBeNull();
  });

  test('normalizes only supported rules from enterprise context payloads', () => {
    const normalized = normalizeEnterpriseSandboxPolicy({
      enabled: false,
      fileRules: [],
      commandRules: [],
      networkRules: [],
      sensitiveEnabled: true,
      sensitiveRules: [
        rule({ allowedActions: ['allow', 'redact', 'deny'] }),
        rule({ id: 'invalid', regex: '(' }),
      ],
    });
    expect(normalized?.sensitiveEnabled).toBe(true);
    expect(normalized?.sensitiveRules).toHaveLength(1);
    expect(normalizeEnterpriseSensitiveDataRules([
      rule({ allowedActions: ['redact', 'allow', 'deny'] }),
    ])[0]?.allowedActions).toEqual(['allow', 'redact', 'deny']);
  });

  test('normalizes deletion protection and runtime toggles with safe defaults', () => {
    const normalized = normalizeEnterpriseSandboxPolicy({
      enabled: true,
      fileRules: [],
      commandRules: [],
      networkRules: [],
      deletionProtectionEnabled: true,
      batchDeleteApprovalThreshold: 35,
      runtimeEnabled: false,
      runtimeTools: {
        node: false,
        python: true,
        brokeredShell: false,
      },
    });
    expect(normalized).toMatchObject({
      deletionProtectionEnabled: true,
      batchDeleteApprovalThreshold: 35,
      runtimeEnabled: false,
      runtimeTools: {
        node: false,
        python: true,
        gitBash: true,
        brokeredShell: false,
      },
    });
    expect(normalizeEnterpriseSandboxPolicy({
      enabled: true,
      fileRules: [],
      commandRules: [],
      networkRules: [],
      batchDeleteApprovalThreshold: 0,
    })?.batchDeleteApprovalThreshold).toBe(20);
  });
});

import { createHash, randomBytes } from 'node:crypto';

import {
  EnterpriseClientSecurityEventAction,
  EnterpriseClientSecurityEventCategory,
  type EnterpriseClientSecurityEventInput,
} from '../../shared/enterpriseAccount/securityEvents';
import {
  type EnterpriseSensitiveDataApproval,
  type EnterpriseSensitiveDataChallenge,
  type EnterpriseSensitiveDataRuleMatch,
  EnterpriseSensitiveDataSubmissionCode,
  evaluateEnterpriseSensitiveDataPolicy,
  type SensitiveDataAction,
} from '../../shared/enterpriseAccount/sensitiveDataPolicy';

export { EnterpriseSensitiveDataSubmissionCode };

interface ChallengeRecord {
  fingerprint: string;
  redactedSegments: string[];
  allowedActions: SensitiveDataAction[];
  scope: string;
  expiresAt: number;
}

export type EnterpriseSensitiveDataGuardResult =
  | { status: 'allow'; prompt: string }
  | {
    status: 'challenge';
    code: typeof EnterpriseSensitiveDataSubmissionCode.ConfirmationRequired;
    challenge: EnterpriseSensitiveDataChallenge;
  }
  | {
    status: 'blocked';
    code: typeof EnterpriseSensitiveDataSubmissionCode.Blocked
      | typeof EnterpriseSensitiveDataSubmissionCode.ApprovalInvalid;
    matches: EnterpriseSensitiveDataRuleMatch[];
    allowedActions: SensitiveDataAction[];
  };

export type EnterpriseSensitiveDataSegmentsGuardResult =
  | { status: 'allow'; segments: string[] }
  | Extract<EnterpriseSensitiveDataGuardResult, { status: 'challenge' | 'blocked' }>;

export type EnterpriseSensitiveDataBackgroundResult =
  | { status: 'allow'; segments: string[]; redacted: boolean }
  | Extract<EnterpriseSensitiveDataGuardResult, { status: 'blocked' }>;

const fingerprint = (scope: string, segments: readonly string[]): string => {
  const hash = createHash('sha256').update(scope);
  for (const segment of segments) hash.update(`\0${segment.length}:`).update(segment);
  return hash.digest('hex');
};

const intersectAllowedActions = (
  current: SensitiveDataAction[],
  next: readonly SensitiveDataAction[],
): SensitiveDataAction[] => {
  const allowed = new Set(current.filter(action => next.includes(action)));
  if (allowed.has('allow')) return ['allow', 'redact', 'deny'];
  if (allowed.has('redact')) return ['redact', 'deny'];
  return ['deny'];
};

export class EnterpriseSensitiveDataSubmissionGuard {
  private readonly challenges = new Map<string, ChallengeRecord>();
  private readonly now: () => number;
  private readonly ttlMs: number;
  private auditHandler?: (event: EnterpriseClientSecurityEventInput) => void;

  constructor(options: { now?: () => number; ttlMs?: number } = {}) {
    this.now = options.now ?? Date.now;
    this.ttlMs = options.ttlMs ?? 5 * 60_000;
  }

  setAuditHandler(handler?: (event: EnterpriseClientSecurityEventInput) => void): void {
    this.auditHandler = handler;
  }

  prepare(input: {
    policy: {
      policyName?: string;
      sensitiveEnabled?: boolean;
      sensitiveRules?: import('../../shared/enterpriseAccount/sensitiveDataPolicy').EnterpriseSensitiveDataRule[];
    } | null | undefined;
    prompt: string;
    scope: string;
    approval?: EnterpriseSensitiveDataApproval;
  }): EnterpriseSensitiveDataGuardResult {
    const result = this.prepareSegments({
      policy: input.policy,
      segments: [input.prompt],
      scope: input.scope,
      approval: input.approval,
    });
    if (result.status === 'allow') {
      return { status: 'allow', prompt: result.segments[0] ?? input.prompt };
    }
    return result;
  }

  prepareSegments(input: {
    policy: {
      policyName?: string;
      sensitiveEnabled?: boolean;
      sensitiveRules?: import('../../shared/enterpriseAccount/sensitiveDataPolicy').EnterpriseSensitiveDataRule[];
    } | null | undefined;
    segments: string[];
    scope: string;
    approval?: EnterpriseSensitiveDataApproval;
  }): EnterpriseSensitiveDataSegmentsGuardResult {
    this.pruneExpired();
    const evaluations = input.segments.map(segment => (
      segment ? evaluateEnterpriseSensitiveDataPolicy(input.policy, segment) : null
    ));
    const matched = evaluations.filter((evaluation): evaluation is NonNullable<typeof evaluation> => (
      evaluation !== null
    ));
    if (matched.length === 0) return { status: 'allow', segments: input.segments };
    let allowedActions: SensitiveDataAction[] = ['allow', 'redact', 'deny'];
    for (const evaluation of matched) {
      allowedActions = intersectAllowedActions(allowedActions, evaluation.allowedActions);
    }
    const aggregatedMatches = new Map<string, EnterpriseSensitiveDataRuleMatch>();
    for (const evaluation of matched) {
      for (const match of evaluation.matches) {
        const current = aggregatedMatches.get(match.ruleId);
        aggregatedMatches.set(match.ruleId, current ? {
          ...current,
          count: current.count + match.count,
        } : { ...match, allowedActions: [...match.allowedActions] });
      }
    }
    const matches = [...aggregatedMatches.values()];
    if (allowedActions.length === 1 && allowedActions[0] === 'deny') {
      this.recordAudit(
        input.scope,
        EnterpriseClientSecurityEventAction.Deny,
        '命中仅禁止的敏感数据规则，内容未发送。',
        matches,
        input.policy?.policyName ?? null,
      );
      return {
        status: 'blocked',
        code: EnterpriseSensitiveDataSubmissionCode.Blocked,
        matches,
        allowedActions,
      };
    }
    if (!input.approval) {
      const token = randomBytes(24).toString('base64url');
      const contentFingerprint = fingerprint(input.scope, input.segments);
      const redactedSegments = input.segments.map((segment, index) => (
        evaluations[index]?.redactedText ?? segment
      ));
      this.challenges.set(token, {
        fingerprint: contentFingerprint,
        redactedSegments,
        allowedActions,
        scope: input.scope,
        expiresAt: this.now() + this.ttlMs,
      });
      return {
        status: 'challenge',
        code: EnterpriseSensitiveDataSubmissionCode.ConfirmationRequired,
        challenge: {
          token,
          matches: matches.map(({ ruleId, displayName, count }) => ({
            ruleId,
            displayName,
            count,
          })),
          allowedActions,
        },
      };
    }
    const record = this.challenges.get(input.approval.token);
    this.challenges.delete(input.approval.token);
    if (
      !record
      || record.expiresAt < this.now()
      || record.scope !== input.scope
      || record.fingerprint !== fingerprint(input.scope, input.segments)
      || !record.allowedActions.includes(input.approval.action)
      || (input.approval.action !== 'allow' && input.approval.action !== 'redact')
    ) {
      return {
        status: 'blocked',
        code: EnterpriseSensitiveDataSubmissionCode.ApprovalInvalid,
        matches,
        allowedActions,
      };
    }
    const approvedAction = input.approval.action === 'redact'
      ? EnterpriseClientSecurityEventAction.Redact
      : EnterpriseClientSecurityEventAction.Allow;
    this.recordAudit(
      input.scope,
      approvedAction,
      approvedAction === EnterpriseClientSecurityEventAction.Redact
        ? '敏感数据规则已确认并脱敏后发送。'
        : '敏感数据规则已确认并允许原始内容发送。',
      matches,
      input.policy?.policyName ?? null,
    );
    return {
      status: 'allow',
      segments: input.approval.action === 'redact' ? record.redactedSegments : input.segments,
    };
  }

  prepareBackgroundSegments(input: {
    policy: {
      policyName?: string;
      sensitiveEnabled?: boolean;
      sensitiveRules?: import('../../shared/enterpriseAccount/sensitiveDataPolicy').EnterpriseSensitiveDataRule[];
    } | null | undefined;
    segments: string[];
    scope: string;
  }): EnterpriseSensitiveDataBackgroundResult {
    const first = this.prepareSegments({
      policy: input.policy,
      segments: input.segments,
      scope: input.scope,
    });
    if (first.status === 'allow') {
      return { status: 'allow', segments: first.segments, redacted: false };
    }
    if (first.status === 'blocked') return first;
    const approved = this.prepareSegments({
      policy: input.policy,
      segments: input.segments,
      scope: input.scope,
      approval: { token: first.challenge.token, action: 'redact' },
    });
    if (approved.status === 'blocked') return approved;
    if (approved.status === 'challenge') {
      return {
        status: 'blocked',
        code: EnterpriseSensitiveDataSubmissionCode.ApprovalInvalid,
        matches: [],
        allowedActions: approved.challenge.allowedActions,
      };
    }
    return {
      status: 'allow',
      segments: approved.segments,
      redacted: approved.segments.some((segment, index) => segment !== input.segments[index]),
    };
  }

  private pruneExpired(): void {
    const now = this.now();
    for (const [token, record] of this.challenges) {
      if (record.expiresAt < now) this.challenges.delete(token);
    }
  }

  private recordAudit(
    scope: string,
    action: (typeof EnterpriseClientSecurityEventAction)[
      keyof typeof EnterpriseClientSecurityEventAction
    ],
    summary: string,
    matches: EnterpriseSensitiveDataRuleMatch[],
    policyName: string | null,
  ): void {
    if (!this.auditHandler) return;
    const prefix = scope.split(':', 1)[0] ?? '';
    const surface = prefix === 'side-chat'
      ? 'side_chat'
      : prefix === 'steer'
        ? 'steer'
        : prefix === 'btw'
          ? 'btw'
          : prefix === 'start' || prefix === 'continue'
            ? 'main_chat'
            : prefix === 'scheduled_task'
              ? 'scheduled_task'
              : prefix === 'im'
                ? 'im'
                : 'background';
    this.auditHandler({
      category: EnterpriseClientSecurityEventCategory.SensitiveData,
      action,
      surface,
      policyName,
      summary,
      ruleNames: matches.map(match => match.displayName),
      occurrenceCount: matches.reduce((total, match) => total + match.count, 0),
    });
  }
}

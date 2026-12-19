import {
  type EnterpriseSandboxPolicy,
  SandboxRuleAction,
} from '../../shared/enterpriseAccount/sandboxPolicy';
import type {
  AskUserOptions,
  AskUserRequest,
  AskUserResponse,
} from '../libs/mcpBridgeServer';
import {
  type EnterpriseSandboxEvaluation,
  evaluateEnterpriseNetworkUrl,
} from './sandboxPolicyEvaluator';

const APPROVAL_TIMEOUT_MS = 120_000;
const REPORT_DEDUPE_MS = 60_000;
const MAX_GRANTS = 1_000;
const MAX_REPORTS = 2_000;

export interface BrowserNetworkAuthorization {
  allowed: boolean;
  reason?: string;
}

export interface BrowserNetworkPolicyDeps {
  getPolicy: () => EnterpriseSandboxPolicy | undefined;
  askUser: (
    questions: AskUserRequest['questions'],
    timeoutMs: number,
    options: AskUserOptions,
  ) => Promise<AskUserResponse | null>;
  resolveSessionKey: (sessionId?: string) => string | undefined;
  translate: (key: string, params?: Record<string, string | number>) => string;
  onDecision?: (
    decision: EnterpriseSandboxEvaluation,
    policy: EnterpriseSandboxPolicy,
    url: string,
  ) => void;
  now?: () => number;
}

const policyKey = (policy: EnterpriseSandboxPolicy): string => (
  policy.policyId?.trim() || policy.policyName?.trim() || 'active-policy'
);

/**
 * Applies enterprise network rules to in-app browser traffic. Explicit "ask"
 * rules are approved once per policy, session and origin, and concurrent
 * requests share the same confirmation dialog.
 */
export class EnterpriseBrowserNetworkPolicy {
  private readonly grants = new Set<string>();
  private readonly pendingApprovals = new Map<string, Promise<boolean>>();
  private readonly reportedAt = new Map<string, number>();
  private readonly now: () => number;

  constructor(private readonly deps: BrowserNetworkPolicyDeps) {
    this.now = deps.now ?? Date.now;
  }

  async authorize(
    rawUrl: string,
    options: { sessionId?: string; signal?: AbortSignal } = {},
  ): Promise<BrowserNetworkAuthorization> {
    if (options.signal?.aborted) {
      return { allowed: false, reason: 'Browser network access was cancelled.' };
    }
    const policy = this.deps.getPolicy();
    if (!policy?.enabled) return { allowed: true };
    const decision = evaluateEnterpriseNetworkUrl(policy, rawUrl);
    if (!decision) return { allowed: true };
    this.reportOnce(policy, decision, rawUrl, options.sessionId);
    if (decision.action === SandboxRuleAction.Allow) return { allowed: true };
    if (decision.action === SandboxRuleAction.Deny) {
      return { allowed: false, reason: decision.reason };
    }

    let origin = '';
    try {
      origin = new URL(rawUrl).origin;
    } catch {
      return { allowed: false, reason: '企业网络安全规则无法解析浏览器目标地址。' };
    }
    const sessionId = options.sessionId?.trim() ?? '';
    const grantKey = `${policyKey(policy)}\u0000${sessionId || 'unscoped'}\u0000${origin}`;
    if (sessionId && this.grants.has(grantKey)) return { allowed: true };

    const pending = this.pendingApprovals.get(grantKey);
    if (pending) {
      const approved = await pending;
      return approved
        ? { allowed: true }
        : { allowed: false, reason: `企业网络安全策略未获批准，已阻止访问 ${origin}。` };
    }

    const approval = this.requestApproval({
      origin,
      reason: decision.reason,
      sessionId,
      signal: options.signal,
    });
    this.pendingApprovals.set(grantKey, approval);
    try {
      const approved = await approval;
      if (approved && sessionId) this.rememberGrant(grantKey);
      return approved
        ? { allowed: true }
        : { allowed: false, reason: `企业网络安全策略未获批准，已阻止访问 ${origin}。` };
    } finally {
      if (this.pendingApprovals.get(grantKey) === approval) {
        this.pendingApprovals.delete(grantKey);
      }
    }
  }

  clearApprovals(): void {
    this.grants.clear();
    this.pendingApprovals.clear();
    this.reportedAt.clear();
  }

  private async requestApproval(request: {
    origin: string;
    reason: string;
    sessionId: string;
    signal?: AbortSignal;
  }): Promise<boolean> {
    const allowLabel = this.deps.translate('enterpriseBrowserNetworkAllow');
    const denyLabel = this.deps.translate('enterpriseBrowserNetworkDeny');
    const question = this.deps.translate('enterpriseBrowserNetworkQuestion', {
      origin: request.origin,
    });
    const response = await this.deps.askUser(
      [{
        question,
        header: this.deps.translate('enterpriseBrowserNetworkHeader'),
        title: this.deps.translate('enterpriseBrowserNetworkTitle'),
        subtitle: request.reason,
        isOther: false,
        allowSkip: true,
        options: [
          {
            label: allowLabel,
            description: this.deps.translate('enterpriseBrowserNetworkAllowDescription'),
          },
          {
            label: denyLabel,
            description: this.deps.translate('enterpriseBrowserNetworkDenyDescription'),
          },
        ],
      }],
      APPROVAL_TIMEOUT_MS,
      {
        sessionKey: this.deps.resolveSessionKey(request.sessionId),
        signal: request.signal,
        localOnly: true,
      },
    );
    return response?.behavior === 'allow'
      && response.answers?.[question]?.trim() === allowLabel;
  }

  private reportOnce(
    policy: EnterpriseSandboxPolicy,
    decision: EnterpriseSandboxEvaluation,
    rawUrl: string,
    sessionId?: string,
  ): void {
    if (!this.deps.onDecision) return;
    let origin = rawUrl;
    try {
      origin = new URL(rawUrl).origin;
    } catch {
      // Keep the malformed value only in memory for de-duplication.
    }
    const key = [
      policyKey(policy),
      sessionId?.trim() || 'unscoped',
      origin,
      decision.action,
      decision.reason,
    ].join('\u0000');
    const current = this.now();
    const previous = this.reportedAt.get(key);
    if (previous !== undefined && current - previous < REPORT_DEDUPE_MS) return;
    if (this.reportedAt.size >= MAX_REPORTS) {
      const oldest = this.reportedAt.entries().next().value as [string, number] | undefined;
      if (oldest) this.reportedAt.delete(oldest[0]);
    }
    this.reportedAt.set(key, current);
    try {
      this.deps.onDecision(decision, policy, rawUrl);
    } catch {
      // Receipt reporting must never change the enforcement decision.
    }
  }

  private rememberGrant(key: string): void {
    if (this.grants.size >= MAX_GRANTS) {
      const oldest = this.grants.values().next().value as string | undefined;
      if (oldest) this.grants.delete(oldest);
    }
    this.grants.add(key);
  }
}

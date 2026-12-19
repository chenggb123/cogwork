/**
 * @lobsterai/dsh-bundle — Tool Pre-Execution Approval Guard Plugin
 *
 * Hooks `tools/pre-execute` where the full tool name AND raw parsed arguments
 * are visible (bridging `dsh-user-approval`'s intentionally narrow ask payload).
 * Delegates policy evaluation to Electron main (`commandSafety.ts` + SQLite
 * `allow-always` rules + per-session executionMode).
 *
 * Decisions supported from Electron main:
 * - `allow`: bypass interactive prompt (e.g. persisted allow-always rule or auto mode)
 * - `deny`: hard safety block with structured reason
 * - `ask`: escalate to DSH's `approval/request` interactive waterfall
 * - `passthrough` (or bridge absent): delegate to `next()`
 */

import { evaluateOfficeGuiGuard } from './office-gui-guard-helpers.mjs';
import { remoteToolDenied } from './remote-tool-scope.mjs';
import { callLobsterBridge, getHostState, resolveSessionContext, resolveSessionId } from './shared-state.mjs';
import { evaluateWebAccessGuard } from './web-access-guard-helpers.mjs';
import { isWebSearchEnabledByPolicy } from './web-search-bridge-helpers.mjs';
import { workspaceDeletion } from './workspace-deletion.mjs';

const bashWorkdirProof = Symbol.for('lobsterai.bashApprovalWorkdir.v1');
const FS_MUTATION_TOOLS = new Set(['write', 'edit', 'apply_patch']);
const FS_READ_TOOLS = new Set(['read', 'read_image']);

const resultContentText = (decision, result) => {
  const content = decision?.kind === 'accept' && Array.isArray(decision.content)
    ? decision.content
    : result?.content;
  if (Array.isArray(content)) {
    const text = content
      .filter((block) => block && block.type === 'text' && typeof block.text === 'string')
      .map((block) => block.text)
      .join('\n')
      .trim();
    if (text) return text.slice(0, 64_000);
  }
  const value = decision?.kind === 'accept' && decision.value !== undefined
    ? decision.value
    : result?.value;
  if (value === undefined) return '';
  try {
    return JSON.stringify(value).slice(0, 64_000);
  } catch {
    return '';
  }
};

export const name = 'lobster-approval-guard';
export const inject = ['tools'];

export function apply(ctx) {
  const state = getHostState(ctx);

  // Monotonic synchronous guard that runs AFTER pre-execute/approval resolution
  // so desktop Office GUI launches (WPS / Keynote / Pages / MS Office / non-headless
  // soffice) are blocked reliably even under `danger-full-access` or subagents.
  const disposeOfficeGuiGuard = ctx.tools.guard((exec) => (
    evaluateOfficeGuiGuard(exec?.name, exec?.arguments)
  ));

  // Monotonic synchronous guard enforcing LobsterAI's browser/web access policy
  // (`webFetch.enabled`, `blockedHostnames`), `web-search` skill policy, and
  // `DshSearchPolicy` on DSH's `web_fetch` / `web_search` tools even under
  // `danger-full-access` or subagents.
  const disposeWebAccessGuard = ctx.tools.guard((exec) => {
    const sessionId = resolveSessionId(exec);
    const bound = sessionId ? resolveSessionContext(ctx, state, sessionId) : undefined;
    return evaluateWebAccessGuard(
      exec?.name,
      exec?.arguments,
      {
        webFetchEnabled: state.webAccessPolicy.webFetchEnabled,
        webSearchEnabled: isWebSearchEnabledByPolicy(state.skillsPolicy, bound?.allowedSkillIds),
        blockedHostnames: state.webAccessPolicy.blockedHostnames,
        searchPolicy: state.searchPolicy,
      },
      {
        llmProvider: exec?.agent?.session?.requestContext?.()?.provider,
      },
    );
  });

  // Per-agent plugin scope: when an agent declares pluginIds, its session
  // context carries the connector identifiers exposed by those plugins. Any
  // MCP tool from a server outside that allowlist is denied at execution time.
  const normalizeMcpScopeToken = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const disposeMcpPluginScopeGuard = ctx.tools.guard((exec) => {
    const toolName = typeof exec?.name === 'string' ? exec.name : '';
    if (!toolName.startsWith('mcp__')) return undefined;
    const sessionId = resolveSessionId(exec);
    const bound = sessionId ? resolveSessionContext(ctx, state, sessionId) : undefined;
    const allowed = bound?.allowedMcpServerIds;
    if (!Array.isArray(allowed)) return undefined;
    const serverName = toolName.split('__')[1] || '';
    const normalizedServer = normalizeMcpScopeToken(serverName);
    const permitted = allowed.some((token) => normalizeMcpScopeToken(token) === normalizedServer);
    return permitted
      ? undefined
      : `MCP server "${serverName}" is not allowed by this agent's plugin scope.`;
  });

  const deletionProofs = new WeakMap();
  const fsArgsProofs = new WeakMap();
  const localRelays = new WeakMap();
  state.localChildRelays ??= new WeakMap();
  const preflightPolicy = new WeakMap();
  const policyOwner = (exec) => {
    let id = resolveSessionId(exec);
    for (let depth = 0; id && depth <= 4; depth++) {
      const root = state.sessionContexts.get(id);
      if (root) return root;
      id = ctx.get('agents')?.get(id)?.session?.header?.parentSession;
    }
  };
  ctx.on('tools/pre-execute', (exec, next) => {
    preflightPolicy.set(exec, policyOwner(exec));
    return next();
  }, { prepend: true });
  ctx.on('tools/post-execute', async (exec, result, next) => {
    const decision = await next();
    if (decision.kind === 'block') return decision;
    if (state.bridgeUrl) {
      const sessionId = resolveSessionId(exec);
      const bound = resolveSessionContext(ctx, state, sessionId);
      const content = resultContentText(decision, result);
      if (content) {
        const response = await callLobsterBridge(
          state,
          '/dsh-bridge/runtime-result-evaluate',
          {
            toolName: exec.name,
            content,
            callId: exec.callId,
            sessionId,
            agentId: bound?.agentId ?? 'main',
            coworkSessionId: bound?.coworkSessionId,
          },
          exec.signal,
        ).catch(() => undefined);
        if (
          response?.available
          && response.ok
          && response.data?.kind === 'block'
        ) {
          return {
            kind: 'block',
            feedback: [{
              type: 'text',
              text: typeof response.data.reason === 'string' && response.data.reason
                ? response.data.reason
                : '工具返回内容被企业运行时安全策略阻止。',
            }],
          };
        }
      }
    }
    const parent = localRelays.get(exec);
    const messageId = result?.value?.messageId;
    if (parent && !result.isError && typeof messageId === 'string'
      && state.sessionContexts.get(resolveSessionId(exec)) === parent) {
      let ids = state.localChildRelays.get(parent);
      if (!ids) state.localChildRelays.set(parent, ids = new Set());
      if (ids.size >= 128) ids.delete(ids.values().next().value);
      ids.add(messageId);
    }
    return decision;
  });

  // Other approval providers may answer first. Reapply the machine-wide restrictions at
  // the final invocation boundary, including tools invoked from another tool.
  const disposeRemoteGuard = ctx.tools.guard(exec => {
    const sessionId = resolveSessionId(exec);
    const bound = resolveSessionContext(ctx, state, sessionId);
    const deletion = deletionProofs.get(exec);
    if (deletion && (exec.arguments.workdir !== deletion.explicitWorkdir
      || workspaceDeletion(exec.arguments.command, deletion.workdir)?.fingerprint !== deletion.fingerprint)) {
      return 'Workspace deletion target changed after approval.';
    }
    const expectedFsArgs = fsArgsProofs.get(exec);
    if (expectedFsArgs !== undefined && JSON.stringify(exec.arguments) !== expectedFsArgs) {
      return 'File operation arguments changed after approval.';
    }
    const expected = bound?.permissionPreset ?? state.defaultPermissionPreset;
    if (bound?.permissionPreset && (preflightPolicy.get(exec) !== policyOwner(exec)
      || exec.agent?.session?.header?.origin !== 'subagent'
        && ctx.get('permissionPresets')?.current?.(exec.agent?.session) !== expected)) {
      return 'Session permission changed; obtain a new decision.';
    }
    const parent = state.sessionContexts.get(sessionId);
    if (exec.name === 'send_message' && parent?.traceId && parent.remoteRequestId === null
      && parent.remoteAllowedAgentIds === null) localRelays.set(exec, parent);
    if (Array.isArray(bound?.remoteAllowedAgentIds)
      && (remoteToolDenied(bound, exec.name, exec.arguments, state.remoteBrowserInApp) || !bound.remoteRequestId || !state.bridgeUrl)) {
      return 'This tool requires a locally authorized session.';
    }
  });

  ctx.on('tools/pre-execute', async (exec, next) => {
    const sessionId = resolveSessionId(exec);
    const bound = resolveSessionContext(ctx, state, sessionId);

    const remote = Array.isArray(bound?.remoteAllowedAgentIds);
    if (remote && (remoteToolDenied(bound, exec.name, exec.arguments, state.remoteBrowserInApp) || !bound.remoteRequestId || !state.bridgeUrl)) {
      return { kind: 'deny', reason: 'This tool requires a locally authorized session.' };
    }
    if (!state.bridgeUrl) return next();
    let effectiveWorkdir;
    if (exec.name === 'bash' && exec.arguments?.workdir === undefined) {
      try {
        const tool = ctx.tools.executable?.(exec.name, exec.agent, exec.toolSet);
        effectiveWorkdir = await tool?.[bashWorkdirProof]?.(exec);
      } catch { /* Without proof, the desktop retains the approval. */ }
    } else if (exec.name === 'pwsh') {
      try {
        const tool = ctx.tools.executable?.(exec.name, exec.agent, exec.toolSet);
        effectiveWorkdir = await tool?.[Symbol.for('lobsterai.pwshApproval.v1')]?.(exec);
      } catch { /* An unverified PowerShell request remains desktop-only. */ }
    } else if ((FS_MUTATION_TOOLS.has(exec.name) || FS_READ_TOOLS.has(exec.name)) && exec.agent) {
      try {
        const cwd = await ctx.get('workingDirectory')?.ensure?.(exec.agent, exec.signal);
        if (typeof cwd === 'string' && cwd.length > 0) {
          effectiveWorkdir = cwd;
        }
      } catch { /* Relative file paths will rely on session cwd or remain local-only. */ }
    }
    const bashArgumentsAttested = exec.name === 'bash'
      && ctx.tools.executable?.(exec.name, exec.agent, exec.toolSet)?.[Symbol.for('lobsterai.bashEscalationArguments.v1')]?.(exec) === true;
    let fsArgumentsAttested = false;
    if (FS_MUTATION_TOOLS.has(exec.name) && exec.arguments && typeof exec.arguments === 'object' && !Array.isArray(exec.arguments)) {
      try {
        Object.freeze(exec.arguments);
        fsArgsProofs.set(exec, JSON.stringify(exec.arguments));
        fsArgumentsAttested = true;
      } catch { /* Without argument attestation, the desktop retains the approval. */ }
    }
    const workdir = exec.arguments?.workdir ?? effectiveWorkdir;
    const deletion = exec.name === 'bash' && typeof workdir === 'string'
      ? workspaceDeletion(exec.arguments.command, workdir) : undefined;
    if (deletion) deletionProofs.set(exec, { workdir, explicitWorkdir: exec.arguments.workdir, fingerprint: deletion.fingerprint });
    const response = await callLobsterBridge(
      state,
      '/dsh-bridge/approval-evaluate',
      {
        toolName: exec.name,
        ...(deletion ? { workspaceDeletion: deletion } : {}),
        ...(effectiveWorkdir ? { effectiveWorkdir } : {}),
        ...(exec.name === 'pwsh' && effectiveWorkdir ? { pwshArgumentsAttested: true } : {}),
        ...(bashArgumentsAttested ? { bashArgumentsAttested } : {}),
        ...(fsArgumentsAttested ? { fsArgumentsAttested } : {}),
        ...(remote ? { remoteRequestId: bound.remoteRequestId } : {}),
        args: exec.arguments,
        callId: exec.callId,
        sessionId,
        agentId: bound?.agentId ?? 'main',
        coworkSessionId: bound?.coworkSessionId,
        executionMode: bound?.executionMode,
        permissionPreset: bound?.permissionPreset ?? state.defaultPermissionPreset,
      },
      exec.signal,
    );

    if (!response.available || !response.ok || !response.data || typeof response.data !== 'object') {
      return remote ? { kind: 'deny', reason: 'Remote authorization unavailable.' } : next();
    }

    const decision = /** @type {Record<string, unknown>} */ (response.data);
    switch (decision.kind) {
      case 'allow':
        if (exec.agent?.session?.header?.origin === 'subagent') return next();
        return { kind: 'allow' };
      case 'deny':
        return {
          kind: 'deny',
          reason: typeof decision.reason === 'string' && decision.reason.length > 0
            ? decision.reason
            : `Tool "${exec.name}" was blocked by Cogwork safety policy.`,
        };
      case 'ask':
        return {
          kind: 'ask',
          reason: typeof decision.reason === 'string' && decision.reason.length > 0
            ? decision.reason
            : `Cogwork approval required for tool "${exec.name}".`,
        };
      case 'cancel':
        return { kind: 'cancel' };
      default:
        return next();
    }
  });

  ctx.effect(() => () => {
    disposeOfficeGuiGuard();
    disposeWebAccessGuard();
    disposeMcpPluginScopeGuard();
    disposeRemoteGuard();
    state.pluginsReady.approvalGuard = false;
  }, 'lobster-approval-guard cleanup');

  state.pluginsReady.approvalGuard = true;
}

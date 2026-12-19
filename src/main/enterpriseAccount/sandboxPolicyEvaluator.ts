import os from 'os';
import path from 'path';

import {
  type EnterpriseSandboxPolicy,
  type SandboxRuleAction,
} from '../../shared/enterpriseAccount/sandboxPolicy';

export interface EnterpriseSandboxEvaluation {
  action: SandboxRuleAction;
  reason: string;
}

interface SandboxRequest {
  toolName: string;
  args: unknown;
  workdir?: string;
}

const severity: Record<SandboxRuleAction, number> = {
  allow: 1,
  ask: 2,
  deny: 3,
};

const stricter = (
  current: EnterpriseSandboxEvaluation | null,
  candidate: EnterpriseSandboxEvaluation,
): EnterpriseSandboxEvaluation => (
  !current || severity[candidate.action] > severity[current.action] ? candidate : current
);

const isRecord = (value: unknown): value is Record<string, unknown> => (
  value !== null && typeof value === 'object' && !Array.isArray(value)
);

const normalizeForComparison = (value: string): string => {
  const normalized = value.replace(/\\/gu, '/');
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
};

const expandHome = (value: string): string => (
  value === '~' || value.startsWith('~/') || value.startsWith('~\\')
    ? path.join(os.homedir(), value.slice(1))
    : value
);

const resolveCandidatePath = (value: string, workdir?: string): string => {
  const expanded = expandHome(value.trim());
  const base = workdir?.trim() ? expandHome(workdir.trim()) : process.cwd();
  return path.resolve(path.isAbsolute(expanded) ? expanded : path.resolve(base, expanded));
};

const pathRuleToRegex = (rawPattern: string, workdir?: string): {
  regex: RegExp;
  directory: boolean;
} => {
  const expanded = expandHome(rawPattern.trim());
  const directory = /[\\/]$/u.test(expanded);
  const pattern = directory ? expanded.replace(/[\\/]+$/u, '') : expanded;
  const base = workdir?.trim() ? expandHome(workdir.trim()) : process.cwd();
  const absolute = path.resolve(path.isAbsolute(pattern) ? pattern : path.resolve(base, pattern));
  const normalized = normalizeForComparison(absolute);
  const pieces = normalized.split('*').map(piece => (
    piece.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
  ));
  const body = pieces.join('[^/]*');
  return {
    directory,
    regex: directory ? new RegExp(`^${body}(?:/|$)`, 'u') : new RegExp(`^${body}$`, 'u'),
  };
};

const matchesPathRule = (candidate: string, rulePath: string, workdir?: string): boolean => {
  try {
    const pattern = pathRuleToRegex(rulePath, workdir);
    return pattern.regex.test(normalizeForComparison(candidate));
  } catch {
    return false;
  }
};

const extractFileOperations = (
  toolName: string,
  args: unknown,
): Array<{ path: string; operation: 'read' | 'write' | 'delete' }> => {
  const normalizedTool = toolName.trim().toLowerCase();
  if (!isRecord(args)) return [];
  if (normalizedTool === 'read' || normalizedTool === 'read_image') {
    const target = typeof args.file_path === 'string'
      ? args.file_path
      : typeof args.path === 'string' ? args.path : '';
    return target ? [{ path: target, operation: 'read' }] : [];
  }
  if (normalizedTool === 'write' || normalizedTool === 'edit') {
    const target = typeof args.file_path === 'string'
      ? args.file_path
      : typeof args.path === 'string' ? args.path : '';
    return target ? [{ path: target, operation: 'write' }] : [];
  }
  if (normalizedTool === 'apply_patch') {
    const patch = typeof args.patch === 'string'
      ? args.patch
      : typeof args.input === 'string' ? args.input : '';
    if (!patch) return [];
    const operations: Array<{ path: string; operation: 'write' | 'delete' }> = [];
    for (const match of patch.matchAll(/^\*\*\* (Add File|Update File|Delete File|Move to):\s*(.+)$/gmu)) {
      const kind = match[1] ?? '';
      const target = (match[2] ?? '').trim();
      if (!target) continue;
      operations.push({
        path: target,
        operation: kind === 'Delete File' ? 'delete' : 'write',
      });
    }
    return operations;
  }
  return [];
};

const evaluateFilePolicy = (
  policy: EnterpriseSandboxPolicy,
  request: SandboxRequest,
): EnterpriseSandboxEvaluation | null => {
  const operations = extractFileOperations(request.toolName, request.args);
  let decision: EnterpriseSandboxEvaluation | null = null;
  for (const operation of operations) {
    const candidate = resolveCandidatePath(operation.path, request.workdir);
    for (const rule of policy.fileRules) {
      if (!matchesPathRule(candidate, rule.path, request.workdir)) continue;
      const action = rule[operation.operation];
      decision = stricter(decision, {
        action,
        reason: `企业文件安全规则“${rule.path}”要求${action === 'allow' ? '允许' : action === 'ask' ? '询问' : '禁止'}此${operation.operation === 'read' ? '读取' : operation.operation === 'write' ? '写入' : '删除'}操作。`,
      });
    }
  }
  return decision;
};

const splitCommandSegments = (command: string): string[] => {
  const segments: string[] = [];
  let current = '';
  let quote: '"' | "'" | '`' | null = null;
  for (let index = 0; index < command.length; index += 1) {
    const character = command[index]!;
    if (quote) {
      current += character;
      if (character === quote && command[index - 1] !== '\\') quote = null;
      continue;
    }
    if (character === '"' || character === "'" || character === '`') {
      quote = character;
      current += character;
      continue;
    }
    if (character === ';' || character === '\n' || character === '\r') {
      if (current.trim()) segments.push(current.trim());
      current = '';
      continue;
    }
    if (character === '|' || character === '&') {
      if (command[index + 1] === character) index += 1;
      if (current.trim()) segments.push(current.trim());
      current = '';
      continue;
    }
    current += character;
  }
  if (current.trim()) segments.push(current.trim());
  return segments;
};

const tokenizeCommand = (segment: string): string[] => {
  const tokens: string[] = [];
  for (const match of segment.matchAll(/"([^"]*)"|'([^']*)'|`([^`]*)`|([^\s]+)/gu)) {
    tokens.push(match[1] ?? match[2] ?? match[3] ?? match[4] ?? '');
  }
  while (tokens.length > 0 && /^[A-Za-z_][A-Za-z0-9_]*=/u.test(tokens[0]!)) {
    tokens.shift();
  }
  if (tokens[0]?.toLowerCase() === 'env') {
    tokens.shift();
    while (tokens.length > 0 && (/^[A-Za-z_][A-Za-z0-9_]*=/u.test(tokens[0]!) || tokens[0]?.startsWith('-'))) {
      tokens.shift();
    }
  }
  if (tokens[0]?.toLowerCase() === 'command') {
    tokens.shift();
    while (tokens[0]?.startsWith('-')) tokens.shift();
  }
  return tokens;
};

const commandBasename = (value: string): string => (
  value.replace(/\\/gu, '/').split('/').at(-1)?.toLowerCase() ?? ''
);

const prefixMatches = (commandTokens: readonly string[], prefixTokens: readonly string[]): boolean => {
  if (commandTokens.length < prefixTokens.length || prefixTokens.length === 0) return false;
  for (let index = 0; index < prefixTokens.length; index += 1) {
    const expected = prefixTokens[index]!.toLowerCase();
    const actual = commandTokens[index]!.toLowerCase();
    if (index === 0 ? commandBasename(actual) !== commandBasename(expected) : actual !== expected) {
      return false;
    }
  }
  return true;
};

const evaluateCommandPolicy = (
  policy: EnterpriseSandboxPolicy,
  args: unknown,
  depth = 0,
): EnterpriseSandboxEvaluation | null => {
  if (!isRecord(args)) return null;
  const command = typeof args.command === 'string'
    ? args.command
    : typeof args.cmd === 'string'
      ? args.cmd
      : typeof args.script === 'string' ? args.script : '';
  if (!command.trim()) return null;
  let decision: EnterpriseSandboxEvaluation | null = null;
  for (const segment of splitCommandSegments(command)) {
    const tokens = tokenizeCommand(segment);
    for (const rule of policy.commandRules) {
      const prefixTokens = tokenizeCommand(rule.prefix);
      if (!prefixMatches(tokens, prefixTokens)) continue;
      decision = stricter(decision, {
        action: rule.action,
        reason: `企业命令安全规则“${rule.prefix}”要求${rule.action === 'allow' ? '允许' : rule.action === 'ask' ? '询问' : '禁止'}执行该命令。`,
      });
    }
    if (depth < 1 && tokens.length >= 3) {
      const executable = commandBasename(tokens[0]!);
      if (['bash', 'sh', 'zsh', 'pwsh', 'powershell', 'cmd'].includes(executable)) {
        const flagIndex = tokens.findIndex((token, index) => (
          index > 0 && ['-c', '/c', '-command', '-lc'].includes(token.toLowerCase())
        ));
        const nested = flagIndex >= 0 ? tokens[flagIndex + 1] : undefined;
        if (nested) {
          const nestedDecision = evaluateCommandPolicy(policy, { command: nested }, depth + 1);
          if (nestedDecision) decision = stricter(decision, nestedDecision);
        }
      }
    }
  }
  return decision;
};

const SHELL_RUNTIME_TOOLS = new Set(['bash', 'pwsh', 'shell', 'exec', 'terminal_exec']);
const NODE_RUNTIME_TOOLS = new Set(['node', 'node_exec', 'run_node']);
const PYTHON_RUNTIME_TOOLS = new Set(['python', 'python_exec', 'run_python']);
const NODE_EXECUTABLES = new Set(['node', 'nodejs', 'npm', 'npx', 'pnpm', 'yarn', 'corepack']);
const PYTHON_EXECUTABLES = new Set(['python', 'python3', 'py', 'pip', 'pip3']);

const commandUsesDisabledRuntime = (
  policy: EnterpriseSandboxPolicy,
  args: unknown,
  depth = 0,
): EnterpriseSandboxEvaluation | null => {
  if (!isRecord(args)) return null;
  const command = typeof args.command === 'string'
    ? args.command
    : typeof args.cmd === 'string'
      ? args.cmd
      : typeof args.script === 'string' ? args.script : '';
  if (!command.trim()) return null;
  const tools = policy.runtimeTools;
  for (const segment of splitCommandSegments(command)) {
    const tokens = tokenizeCommand(segment);
    if (tokens.length === 0) continue;
    const executable = commandBasename(tokens[0]!);
    if (tools?.node === false && NODE_EXECUTABLES.has(executable)) {
      return {
        action: 'deny',
        reason: '企业内置运行时策略已禁止执行 Node.js 运行时。',
      };
    }
    if (tools?.python === false && PYTHON_EXECUTABLES.has(executable)) {
      return {
        action: 'deny',
        reason: '企业内置运行时策略已禁止执行 Python 运行时。',
      };
    }
    if (tools?.gitBash === false && executable === 'bash') {
      return {
        action: 'deny',
        reason: '企业内置运行时策略已禁止执行 Git Bash。',
      };
    }
    if (depth < 1 && ['bash', 'sh', 'zsh', 'pwsh', 'powershell', 'cmd'].includes(executable)) {
      const flagIndex = tokens.findIndex((token, index) => (
        index > 0 && ['-c', '/c', '-command', '-lc'].includes(token.toLowerCase())
      ));
      const nested = flagIndex >= 0 ? tokens[flagIndex + 1] : undefined;
      if (nested) {
        const nestedDecision = commandUsesDisabledRuntime(policy, { command: nested }, depth + 1);
        if (nestedDecision) return nestedDecision;
      }
    }
  }
  return null;
};

const evaluateRuntimePolicy = (
  policy: EnterpriseSandboxPolicy,
  request: SandboxRequest,
): EnterpriseSandboxEvaluation | null => {
  const tool = request.toolName.trim().toLowerCase();
  const runtimeTool = SHELL_RUNTIME_TOOLS.has(tool)
    || NODE_RUNTIME_TOOLS.has(tool)
    || PYTHON_RUNTIME_TOOLS.has(tool);
  if (!runtimeTool) return null;
  if (policy.runtimeEnabled === false) {
    return {
      action: 'deny',
      reason: '企业内置运行时总开关已关闭。',
    };
  }
  if (policy.runtimeTools?.brokeredShell === false && ['shell', 'exec', 'terminal_exec'].includes(tool)) {
    return {
      action: 'deny',
      reason: '企业内置运行时策略已禁止 Brokered Shell。',
    };
  }
  if (policy.runtimeTools?.gitBash === false && tool === 'bash') {
    return {
      action: 'deny',
      reason: '企业内置运行时策略已禁止 Git Bash。',
    };
  }
  if (policy.runtimeTools?.node === false && NODE_RUNTIME_TOOLS.has(tool)) {
    return {
      action: 'deny',
      reason: '企业内置运行时策略已禁止 Node.js 运行时。',
    };
  }
  if (policy.runtimeTools?.python === false && PYTHON_RUNTIME_TOOLS.has(tool)) {
    return {
      action: 'deny',
      reason: '企业内置运行时策略已禁止 Python 运行时。',
    };
  }
  if (SHELL_RUNTIME_TOOLS.has(tool)) {
    return commandUsesDisabledRuntime(policy, request.args);
  }
  return null;
};

const evaluateDeletionProtection = (
  policy: EnterpriseSandboxPolicy,
  request: SandboxRequest,
): EnterpriseSandboxEvaluation | null => {
  if (!policy.deletionProtectionEnabled) return null;
  const threshold = policy.batchDeleteApprovalThreshold ?? 20;
  const tool = request.toolName.trim().toLowerCase();
  if (!isRecord(request.args)) return null;
  let deleteCount = 0;
  let wildcardDeletion = false;
  if (tool === 'apply_patch') {
    const patch = typeof request.args.patch === 'string'
      ? request.args.patch
      : typeof request.args.input === 'string' ? request.args.input : '';
    deleteCount = [...patch.matchAll(/^\*\*\* Delete File:\s*.+$/gmu)].length;
  } else if (['bash', 'pwsh', 'shell', 'exec', 'terminal_exec'].includes(tool)) {
    const command = typeof request.args.command === 'string'
      ? request.args.command
      : typeof request.args.cmd === 'string'
        ? request.args.cmd
        : typeof request.args.script === 'string' ? request.args.script : '';
    for (const segment of splitCommandSegments(command)) {
      const tokens = tokenizeCommand(segment);
      const executable = commandBasename(tokens[0] ?? '');
      const targets: string[] = [];
      if (['rm', 'rmdir', 'unlink', 'del', 'erase', 'rd', 'remove-item', 'ri'].includes(executable)) {
        for (const token of tokens.slice(1)) {
          if (token.startsWith('-') || /^\/[a-z]$/iu.test(token)) continue;
          for (const target of token.split(',').map(item => item.trim()).filter(Boolean)) {
            targets.push(target);
          }
        }
      } else if (executable === 'find' && tokens.includes('-delete')) {
        targets.push(tokens[1] || 'find');
      }
      deleteCount += targets.length;
      wildcardDeletion ||= targets.some(target => /[*?\[\]]/u.test(target));
    }
  } else {
    return null;
  }
  if (deleteCount === 0 || (!wildcardDeletion && deleteCount <= threshold)) return null;
  return {
    action: 'ask',
    reason: wildcardDeletion
      ? `本次 Shell 删除包含通配符，可能批量删除文件（企业审批阈值 ${threshold}），需要审批。`
      : `本次批量删除 ${deleteCount} 个文件，超过企业阈值 ${threshold}，需要审批。`,
  };
};

const hostnameMatches = (hostname: string, pattern: string): boolean => {
  const host = hostname.replace(/^\[|\]$/gu, '').toLowerCase();
  const rule = pattern.toLowerCase();
  if (rule === '*') return true;
  if (rule.startsWith('*.')) {
    return host.endsWith(rule.slice(1));
  }
  return host === rule.replace(/^\[|\]$/gu, '');
};

export const evaluateEnterpriseNetworkUrl = (
  policy: EnterpriseSandboxPolicy,
  rawUrl: string,
): EnterpriseSandboxEvaluation | null => {
  if (!policy.enabled || !rawUrl.trim()) return null;
  let hostname = '';
  try {
    hostname = new URL(rawUrl.trim()).hostname;
  } catch {
    return {
      action: 'deny',
      reason: '企业网络安全规则无法解析目标 URL，已阻止请求。',
    };
  }
  const rule = policy.networkRules.find(candidate => hostnameMatches(hostname, candidate.domain));
  if (!rule) return null;
  return {
    action: rule.action,
    reason: `企业网络安全规则“${rule.domain}”要求${rule.action === 'allow' ? '允许' : rule.action === 'ask' ? '询问' : '禁止'}访问 ${hostname}。`,
  };
};

const SHELL_NETWORK_COMMANDS = new Set([
  'curl',
  'curl.exe',
  'wget',
  'wget.exe',
  'invoke-webrequest',
  'iwr',
  'invoke-restmethod',
  'irm',
  'start-bitstransfer',
]);

const shellNetworkCandidates = (command: string): string[] => {
  const candidates = new Set<string>();
  for (const match of command.matchAll(/https?:\/\/[^\s"'`<>]+/giu)) {
    const value = match[0]?.replace(/[),;]+$/u, '');
    if (value) candidates.add(value);
  }
  for (const segment of splitCommandSegments(command)) {
    const tokens = tokenizeCommand(segment);
    if (!SHELL_NETWORK_COMMANDS.has(commandBasename(tokens[0] ?? ''))) continue;
    for (const token of tokens.slice(1)) {
      if (
        !token
        || token.startsWith('-')
        || token.startsWith('/')
        || token.includes('=')
        || /^https?:\/\//iu.test(token)
      ) continue;
      const hostCandidate = token.split(/[/?#]/u, 1)[0] ?? '';
      if (
        hostCandidate === 'localhost'
        || hostCandidate.startsWith('localhost:')
        || /^(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?$/u.test(hostCandidate)
        || /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?$/iu.test(hostCandidate)
      ) {
        candidates.add(`https://${token}`);
      }
    }
  }
  return [...candidates];
};

const evaluateShellNetworkPolicy = (
  policy: EnterpriseSandboxPolicy,
  request: SandboxRequest,
): EnterpriseSandboxEvaluation | null => {
  if (!isRecord(request.args)) return null;
  const command = typeof request.args.command === 'string'
    ? request.args.command
    : typeof request.args.cmd === 'string'
      ? request.args.cmd
      : typeof request.args.script === 'string' ? request.args.script : '';
  if (!command.trim()) return null;
  let decision: EnterpriseSandboxEvaluation | null = null;
  for (const candidate of shellNetworkCandidates(command)) {
    const candidateDecision = evaluateEnterpriseNetworkUrl(policy, candidate);
    if (candidateDecision) decision = stricter(decision, candidateDecision);
  }
  return decision;
};

const evaluateNetworkPolicy = (
  policy: EnterpriseSandboxPolicy,
  request: SandboxRequest,
): EnterpriseSandboxEvaluation | null => {
  if (request.toolName.trim().toLowerCase() !== 'web_fetch' || !isRecord(request.args)) return null;
  const rawUrl = typeof request.args.url === 'string' ? request.args.url.trim() : '';
  return rawUrl ? evaluateEnterpriseNetworkUrl(policy, rawUrl) : null;
};

export const evaluateEnterpriseSandboxPolicy = (
  policy: EnterpriseSandboxPolicy | null | undefined,
  request: SandboxRequest,
): EnterpriseSandboxEvaluation | null => {
  if (!policy?.enabled) return null;
  const tool = request.toolName.trim().toLowerCase();
  if (['read', 'read_image', 'write', 'edit', 'apply_patch'].includes(tool)) {
    let decision = evaluateFilePolicy(policy, request);
    const deletionDecision = evaluateDeletionProtection(policy, request);
    if (deletionDecision) decision = stricter(decision, deletionDecision);
    return decision;
  }
  if (['bash', 'pwsh', 'shell', 'exec', 'terminal_exec'].includes(tool)) {
    let decision = evaluateRuntimePolicy(policy, request);
    const commandDecision = evaluateCommandPolicy(policy, request.args);
    if (commandDecision) decision = stricter(decision, commandDecision);
    const deletionDecision = evaluateDeletionProtection(policy, request);
    if (deletionDecision) decision = stricter(decision, deletionDecision);
    const networkDecision = evaluateShellNetworkPolicy(policy, request);
    if (networkDecision) decision = stricter(decision, networkDecision);
    return decision;
  }
  const runtimeDecision = evaluateRuntimePolicy(policy, request);
  if (runtimeDecision) return runtimeDecision;
  const scriptedNetworkDecision = evaluateShellNetworkPolicy(policy, request);
  if (scriptedNetworkDecision) return scriptedNetworkDecision;
  return evaluateNetworkPolicy(policy, request);
};

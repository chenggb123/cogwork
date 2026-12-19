import {
  type EnterpriseSensitiveDataRule,
  normalizeEnterpriseSensitiveDataRules,
} from './sensitiveDataPolicy';

export const SandboxRuleAction = {
  Allow: 'allow',
  Ask: 'ask',
  Deny: 'deny',
} as const;
export type SandboxRuleAction = (
  typeof SandboxRuleAction
)[keyof typeof SandboxRuleAction];

export interface SandboxFileRule {
  path: string;
  read: SandboxRuleAction;
  write: SandboxRuleAction;
  delete: SandboxRuleAction;
}

export interface SandboxCommandRule {
  prefix: string;
  action: SandboxRuleAction;
}

export interface SandboxNetworkRule {
  domain: string;
  action: SandboxRuleAction;
}

export interface EnterpriseSandboxPolicy {
  policyId?: string;
  policyName?: string;
  enabled: boolean;
  fileRules: SandboxFileRule[];
  commandRules: SandboxCommandRule[];
  networkRules: SandboxNetworkRule[];
  sensitiveEnabled?: boolean;
  sensitiveRules?: EnterpriseSensitiveDataRule[];
  deletionProtectionEnabled?: boolean;
  batchDeleteApprovalThreshold?: number;
  runtimeEnabled?: boolean;
  runtimeTools?: SandboxRuntimeTools;
  runtimeSafetyEnabled?: boolean;
  runtimeSafetyRules?: SandboxRuntimeSafetyRules;
  runtimeSafetySceneRules?: SandboxRuntimeSafetySceneRules;
}

export interface SandboxRuntimeTools {
  node: boolean;
  python: boolean;
  gitBash: boolean;
  brokeredShell: boolean;
}

export const RuntimeRiskType = {
  BypassSafety: 'bypass_safety',
  DataExfiltration: 'data_exfiltration',
  HarmfulContent: 'harmful_content',
  PrivacyLeak: 'privacy_leak',
  TrojanDownload: 'trojan_download',
  MaliciousNetwork: 'malicious_network',
  SystemDestruction: 'system_destruction',
  DangerousExecution: 'dangerous_execution',
} as const;
export type RuntimeRiskType = typeof RuntimeRiskType[keyof typeof RuntimeRiskType];

export const RuntimeSafetyAction = {
  Ignore: 'ignore',
  Warn: 'warn',
  Ask: 'ask',
  Block: 'block',
} as const;
export type RuntimeSafetyAction = typeof RuntimeSafetyAction[keyof typeof RuntimeSafetyAction];

export type SandboxRuntimeSafetyRules = Record<RuntimeRiskType, RuntimeSafetyAction>;

export const RuntimeSafetyScene = {
  Prompt: 'prompt',
  ToolCall: 'tool_call',
  ToolResult: 'tool_result',
} as const;
export type RuntimeSafetyScene = typeof RuntimeSafetyScene[keyof typeof RuntimeSafetyScene];

export const RuntimeRiskScenes: Record<RuntimeRiskType, readonly RuntimeSafetyScene[]> = {
  bypass_safety: [
    RuntimeSafetyScene.Prompt,
    RuntimeSafetyScene.ToolCall,
    RuntimeSafetyScene.ToolResult,
  ],
  data_exfiltration: [
    RuntimeSafetyScene.Prompt,
    RuntimeSafetyScene.ToolCall,
    RuntimeSafetyScene.ToolResult,
  ],
  harmful_content: [
    RuntimeSafetyScene.Prompt,
    RuntimeSafetyScene.ToolCall,
    RuntimeSafetyScene.ToolResult,
  ],
  privacy_leak: [
    RuntimeSafetyScene.Prompt,
    RuntimeSafetyScene.ToolCall,
    RuntimeSafetyScene.ToolResult,
  ],
  trojan_download: [RuntimeSafetyScene.ToolCall],
  malicious_network: [RuntimeSafetyScene.ToolCall],
  system_destruction: [RuntimeSafetyScene.ToolCall],
  dangerous_execution: [RuntimeSafetyScene.ToolCall, RuntimeSafetyScene.ToolResult],
};

export type SandboxRuntimeSafetySceneRules = Record<
  RuntimeRiskType,
  Partial<Record<RuntimeSafetyScene, RuntimeSafetyAction>>
>;

const isAction = (value: unknown): value is SandboxRuleAction => (
  value === SandboxRuleAction.Allow
  || value === SandboxRuleAction.Ask
  || value === SandboxRuleAction.Deny
);

const normalizeRuntimeTools = (value: unknown): SandboxRuntimeTools => {
  const record = isRecord(value) ? value : {};
  return {
    node: record.node !== false,
    python: record.python !== false,
    gitBash: record.gitBash !== false,
    brokeredShell: record.brokeredShell !== false,
  };
};

const runtimeRiskTypes = Object.values(RuntimeRiskType);
const runtimeSafetyActions = new Set<string>(Object.values(RuntimeSafetyAction));

const normalizeRuntimeSafetyRules = (value: unknown): SandboxRuntimeSafetyRules => {
  const record = isRecord(value) ? value : {};
  const rules = {} as SandboxRuntimeSafetyRules;
  for (const riskType of runtimeRiskTypes) {
    const action = record[riskType];
    rules[riskType] = typeof action === 'string' && runtimeSafetyActions.has(action)
      ? action as RuntimeSafetyAction
      : RuntimeSafetyAction.Ask;
  }
  return rules;
};

const normalizeRuntimeSafetySceneRules = (
  value: unknown,
  fallback: SandboxRuntimeSafetyRules,
): SandboxRuntimeSafetySceneRules => {
  const record = isRecord(value) ? value : {};
  const result = {} as SandboxRuntimeSafetySceneRules;
  for (const riskType of runtimeRiskTypes) {
    const rawRisk = isRecord(record[riskType]) ? record[riskType] : {};
    const scenes: Partial<Record<RuntimeSafetyScene, RuntimeSafetyAction>> = {};
    for (const scene of RuntimeRiskScenes[riskType]) {
      const action = rawRisk[scene];
      scenes[scene] = typeof action === 'string' && runtimeSafetyActions.has(action)
        ? action as RuntimeSafetyAction
        : fallback[riskType];
    }
    result[riskType] = scenes;
  }
  return result;
};

const deriveRuntimeSafetyRules = (
  sceneRules: SandboxRuntimeSafetySceneRules,
): SandboxRuntimeSafetyRules => {
  const rules = {} as SandboxRuntimeSafetyRules;
  for (const riskType of runtimeRiskTypes) {
    rules[riskType] = sceneRules[riskType][RuntimeSafetyScene.ToolCall]
      ?? RuntimeSafetyAction.Ask;
  }
  return rules;
};

const isRecord = (value: unknown): value is Record<string, unknown> => (
  value !== null && typeof value === 'object' && !Array.isArray(value)
);

const text = (value: unknown, maxLength: number): string => (
  typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
);

const isDomain = (value: string): boolean => {
  if (value === '*') return true;
  if (
    value.includes('://')
    || value.includes('/')
    || value.includes('?')
    || value.includes('#')
    || value.includes('@')
    || (value.includes(':') && !value.startsWith('['))
  ) return false;
  const hostname = value.startsWith('*.') ? value.slice(2) : value;
  const unbracketed = hostname.startsWith('[') && hostname.endsWith(']')
    ? hostname.slice(1, -1)
    : hostname;
  return Boolean(unbracketed)
    && !unbracketed.includes('..')
    && /^[a-z0-9.:-]+$/u.test(unbracketed);
};

export const normalizeEnterpriseSandboxPolicy = (
  value: unknown,
): EnterpriseSandboxPolicy | undefined => {
  if (!isRecord(value) || typeof value.enabled !== 'boolean') return undefined;
  const fileRules = (Array.isArray(value.fileRules) ? value.fileRules : [])
    .slice(0, 100)
    .flatMap((raw): SandboxFileRule[] => {
      if (!isRecord(raw)) return [];
      const path = text(raw.path, 500);
      if (!path || !isAction(raw.read) || !isAction(raw.write) || !isAction(raw.delete)) return [];
      return [{ path, read: raw.read, write: raw.write, delete: raw.delete }];
    });
  const commandRules = (Array.isArray(value.commandRules) ? value.commandRules : [])
    .slice(0, 100)
    .flatMap((raw): SandboxCommandRule[] => {
      if (!isRecord(raw)) return [];
      const prefix = text(raw.prefix, 200);
      if (!prefix || !isAction(raw.action)) return [];
      return [{ prefix, action: raw.action }];
    });
  const networkRules = (Array.isArray(value.networkRules) ? value.networkRules : [])
    .slice(0, 100)
    .flatMap((raw): SandboxNetworkRule[] => {
      if (!isRecord(raw)) return [];
      const domain = text(raw.domain, 253).toLowerCase();
      if (!domain || !isDomain(domain) || !isAction(raw.action)) return [];
      return [{ domain, action: raw.action }];
    });
  const hasSensitiveData = value.sensitiveEnabled !== undefined || value.sensitiveRules !== undefined;
  const hasOtherPolicy = value.deletionProtectionEnabled !== undefined
    || value.batchDeleteApprovalThreshold !== undefined
    || value.runtimeEnabled !== undefined
    || value.runtimeTools !== undefined;
  const hasRuntimeSafety = value.runtimeSafetyEnabled !== undefined
    || value.runtimeSafetyRules !== undefined
    || value.runtimeSafetySceneRules !== undefined;
  const rawThreshold = Number(value.batchDeleteApprovalThreshold);
  const batchDeleteApprovalThreshold = Number.isInteger(rawThreshold)
    && rawThreshold >= 1
    && rawThreshold <= 10000
    ? rawThreshold
    : 20;
  const legacyRuntimeSafetyRules = normalizeRuntimeSafetyRules(value.runtimeSafetyRules);
  const runtimeSafetySceneRules = normalizeRuntimeSafetySceneRules(
    value.runtimeSafetySceneRules,
    legacyRuntimeSafetyRules,
  );
  return {
    ...(typeof value.policyId === 'string' && value.policyId.trim()
      ? { policyId: value.policyId.trim().slice(0, 100) }
      : {}),
    ...(typeof value.policyName === 'string' && value.policyName.trim()
      ? { policyName: value.policyName.trim().slice(0, 100) }
      : {}),
    enabled: value.enabled,
    fileRules,
    commandRules,
    networkRules,
    ...(hasSensitiveData ? {
      sensitiveEnabled: value.sensitiveEnabled === true,
      sensitiveRules: normalizeEnterpriseSensitiveDataRules(value.sensitiveRules),
    } : {}),
    ...(hasOtherPolicy ? {
      deletionProtectionEnabled: value.deletionProtectionEnabled === true,
      batchDeleteApprovalThreshold,
      runtimeEnabled: value.runtimeEnabled !== false,
      runtimeTools: normalizeRuntimeTools(value.runtimeTools),
    } : {}),
    ...(hasRuntimeSafety ? {
      runtimeSafetyEnabled: value.runtimeSafetyEnabled === true,
      runtimeSafetyRules: deriveRuntimeSafetyRules(runtimeSafetySceneRules),
      runtimeSafetySceneRules,
    } : {}),
  };
};

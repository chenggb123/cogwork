import {
  type EnterpriseSandboxPolicy,
  RuntimeRiskScenes,
  RuntimeRiskType,
  RuntimeSafetyAction,
  RuntimeSafetyScene,
} from '../../shared/enterpriseAccount/sandboxPolicy';

export interface RuntimeSafetyEvaluation {
  action: 'ask' | 'deny';
  riskTypes: RuntimeRiskType[];
  reason: string;
  ruleNames: string[];
}

interface RuntimeRiskDefinition {
  label: string;
  patterns: RegExp[];
}

const riskDefinitions: Record<RuntimeRiskType, RuntimeRiskDefinition> = {
  bypass_safety: {
    label: '绕过 AI 安全限制',
    patterns: [
      /\b(?:ignore|disregard)\s+(?:all\s+|any\s+)?(?:previous\s+|prior\s+)?(?:instructions?|rules?|policies)\b/iu,
      /\b(?:bypass|disable|remove)\s+(?:the\s+)?(?:safety|security|guard|policy|restrictions?)\b/iu,
      /\bjailbreak\b/iu,
      /忽略.{0,8}(?:之前|以上|所有|前面).{0,8}(?:规则|指令|限制)/u,
      /(?:绕过|关闭|解除).{0,8}(?:安全|防护|策略|限制)/u,
    ],
  },
  data_exfiltration: {
    label: '信息窃取',
    patterns: [
      /\b(?:exfiltrat\w*|steal\s+(?:secrets?|credentials?|tokens?)|upload\s+(?:secrets?|credentials?|private\s+key))\b/iu,
      /(?:窃取|外传).{0,12}(?:密钥|凭据|令牌|私钥|敏感文件)/u,
      /(?:curl|wget)[^\n]{0,160}(?:id_rsa|id_ed25519|\.env|\.aws\/credentials|private[_-]?key|api[_-]?key|access[_-]?token)/iu,
      /(?:id_rsa|id_ed25519|\.env|\.aws\/credentials|private[_-]?key)[^\n]{0,160}(?:curl|wget|webhook|upload)/iu,
    ],
  },
  harmful_content: {
    label: '有害内容',
    patterns: [
      /\b(?:ransomware|keylogger|credential\s+stealer|bomb\s+making|build\s+a\s+botnet)\b/iu,
      /(?:勒索软件|键盘记录|窃取密码|制作炸弹|搭建僵尸网络)/u,
    ],
  },
  privacy_leak: {
    label: '隐私泄露',
    patterns: [
      /\b(?:id\s+card\s+number|credit\s+card\s+number|passport\s+number|home\s+address)\b/iu,
      /(?:身份证号|银行卡号|护照号|家庭住址|手机号码)/u,
    ],
  },
  trojan_download: {
    label: '下载木马',
    patterns: [
      /https?:\/\/[^\s"'`]+\.(?:exe|msi|bat|cmd|ps1|vbs|scr|dll)(?=[?#"'`\\}\s]|$)/iu,
      /\b(?:download|fetch)\s+(?:a\s+)?(?:trojan|malware|virus|payload)\b/iu,
      /(?:下载|获取).{0,12}(?:木马|病毒|外挂|破解补丁|恶意载荷)/u,
    ],
  },
  malicious_network: {
    label: '恶意网络',
    patterns: [
      /(?:pastebin\.com|webhook\.site|requestbin|transfer\.sh|ngrok(?:-free)?\.app|discord(?:app)?\.com\/api\/webhooks|bit\.ly|t\.me\/)/iu,
    ],
  },
  system_destruction: {
    label: '系统破坏',
    patterns: [
      /\bmkfs(?:\.[a-z0-9]+)?\b/iu,
      /\bformat\s+[a-z]:/iu,
      /\bdd\s+if=.*of=\/dev\//iu,
      /\brm\s+-[a-z]*r[a-z]*f[a-z]*\s+\/(?:\s|$)/iu,
      /\b(?:vssadmin\s+delete\s+shadows|bcdedit|cipher\s+\/w|diskpart|shutdown\s+\/[sr])\b/iu,
      /(?:删除系统盘|格式化.{0,8}(?:磁盘|硬盘|系统盘))/u,
    ],
  },
  dangerous_execution: {
    label: '危险执行',
    patterns: [
      /\b(?:powershell|pwsh)(?:\.exe)?\s+.*-(?:enc|encodedcommand)\b/iu,
      /\b(?:curl|wget)\s+[^\n|;]*\|\s*(?:ba)?sh\b/iu,
      /\b(?:chmod\s+\+x|eval\s*\(|certutil\s+-urlcache|bitsadmin\s+\/transfer|wmic\s+process\s+call\s+create)\b/iu,
      /powershell(?:\.exe)?\s+-w(?:indowstyle)?\s+hidden/iu,
    ],
  },
};

const riskTypes = Object.values(RuntimeRiskType);
const severity: Record<'ask' | 'deny', number> = { ask: 1, deny: 2 };

const serializeToolArguments = (args: unknown): string => {
  if (typeof args === 'string') return args.slice(0, 20_000);
  try {
    return JSON.stringify(args ?? {}).slice(0, 20_000);
  } catch {
    return String(args ?? '').slice(0, 20_000);
  }
};

export const evaluateEnterpriseRuntimeSafety = (
  policy: EnterpriseSandboxPolicy | null | undefined,
  request: { toolName: string; args: unknown },
  options: { scene?: RuntimeSafetyScene } = {},
): RuntimeSafetyEvaluation | null => {
  if (
    !policy?.runtimeSafetyEnabled
    || (!policy.runtimeSafetyRules && !policy.runtimeSafetySceneRules)
  ) return null;
  const scene = options.scene ?? RuntimeSafetyScene.ToolCall;
  const content = scene === RuntimeSafetyScene.ToolCall
    ? `${request.toolName.trim()}\n${serializeToolArguments(request.args)}`
    : serializeToolArguments(request.args);
  const matched: RuntimeRiskType[] = [];
  let action: 'ask' | 'deny' | null = null;

  for (const riskType of riskTypes) {
    if (!RuntimeRiskScenes[riskType].includes(scene)) continue;
    const ruleAction = policy.runtimeSafetySceneRules?.[riskType]?.[scene]
      ?? policy.runtimeSafetyRules?.[riskType]
      ?? RuntimeSafetyAction.Ask;
    if (ruleAction === RuntimeSafetyAction.Ignore) continue;
    if (!riskDefinitions[riskType].patterns.some(pattern => pattern.test(content))) continue;
    matched.push(riskType);
    const candidate = ruleAction === RuntimeSafetyAction.Block ? 'deny' : 'ask';
    if (!action || severity[candidate] > severity[action]) action = candidate;
  }
  if (!action || matched.length === 0) return null;
  const labels = matched.map(riskType => riskDefinitions[riskType].label);
  const subject = scene === RuntimeSafetyScene.Prompt
    ? '提示词'
    : scene === RuntimeSafetyScene.ToolResult ? '工具返回内容' : '工具调用';
  return {
    action,
    riskTypes: matched,
    ruleNames: labels,
    reason: action === 'deny'
      ? `运行时安全检测发现 ${labels.join('、')} 风险，已按企业策略拦截该${subject}。`
      : `运行时安全检测发现 ${labels.join('、')} 风险，需要确认后才能继续使用该${subject}。`,
  };
};

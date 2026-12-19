import {
  EnterpriseClientFeature,
  type EnterpriseClientFeature as EnterpriseClientFeatureValue,
} from '../../shared/enterpriseAccount/clientPolicy';

export const TerminalExecutionToolCategory = {
  Shell: 'shell',
  Node: 'node',
  Python: 'python',
} as const;
export type TerminalExecutionToolCategory = (
  typeof TerminalExecutionToolCategory
)[keyof typeof TerminalExecutionToolCategory];

const SHELL_TOOLS = new Set(['bash', 'pwsh', 'shell', 'exec', 'terminal_exec']);
const NODE_TOOLS = new Set(['node', 'node_exec', 'run_node']);
const PYTHON_TOOLS = new Set(['python', 'python_exec', 'run_python']);

export const getTerminalExecutionToolCategory = (
  toolName: string,
): TerminalExecutionToolCategory | null => {
  const normalized = toolName.trim().toLowerCase();
  if (SHELL_TOOLS.has(normalized)) return TerminalExecutionToolCategory.Shell;
  if (NODE_TOOLS.has(normalized)) return TerminalExecutionToolCategory.Node;
  if (PYTHON_TOOLS.has(normalized)) return TerminalExecutionToolCategory.Python;
  return null;
};

export const getEnterpriseTerminalExecutionDenialFeature = (
  toolName: string,
  isAllowed: (feature: EnterpriseClientFeatureValue) => boolean,
): EnterpriseClientFeatureValue | null => {
  if (!isAllowed(EnterpriseClientFeature.TerminalExecution)) {
    return EnterpriseClientFeature.TerminalExecution;
  }
  const category = getTerminalExecutionToolCategory(toolName);
  if (category === TerminalExecutionToolCategory.Node) {
    return isAllowed(EnterpriseClientFeature.NodeExecution)
      ? null
      : EnterpriseClientFeature.NodeExecution;
  }
  if (category === TerminalExecutionToolCategory.Python) {
    return isAllowed(EnterpriseClientFeature.PythonExecution)
      ? null
      : EnterpriseClientFeature.PythonExecution;
  }
  return null;
};

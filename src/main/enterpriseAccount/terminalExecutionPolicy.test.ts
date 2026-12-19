import { describe, expect, test } from 'vitest';

import {
  EnterpriseClientFeature,
  type EnterpriseClientFeature as EnterpriseClientFeatureValue,
} from '../../shared/enterpriseAccount/clientPolicy';
import {
  getEnterpriseTerminalExecutionDenialFeature,
  getTerminalExecutionToolCategory,
  TerminalExecutionToolCategory,
} from './terminalExecutionPolicy';

const allowedExcept = (
  denied: EnterpriseClientFeatureValue[] = [],
): ((feature: EnterpriseClientFeatureValue) => boolean) => (
  feature => !denied.includes(feature)
);

describe('terminal execution feature policy', () => {
  test.each([
    ['bash', TerminalExecutionToolCategory.Shell],
    ['pwsh', TerminalExecutionToolCategory.Shell],
    ['node_exec', TerminalExecutionToolCategory.Node],
    ['run_python', TerminalExecutionToolCategory.Python],
    ['read_file', null],
  ])('classifies %s as %s', (toolName, category) => {
    expect(getTerminalExecutionToolCategory(toolName)).toBe(category);
  });

  test('keeps the master terminal switch authoritative', () => {
    const isAllowed = allowedExcept([EnterpriseClientFeature.TerminalExecution]);
    expect(getEnterpriseTerminalExecutionDenialFeature('node_exec', isAllowed))
      .toBe(EnterpriseClientFeature.TerminalExecution);
    expect(getEnterpriseTerminalExecutionDenialFeature('python_exec', isAllowed))
      .toBe(EnterpriseClientFeature.TerminalExecution);
    expect(getEnterpriseTerminalExecutionDenialFeature('bash', isAllowed))
      .toBe(EnterpriseClientFeature.TerminalExecution);
  });

  test('blocks direct runtimes independently while preserving other tools', () => {
    const noNode = allowedExcept([EnterpriseClientFeature.NodeExecution]);
    expect(getEnterpriseTerminalExecutionDenialFeature('node_exec', noNode))
      .toBe(EnterpriseClientFeature.NodeExecution);
    expect(getEnterpriseTerminalExecutionDenialFeature('python_exec', noNode)).toBeNull();
    expect(getEnterpriseTerminalExecutionDenialFeature('bash', noNode)).toBeNull();

    const noPython = allowedExcept([EnterpriseClientFeature.PythonExecution]);
    expect(getEnterpriseTerminalExecutionDenialFeature('run_python', noPython))
      .toBe(EnterpriseClientFeature.PythonExecution);
    expect(getEnterpriseTerminalExecutionDenialFeature('run_node', noPython)).toBeNull();
    expect(getEnterpriseTerminalExecutionDenialFeature('read_file', noPython)).toBeNull();
  });
});

import { describe, expect, test } from 'vitest';

import {
  CoworkCollaborationMode,
  isCoworkCollaborationMode,
  resolveEffectiveCoworkCollaborationMode,
} from './collaborationMode';

describe('cowork collaboration mode', () => {
  test('recognizes only the three supported work modes', () => {
    expect(isCoworkCollaborationMode('default')).toBe(true);
    expect(isCoworkCollaborationMode('ask')).toBe(true);
    expect(isCoworkCollaborationMode('plan')).toBe(true);
    expect(isCoworkCollaborationMode('auto')).toBe(false);
    expect(isCoworkCollaborationMode(null)).toBe(false);
  });

  test('keeps Ask active and lets explicit plan implementation approval return to default', () => {
    expect(resolveEffectiveCoworkCollaborationMode({
      requestedMode: CoworkCollaborationMode.Ask,
      goalInputActive: false,
      prompt: '解释这个文件',
    })).toBe(CoworkCollaborationMode.Ask);
    expect(resolveEffectiveCoworkCollaborationMode({
      requestedMode: CoworkCollaborationMode.Plan,
      goalInputActive: false,
      prompt: '按照计划开始实现',
    })).toBe(CoworkCollaborationMode.Default);
    expect(resolveEffectiveCoworkCollaborationMode({
      requestedMode: CoworkCollaborationMode.Plan,
      goalInputActive: false,
      prompt: '继续完善计划',
    })).toBe(CoworkCollaborationMode.Plan);
  });

  test('goal input wins over both restricted modes', () => {
    for (const requestedMode of [CoworkCollaborationMode.Ask, CoworkCollaborationMode.Plan]) {
      expect(resolveEffectiveCoworkCollaborationMode({
        requestedMode,
        goalInputActive: true,
        prompt: 'create a goal',
      })).toBe(CoworkCollaborationMode.Default);
    }
  });
});

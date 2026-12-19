import { describe, expect, test, vi } from 'vitest';

import type { CoworkSelectedTextSnippet } from '../../../shared/cowork/selectedText';
import { type DshCoworkStorePort,DshRuntimeAdapter } from './dshRuntimeAdapter';

const store = {} as DshCoworkStorePort;
const hostManager = {
  start: vi.fn(async () => undefined),
  isReady: vi.fn(() => true),
  getClient: vi.fn(),
  bindSessionContext: vi.fn(),
  deleteSessionFiles: vi.fn(),
};
const snippet = (text: string): CoworkSelectedTextSnippet => ({
  id: 'snippet-1',
  text,
  createdAt: 1,
});

describe('DSH runtime sensitive-data boundary', () => {
  test('auto-redacts start and continue prompts and selected text before runTurn', async () => {
    const sanitizeEnterpriseSensitivePrompt = vi.fn(
      ({ segments }: { segments: string[] }) => segments.map(segment => (
        segment.replace(/AKID[0-9A-Za-z]+/gu, '[REDACTED]')
      )),
    );
    const adapter = new DshRuntimeAdapter({
      hostManager: hostManager as never,
      store,
      sanitizeEnterpriseSensitivePrompt,
    });
    const runTurn = vi.spyOn(adapter as unknown as {
      runTurn: (...args: unknown[]) => Promise<void>;
    }, 'runTurn').mockResolvedValue(undefined);

    await adapter.startSession('session-1', '主消息 AKID12345678', {
      selectedTextSnippets: [snippet('引用 AKID87654321')],
    });
    expect(sanitizeEnterpriseSensitivePrompt).toHaveBeenLastCalledWith({
      segments: ['主消息 AKID12345678', '引用 AKID87654321'],
      sessionId: 'session-1',
      operation: 'start',
    });
    expect(runTurn).toHaveBeenLastCalledWith(
      'session-1',
      '主消息 [REDACTED]',
      expect.objectContaining({
        selectedTextSnippets: [expect.objectContaining({ text: '引用 [REDACTED]' })],
      }),
    );

    await adapter.continueSession('session-1', '继续 AKIDABCDEFGH', {
      selectedTextSnippets: [snippet('再引用 AKIDZXCVBNML')],
    });
    expect(sanitizeEnterpriseSensitivePrompt).toHaveBeenLastCalledWith({
      segments: ['继续 AKIDABCDEFGH', '再引用 AKIDZXCVBNML'],
      sessionId: 'session-1',
      operation: 'continue',
    });
    expect(runTurn).toHaveBeenLastCalledWith(
      'session-1',
      '继续 [REDACTED]',
      expect.objectContaining({
        selectedTextSnippets: [expect.objectContaining({ text: '再引用 [REDACTED]' })],
      }),
    );
  });

  test('blocks a background prompt when the sanitizer rejects it', async () => {
    const adapter = new DshRuntimeAdapter({
      hostManager: hostManager as never,
      store,
      sanitizeEnterpriseSensitivePrompt: vi.fn(() => null),
    });
    const runTurn = vi.spyOn(adapter as unknown as {
      runTurn: (...args: unknown[]) => Promise<void>;
    }, 'runTurn').mockResolvedValue(undefined);

    await expect(adapter.startSession('session-1', 'AKID12345678'))
      .rejects.toThrow(/敏感数据|sensitive-data/iu);
    await expect(adapter.continueSession('session-1', 'AKID12345678'))
      .rejects.toThrow(/敏感数据|sensitive-data/iu);
    expect(runTurn).not.toHaveBeenCalled();
  });

  test('passes every prompt segment to runtime safety before sanitizing', async () => {
    const order: string[] = [];
    const guardEnterpriseRuntimePrompt = vi.fn(async () => {
      order.push('guard');
      return { allowed: true };
    });
    const sanitizeEnterpriseSensitivePrompt = vi.fn(({ segments }: { segments: string[] }) => {
      order.push('sanitize');
      return segments;
    });
    const adapter = new DshRuntimeAdapter({
      hostManager: hostManager as never,
      store,
      guardEnterpriseRuntimePrompt,
      sanitizeEnterpriseSensitivePrompt,
    });
    const runTurn = vi.spyOn(adapter as unknown as {
      runTurn: (...args: unknown[]) => Promise<void>;
    }, 'runTurn').mockResolvedValue(undefined);

    await adapter.startSession('session-1', '主消息', {
      selectedTextSnippets: [snippet('引用片段')],
      userMessageContent: '展示给成员的消息',
    });
    expect(guardEnterpriseRuntimePrompt).toHaveBeenLastCalledWith({
      segments: ['主消息', '引用片段', '展示给成员的消息'],
      sessionId: 'session-1',
      operation: 'start',
    });
    expect(order.slice(0, 2)).toEqual(['guard', 'sanitize']);

    await adapter.continueSession('session-1', '继续消息', {
      selectedTextSnippets: [snippet('继续引用')],
      userMessageContent: '继续展示消息',
    });
    expect(guardEnterpriseRuntimePrompt).toHaveBeenLastCalledWith({
      segments: ['继续消息', '继续引用', '继续展示消息'],
      sessionId: 'session-1',
      operation: 'continue',
    });
    expect(runTurn).toHaveBeenCalledTimes(2);
  });

  test('blocks rejected runtime prompts before sanitizing or running a turn', async () => {
    const guardEnterpriseRuntimePrompt = vi.fn(
      ({ operation }: { operation: 'start' | 'continue' }) => ({
        allowed: false,
        reason: `runtime-blocked-${operation}`,
      }),
    );
    const sanitizeEnterpriseSensitivePrompt = vi.fn();
    const adapter = new DshRuntimeAdapter({
      hostManager: hostManager as never,
      store,
      guardEnterpriseRuntimePrompt,
      sanitizeEnterpriseSensitivePrompt,
    });
    const runTurn = vi.spyOn(adapter as unknown as {
      runTurn: (...args: unknown[]) => Promise<void>;
    }, 'runTurn').mockResolvedValue(undefined);

    await expect(adapter.startSession('session-1', '风险提示词'))
      .rejects.toThrow('runtime-blocked-start');
    await expect(adapter.continueSession('session-1', '继续风险提示词'))
      .rejects.toThrow('runtime-blocked-continue');
    expect(sanitizeEnterpriseSensitivePrompt).not.toHaveBeenCalled();
    expect(runTurn).not.toHaveBeenCalled();
  });
});

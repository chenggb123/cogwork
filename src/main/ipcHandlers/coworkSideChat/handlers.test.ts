import { EventEmitter } from 'events';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import {
  CoworkSideChatIpcChannel,
  CoworkSideChatStatus,
} from '../../../shared/cowork/sideChat';
import { EnterpriseSensitiveDataSubmissionCode } from '../../../shared/enterpriseAccount/sensitiveDataPolicy';
import type { DshSideChatManager } from '../../libs/dsh/dshSideChatManager';

const registeredHandlers = new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>();

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn((channel: string, handler: (event: unknown, ...args: unknown[]) => Promise<unknown>) => {
      registeredHandlers.set(channel, handler);
    }),
  },
  BrowserWindow: {
    getAllWindows: vi.fn(() => []),
  },
}));

import { registerCoworkSideChatHandlers, wireCoworkSideChatEvents } from './handlers';

describe('coworkSideChat IPC handlers', () => {
  beforeEach(() => {
    registeredHandlers.clear();
  });

  test('registers CRUD, streaming, promote, and permission handlers and forwards events to windows', async () => {
    const fakeManager = Object.assign(new EventEmitter(), {
      getParentSessionId: vi.fn(() => 'p-1'),
      listSideChats: vi.fn(() => []),
      getSideChat: vi.fn(() => ({ sideChat: null, pendingPermissions: [] })),
      createSideChat: vi.fn(() => ({ id: 'sc-1', parentSessionId: 'p-1', title: 'Side chat', messages: [] })),
      sendMessage: vi.fn(async () => undefined),
      stopSideChat: vi.fn(async () => true),
      renameSideChat: vi.fn((id: string, title: string) => ({ id, title })),
      deleteSideChat: vi.fn(async () => true),
      promoteSideChat: vi.fn(async () => ({ id: 'promoted-1' })),
      respondToPermission: vi.fn(() => true),
    });

    const onSessionsChanged = vi.fn();
    const canRead = (id: string) => id === 'p-1';
    registerCoworkSideChatHandlers({
      getSideChatManager: () => fakeManager as unknown as DshSideChatManager,
      ensureEngineReady: vi.fn(async () => ({ ready: true })),
      canRead,
      captureAccount: () => () => true,
      onSessionsChanged,
    });

    const createRes = await registeredHandlers.get(CoworkSideChatIpcChannel.Create)!(
      {},
      { parentSessionId: 'p-1' },
    );
    expect(createRes).toEqual({
      success: true,
      sideChat: { id: 'sc-1', parentSessionId: 'p-1', title: 'Side chat', messages: [] },
    });

    const sendRes = await registeredHandlers.get(CoworkSideChatIpcChannel.SendMessage)!(
      {},
      { parentSessionId: 'p-1', sideChatId: 'sc-1', prompt: 'Hello' },
    );
    expect(sendRes).toEqual({ success: true });
    expect(fakeManager.sendMessage).toHaveBeenCalledWith(expect.objectContaining({
      parentSessionId: 'p-1',
      sideChatId: 'sc-1',
      prompt: 'Hello',
    }));

    const promoteRes = await registeredHandlers.get(CoworkSideChatIpcChannel.Promote)!(
      {},
      { parentSessionId: 'p-1', sideChatId: 'sc-1' },
    );
    expect(promoteRes).toEqual({ success: true, sessionId: 'promoted-1' });
    expect(onSessionsChanged).toHaveBeenCalledWith(['promoted-1']);

    const sent: Array<{ channel: string; payload: unknown }> = [];
    const unwire = wireCoworkSideChatEvents(
      fakeManager as unknown as DshSideChatManager,
      canRead,
      () => [{
        isDestroyed: () => false,
        webContents: { send: (channel: string, payload: unknown) => sent.push({ channel, payload }) } as never,
      }],
    );

    fakeManager.emit('message', { parentSessionId: 'hidden', sideChatId: 'foreign' });
    fakeManager.emit('permissionRequest', { parentSessionId: 'hidden', sideChatId: 'foreign' });
    fakeManager.emit('status', {
      parentSessionId: 'p-1',
      sideChatId: 'sc-1',
      status: CoworkSideChatStatus.Running,
    });
    expect(sent).toEqual([{
      channel: CoworkSideChatIpcChannel.StreamStatus,
      payload: { parentSessionId: 'p-1', sideChatId: 'sc-1', status: CoworkSideChatStatus.Running },
    }]);
    unwire();
  });

  test('checks the stored parent for side-chat reads, edits and approvals', async () => {
    const fakeManager = {
      getParentSessionId: () => 'hidden',
      listSideChats: vi.fn(),
      getSideChat: vi.fn(),
      deleteSideChat: vi.fn(),
      respondToPermission: vi.fn(),
    };
    registerCoworkSideChatHandlers({
      getSideChatManager: () => fakeManager as unknown as DshSideChatManager,
      captureAccount: () => () => true,
      canRead: id => id === 'visible',
      ensureEngineReady: vi.fn(),
    });
    for (const channel of [CoworkSideChatIpcChannel.Get, CoworkSideChatIpcChannel.Delete, CoworkSideChatIpcChannel.RespondPermission]) {
      const result = await registeredHandlers.get(channel)!({}, {
        parentSessionId: 'visible', sideChatId: 'foreign', requestId: 'req', result: { behavior: 'allow' },
      });
      expect(result).toMatchObject({ success: false });
    }
    expect(await registeredHandlers.get(CoworkSideChatIpcChannel.List)!({}, { parentSessionId: 'hidden' }))
      .toMatchObject({ success: false });
    expect(fakeManager.listSideChats).not.toHaveBeenCalled();
    expect(fakeManager.getSideChat).not.toHaveBeenCalled();
    expect(fakeManager.deleteSideChat).not.toHaveBeenCalled();
    expect(fakeManager.respondToPermission).not.toHaveBeenCalled();
  });

  test('drops a queued send when the account changes during engine startup', async () => {
    let epoch = 0;
    const fakeManager = { getParentSessionId: () => 'p-1', sendMessage: vi.fn() };
    registerCoworkSideChatHandlers({
      getSideChatManager: () => fakeManager as unknown as DshSideChatManager,
      captureAccount: () => {
        const captured = epoch;
        return () => captured === epoch;
      },
      canRead: () => true,
      ensureEngineReady: async () => {
        epoch++;
        return { ready: true };
      },
    });

    const sent = await registeredHandlers.get(CoworkSideChatIpcChannel.SendMessage)!({}, {
      parentSessionId: 'p-1', sideChatId: 'sc-1', prompt: 'Hello',
    });
    expect(sent).toMatchObject({ success: false });
    expect(fakeManager.sendMessage).not.toHaveBeenCalled();
  });

  test('challenges and redacts a side-chat prompt before calling the manager', async () => {
    const fakeManager = {
      getParentSessionId: () => 'p-1',
      sendMessage: vi.fn(async () => undefined),
    };
    const prepareSensitiveData = vi.fn()
      .mockReturnValueOnce({
        status: 'challenge',
        code: EnterpriseSensitiveDataSubmissionCode.ConfirmationRequired,
        challenge: {
          token: 'side-token',
          matches: [{ ruleId: 'key', displayName: '企业密钥', count: 1 }],
          allowedActions: ['allow', 'redact', 'deny'],
        },
      })
      .mockReturnValueOnce({
        status: 'allow',
        segments: ['分析 [REDACTED]', '引用 [REDACTED]'],
      });
    registerCoworkSideChatHandlers({
      getSideChatManager: () => fakeManager as unknown as DshSideChatManager,
      captureAccount: () => () => true,
      canRead: () => true,
      ensureEngineReady: vi.fn(async () => ({ ready: true })),
      prepareSensitiveData,
    });
    const handler = registeredHandlers.get(CoworkSideChatIpcChannel.SendMessage)!;
    const payload = {
      parentSessionId: 'p-1',
      sideChatId: 'sc-1',
      submissionId: 'sub-1',
      prompt: '分析 AKID12345678',
      displayPrompt: '分析 AKID12345678',
      selectedTextSnippets: [{
        id: 'snippet-1',
        text: '引用 AKID87654321',
        createdAt: 1,
      }],
    };
    const challenge = await handler({}, payload);
    expect(challenge).toMatchObject({
      success: false,
      code: EnterpriseSensitiveDataSubmissionCode.ConfirmationRequired,
      enterpriseSensitiveData: { token: 'side-token' },
    });
    expect(fakeManager.sendMessage).not.toHaveBeenCalled();

    const approved = await handler({}, {
      ...payload,
      enterpriseSensitiveDataApproval: { token: 'side-token', action: 'redact' },
    });
    expect(approved).toEqual({ success: true });
    expect(prepareSensitiveData).toHaveBeenLastCalledWith({
      segments: ['分析 AKID12345678', '引用 AKID87654321'],
      scope: 'side-chat:p-1:sc-1:sub-1',
      approval: { token: 'side-token', action: 'redact' },
    });
    expect(fakeManager.sendMessage).toHaveBeenCalledWith(expect.objectContaining({
      prompt: '分析 [REDACTED]',
      displayPrompt: '分析 [REDACTED]',
      selectedTextSnippets: [expect.objectContaining({ text: '引用 [REDACTED]' })],
    }));
  });
});

import { afterEach, expect, test, vi } from 'vitest';

import type { CoworkSideChatListResponse } from '../../shared/cowork/sideChat';
import {
  EnterpriseSensitiveDataSubmissionCode,
  SensitiveDataAction,
} from '../../shared/enterpriseAccount/sensitiveDataPolicy';
import { coworkSideChatService } from './coworkSideChat';
import {
  getEnterpriseSensitiveDataPrompt,
  resetEnterpriseSensitiveDataPromptForTests,
  resolveEnterpriseSensitiveDataPrompt,
} from './enterpriseSensitiveDataPrompt';

const harness = vi.hoisted(() => ({ epoch: 1, dispatch: vi.fn() }));
vi.mock('../store', () => ({
  store: {
    dispatch: harness.dispatch,
    getState: () => ({ auth: { ownerAccountKey: 'owner', accountGeneration: harness.epoch } }),
  },
}));

afterEach(() => {
  coworkSideChatService.destroyListeners();
  resetEnterpriseSensitiveDataPromptForTests();
  vi.unstubAllGlobals();
});

test('ignores a pending list response when the account changes before IPC returns', async () => {
  let resolveList!: (response: CoworkSideChatListResponse) => void;
  const list = new Promise<CoworkSideChatListResponse>(resolve => { resolveList = resolve; });
  const subscribe = () => () => {};
  vi.stubGlobal('window', { electron: { cowork: { sideChat: {
    list: () => list,
    onStreamMessage: subscribe,
    onStreamMessageUpdate: subscribe,
    onStreamStatus: subscribe,
    onStreamMetaChanged: subscribe,
    onStreamPermission: subscribe,
    onStreamPermissionResolved: subscribe,
  } } } });

  const loading = coworkSideChatService.loadList('previous-parent');
  harness.epoch++;
  resolveList({ success: true, sideChats: [] });
  expect(await loading).toEqual([]);
  expect(harness.dispatch).not.toHaveBeenCalled();
});

test('retries a sensitive side-chat send with the one-time redact approval', async () => {
  const subscribe = () => () => {};
  const challenge = {
    token: 'side-chat-token',
    matches: [{ ruleId: 'company-key', displayName: '企业访问密钥', count: 1 }],
    allowedActions: [SensitiveDataAction.Allow, SensitiveDataAction.Redact, SensitiveDataAction.Deny],
  };
  const sendMessage = vi.fn()
    .mockResolvedValueOnce({
      success: false,
      code: EnterpriseSensitiveDataSubmissionCode.ConfirmationRequired,
      enterpriseSensitiveData: challenge,
    })
    .mockResolvedValueOnce({ success: true });
  vi.stubGlobal('window', { electron: { cowork: { sideChat: {
    sendMessage,
    onStreamMessage: subscribe,
    onStreamMessageUpdate: subscribe,
    onStreamStatus: subscribe,
    onStreamMetaChanged: subscribe,
    onStreamPermission: subscribe,
    onStreamPermissionResolved: subscribe,
  } } } });

  const pending = coworkSideChatService.sendMessage({
    parentSessionId: 'parent-1',
    sideChatId: 'side-1',
    prompt: '分析 AKID12345678',
  });
  await vi.waitFor(() => expect(getEnterpriseSensitiveDataPrompt()).toEqual(challenge));
  resolveEnterpriseSensitiveDataPrompt(SensitiveDataAction.Redact);
  await expect(pending).resolves.toEqual({ success: true });
  expect(sendMessage).toHaveBeenCalledTimes(2);
  expect(sendMessage.mock.calls[1]?.[0]).toMatchObject({
    prompt: '分析 AKID12345678',
    enterpriseSensitiveDataApproval: {
      token: 'side-chat-token',
      action: SensitiveDataAction.Redact,
    },
  });
  expect(sendMessage.mock.calls[1]?.[0].submissionId).toBe(
    sendMessage.mock.calls[0]?.[0].submissionId,
  );
});

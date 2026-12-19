import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { UsageEntry } from '../../shared/analytics/usage';
import {
  EnterpriseSensitiveDataSubmissionCode,
  SensitiveDataAction,
} from '../../shared/enterpriseAccount/sensitiveDataPolicy';
import { store } from '../store';
import { resetAccountSessionData } from '../store/accountSessionBoundary';
import { invalidateAuthAccountContext } from '../store/slices/authSlice';
import { setCurrentSession, setStreaming } from '../store/slices/coworkSlice';
import { type CoworkSession, CoworkSessionStatusValue } from '../types/cowork';
import { coworkService } from './cowork';
import {
  getEnterpriseSensitiveDataPrompt,
  resetEnterpriseSensitiveDataPromptForTests,
  resolveEnterpriseSensitiveDataPrompt,
} from './enterpriseSensitiveDataPrompt';
import { beginTaskSubmission, finishTaskSubmission } from './usageAnalytics';

vi.mock('./i18n', () => ({ i18nService: { t: (key: string) => key } }));
vi.mock('./usageAnalytics', () => ({
  beginTaskSubmission: vi.fn(),
  finishTaskSubmission: vi.fn(),
  resetDraftAnalytics: vi.fn(),
}));

const session = (): CoworkSession => ({
  id: 'session-1', title: 'Task', claudeSessionId: null, scheduledTaskId: null, status: CoworkSessionStatusValue.Running,
  pinned: false, createdAt: 1, updatedAt: 1, cwd: '/work', systemPrompt: '', executionMode: 'local',
  modelOverride: '', agentId: 'main', activeSkillIds: [], messages: [], messagesOffset: 0, totalMessages: 0,
});

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
};

beforeEach(() => {
  coworkService.destroy();
  store.dispatch(resetAccountSessionData());
  vi.clearAllMocks();
  resetEnterpriseSensitiveDataPromptForTests();
  vi.mocked(beginTaskSubmission).mockReturnValue({ taskId: 'task', turnId: 'turn', entry: UsageEntry.Direct });
});

afterEach(() => {
  coworkService.destroy();
  resetEnterpriseSensitiveDataPromptForTests();
  vi.unstubAllGlobals();
});

describe('account-bound task submissions', () => {
  test('sends local picker information and usage context together', async () => {
    const startSession = vi.fn().mockResolvedValue({ success: true, session: session() });
    vi.stubGlobal('window', { electron: { cowork: { startSession } } });
    const localInput = { text: 'Read the report', attachments: [] };
    await coworkService.startSession({ prompt: 'Read the report', localInput });
    expect(startSession).toHaveBeenCalledWith({
      prompt: 'Read the report', localInput, submissionId: expect.any(String),
      analytics: { taskId: 'task', turnId: 'turn', entry: UsageEntry.Direct },
    });
    expect(finishTaskSubmission).toHaveBeenCalledWith(expect.any(Object), 'session-1', undefined);
  });

  test.each([true, false])('an old start response cannot clear new-account streaming (success=%s)', async success => {
    const response = deferred<{ success: boolean; session?: CoworkSession }>();
    vi.stubGlobal('window', { electron: { cowork: { startSession: () => response.promise } } });
    const pending = coworkService.startSession({ prompt: 'Old account task' });
    store.dispatch(invalidateAuthAccountContext());
    store.dispatch(setCurrentSession(session()));
    store.dispatch(setStreaming(true));
    const currentSessions = store.getState().cowork.sessions;
    response.resolve({ success, session: { ...session(), id: 'old-session' } });
    await expect(pending).rejects.toThrow('accountSessionChanged');
    expect(store.getState().cowork.isStreaming).toBe(true);
    expect(store.getState().cowork.sessions).toEqual(currentSessions);
  });

  test.each([true, false])('an old continuation cannot alter the new account (IPC rejection=%s)', async rejects => {
    const response = deferred<{ success: boolean }>();
    vi.stubGlobal('window', { electron: { cowork: { continueSession: () => response.promise } } });
    store.dispatch(setCurrentSession(session()));
    const pending = coworkService.continueSession({ sessionId: 'session-1', prompt: 'Continue' });
    store.dispatch(invalidateAuthAccountContext());
    store.dispatch(setCurrentSession(session()));
    store.dispatch(setStreaming(true));
    if (rejects) response.reject(new Error('Disconnected'));
    else response.resolve({ success: false });
    await expect(pending).rejects.toThrow();
    expect(store.getState().cowork.isStreaming).toBe(true);
    expect(store.getState().cowork.currentSession?.messages).toEqual([]);
    expect(store.getState().cowork.currentSession?.status).toBe(CoworkSessionStatusValue.Running);
  });

  test('a same-account start IPC failure clears its optimistic streaming state', async () => {
    vi.stubGlobal('window', { electron: { cowork: {
      startSession: vi.fn().mockRejectedValue(new Error('Disconnected')),
    } } });
    await expect(coworkService.startSession({ prompt: 'Start' })).rejects.toThrow('Disconnected');
    expect(store.getState().cowork.isStreaming).toBe(false);
    expect(finishTaskSubmission).toHaveBeenCalledWith(expect.any(Object), undefined, expect.any(Error));
  });

  test('pauses a sensitive start behind one confirmation and retries with the approval', async () => {
    const challenge = {
      token: 'one-time-token',
      matches: [{ ruleId: 'company-key', displayName: '企业访问密钥', count: 1 }],
      allowedActions: [SensitiveDataAction.Allow, SensitiveDataAction.Redact, SensitiveDataAction.Deny],
    };
    const startSession = vi.fn()
      .mockResolvedValueOnce({
        success: false,
        code: EnterpriseSensitiveDataSubmissionCode.ConfirmationRequired,
        error: 'sensitive confirmation required',
        enterpriseSensitiveData: challenge,
      })
      .mockResolvedValueOnce({ success: true, session: session() });
    vi.stubGlobal('window', { electron: { cowork: { startSession } } });

    const pending = coworkService.startSession({ prompt: '分析 AKID12345678' });
    await vi.waitFor(() => expect(getEnterpriseSensitiveDataPrompt()).toEqual(challenge));
    expect(startSession).toHaveBeenCalledTimes(1);
    resolveEnterpriseSensitiveDataPrompt(SensitiveDataAction.Redact);
    await expect(pending).resolves.toMatchObject({ success: true, session: { id: 'session-1' } });
    expect(startSession).toHaveBeenCalledTimes(2);
    expect(startSession.mock.calls[1]?.[0]).toMatchObject({
      prompt: '分析 AKID12345678',
      enterpriseSensitiveDataApproval: {
        token: 'one-time-token',
        action: SensitiveDataAction.Redact,
      },
    });
    expect(startSession.mock.calls[1]?.[0].submissionId).toBe(
      startSession.mock.calls[0]?.[0].submissionId,
    );
  });

  test('cancelling a sensitive-data confirmation sends nothing and leaves the app idle', async () => {
    const startSession = vi.fn().mockResolvedValueOnce({
      success: false,
      code: EnterpriseSensitiveDataSubmissionCode.ConfirmationRequired,
      error: 'sensitive confirmation required',
      enterpriseSensitiveData: {
        token: 'cancel-token',
        matches: [{ ruleId: 'company-key', displayName: '企业访问密钥', count: 1 }],
        allowedActions: [SensitiveDataAction.Redact, SensitiveDataAction.Deny],
      },
    });
    vi.stubGlobal('window', { electron: { cowork: { startSession } } });
    const pending = coworkService.startSession({ prompt: 'AKID12345678' });
    await vi.waitFor(() => expect(getEnterpriseSensitiveDataPrompt()).not.toBeNull());
    resolveEnterpriseSensitiveDataPrompt(null);
    await expect(pending).resolves.toEqual({ success: false, session: null });
    expect(startSession).toHaveBeenCalledTimes(1);
    expect(store.getState().cowork.isStreaming).toBe(false);
  });

  test('resumes a paused continuation only after the sensitive-data choice', async () => {
    const challenge = {
      token: 'continue-token',
      matches: [{ ruleId: 'company-key', displayName: '企业访问密钥', count: 1 }],
      allowedActions: [SensitiveDataAction.Allow, SensitiveDataAction.Redact, SensitiveDataAction.Deny],
    };
    const continueSession = vi.fn()
      .mockResolvedValueOnce({
        success: false,
        code: EnterpriseSensitiveDataSubmissionCode.ConfirmationRequired,
        error: 'sensitive confirmation required',
        enterpriseSensitiveData: challenge,
      })
      .mockResolvedValueOnce({ success: true });
    vi.stubGlobal('window', { electron: { cowork: { continueSession } } });
    store.dispatch(setCurrentSession(session()));

    const pending = coworkService.continueSession({
      sessionId: 'session-1',
      prompt: '继续分析 AKID12345678',
    });
    await vi.waitFor(() => expect(getEnterpriseSensitiveDataPrompt()).toEqual(challenge));
    expect(store.getState().cowork.isStreaming).toBe(false);
    resolveEnterpriseSensitiveDataPrompt(SensitiveDataAction.Allow);
    await expect(pending).resolves.toBe(true);
    expect(continueSession).toHaveBeenCalledTimes(2);
    expect(continueSession.mock.calls[1]?.[0]).toMatchObject({
      sessionId: 'session-1',
      prompt: '继续分析 AKID12345678',
      enterpriseSensitiveDataApproval: {
        token: 'continue-token',
        action: SensitiveDataAction.Allow,
      },
    });
    expect(continueSession.mock.calls[1]?.[0].submissionId).toBe(
      continueSession.mock.calls[0]?.[0].submissionId,
    );
  });

  test('routes active-turn steer through the same sensitive-data confirmation', async () => {
    const challenge = {
      token: 'steer-token',
      matches: [{ ruleId: 'company-key', displayName: '企业访问密钥', count: 1 }],
      allowedActions: [SensitiveDataAction.Allow, SensitiveDataAction.Redact, SensitiveDataAction.Deny],
    };
    const submitSteer = vi.fn()
      .mockResolvedValueOnce({
        success: false,
        status: 'rejected',
        clientSteerId: 'steer-1',
        code: EnterpriseSensitiveDataSubmissionCode.ConfirmationRequired,
        enterpriseSensitiveData: challenge,
      })
      .mockResolvedValueOnce({
        success: true,
        status: 'accepted',
        clientSteerId: 'steer-1',
      });
    vi.stubGlobal('window', { electron: { cowork: { submitSteer } } });

    const pending = coworkService.submitSteer({
      sessionId: 'session-1',
      text: '改用 AKID12345678 这个密钥',
      clientSteerId: 'steer-1',
    });
    await vi.waitFor(() => expect(getEnterpriseSensitiveDataPrompt()).toEqual(challenge));
    resolveEnterpriseSensitiveDataPrompt(SensitiveDataAction.Redact);
    await expect(pending).resolves.toBe(true);
    expect(submitSteer).toHaveBeenCalledTimes(2);
    expect(submitSteer.mock.calls[1]?.[0]).toMatchObject({
      sessionId: 'session-1',
      text: '改用 AKID12345678 这个密钥',
      clientSteerId: 'steer-1',
      enterpriseSensitiveDataApproval: {
        token: 'steer-token',
        action: SensitiveDataAction.Redact,
      },
    });
  });

  test('routes a Btw side question through sensitive-data confirmation', async () => {
    const challenge = {
      token: 'btw-token',
      matches: [{ ruleId: 'company-key', displayName: '企业访问密钥', count: 1 }],
      allowedActions: [SensitiveDataAction.Allow, SensitiveDataAction.Redact, SensitiveDataAction.Deny],
    };
    const submitBtw = vi.fn()
      .mockResolvedValueOnce({
        success: false,
        runId: 'btw-1',
        code: EnterpriseSensitiveDataSubmissionCode.ConfirmationRequired,
        enterpriseSensitiveData: challenge,
      })
      .mockResolvedValueOnce({ success: true, runId: 'btw-1' });
    vi.stubGlobal('window', { electron: { cowork: {
      submitBtw,
      onStreamBtwResult: vi.fn(() => () => {}),
    } } });

    const pending = coworkService.submitBtw({
      sessionId: 'session-1',
      question: '解释 AKID12345678',
      runId: 'btw-1',
    });
    await vi.waitFor(() => expect(getEnterpriseSensitiveDataPrompt()).toEqual(challenge));
    resolveEnterpriseSensitiveDataPrompt(SensitiveDataAction.Redact);
    await expect(pending).resolves.toBe(true);
    expect(submitBtw).toHaveBeenCalledTimes(2);
    expect(submitBtw.mock.calls[1]?.[0]).toMatchObject({
      sessionId: 'session-1',
      runId: 'btw-1',
      question: '解释 AKID12345678',
      enterpriseSensitiveDataApproval: {
        token: 'btw-token',
        action: SensitiveDataAction.Redact,
      },
    });
  });

  test('routes an edited-message resend through sensitive-data confirmation', async () => {
    const challenge = {
      token: 'edit-token',
      matches: [{ ruleId: 'company-key', displayName: '企业访问密钥', count: 1 }],
      allowedActions: [SensitiveDataAction.Allow, SensitiveDataAction.Redact, SensitiveDataAction.Deny],
    };
    const editMessage = vi.fn()
      .mockResolvedValueOnce({
        success: false,
        code: EnterpriseSensitiveDataSubmissionCode.ConfirmationRequired,
        enterpriseSensitiveData: challenge,
      })
      .mockResolvedValueOnce({ success: false, error: 'policy retry completed' });
    vi.stubGlobal('window', { electron: { cowork: { editMessage } } });

    const pending = coworkService.editMessage({
      sessionId: 'session-1',
      messageId: 'message-1',
      prompt: '修正 AKID12345678',
    });
    await vi.waitFor(() => expect(getEnterpriseSensitiveDataPrompt()).toEqual(challenge));
    resolveEnterpriseSensitiveDataPrompt(SensitiveDataAction.Redact);
    await expect(pending).resolves.toEqual({ success: false, error: 'policy retry completed' });
    expect(editMessage).toHaveBeenCalledTimes(2);
    expect(editMessage.mock.calls[1]?.[0]).toMatchObject({
      sessionId: 'session-1',
      messageId: 'message-1',
      prompt: '修正 AKID12345678',
      enterpriseSensitiveDataApproval: {
        token: 'edit-token',
        action: SensitiveDataAction.Redact,
      },
    });
  });
});


test('retains a failed start session while reporting failure and stopping the optimistic spinner', async () => {
  const failed = { ...session(), status: CoworkSessionStatusValue.Error, messages: [
    { id: 'input', type: 'user' as const, content: 'Original input', timestamp: 1 },
    { id: 'failure', type: 'system' as const, content: 'The session could not start.', timestamp: 2 },
  ], totalMessages: 2 };
  const dispatchEvent = vi.fn();
  vi.stubGlobal('CustomEvent', class { constructor(public type: string, public options: unknown) {} });
  vi.stubGlobal('window', { dispatchEvent, electron: { cowork: {
    startSession: vi.fn().mockResolvedValue({ success: false, session: failed, error: 'The session could not start.' }),
  } } });
  const result = await coworkService.startSession({ prompt: 'Original input' });
  expect(result).toMatchObject({ success: false, session: failed, error: 'The session could not start.' });
  expect(store.getState().cowork.sessions.some(item => item.id === failed.id)).toBe(true);
  expect(store.getState().cowork.isStreaming).toBe(false);
  expect(finishTaskSubmission).toHaveBeenCalledWith(expect.any(Object), undefined, 'The session could not start.');
  expect(dispatchEvent).toHaveBeenCalledOnce();
});

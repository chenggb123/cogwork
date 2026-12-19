import { afterEach, describe, expect, test, vi } from 'vitest';

import {
  EnterpriseAccountMode,
  EnterpriseApiErrorCode,
  EnterpriseMemberRole,
  EnterpriseQuotaReason,
  EnterpriseQuotaRequestType,
} from '../../shared/enterpriseAccount/constants';
import type { EnterpriseAccountContext } from '../../shared/enterpriseAccount/types';
import type { SqliteStore } from '../sqliteStore';
import {
  buildEnterpriseAccountRequestHeaders,
  fetchEnterpriseAccountContext,
  fetchEnterpriseAccountIdentities,
  getPersistedEnterpriseAccountContext,
  normalizeEnterpriseAccountContext,
  normalizeEnterpriseAccountIdentities,
  persistEnterpriseAccountContext,
  requestEnterpriseCustomMenuLoginUrl,
  requestEnterpriseQuotaIncrease,
} from './context';

const createStore = (): SqliteStore => {
  const values = new Map<string, unknown>();
  return {
    get: (key: string) => values.get(key),
    set: (key: string, value: unknown) => {
      values.set(key, value);
    },
    delete: (key: string) => {
      values.delete(key);
    },
  } as unknown as SqliteStore;
};

const createContext = (enterpriseId = 1001): EnterpriseAccountContext => ({
  accountMode: EnterpriseAccountMode.Enterprise,
  enterpriseId,
  memberId: 2001,
  enterpriseName: 'Example Enterprise',
  role: EnterpriseMemberRole.SuperAdmin,
  permissions: {
    manageEnterprise: true,
    adjustMemberQuota: true,
    rechargeEnterprise: true,
  },
  memberQuota: { limit: 100, used: 40, remaining: 60 },
  enterprisePool: { total: 1000, used: 400, remaining: 600 },
  quotaStatus: { available: true, reason: null, errorCode: null },
});

const jsonResponse = (body: unknown, status = 200): Response => new Response(
  JSON.stringify(body),
  {
    status,
    headers: { 'Content-Type': 'application/json' },
  },
);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('enterprise account context normalization', () => {
  test('normalizes nested context and safe role defaults', () => {
    expect(normalizeEnterpriseAccountContext({
      data: {
        accountMode: EnterpriseAccountMode.Enterprise,
        enterpriseId: '1001',
        memberId: '2001',
        enterpriseName: ' Example Enterprise ',
        role: EnterpriseMemberRole.SuperAdmin,
        memberQuota: { limit: 100, used: 40, remaining: 60 },
        enterprisePool: { total: 1000, used: 400, remaining: 600 },
        quotaStatus: { available: true },
      },
    })).toEqual(createContext());
  });

  test('prefers complete nested context over an incomplete profile summary', () => {
    expect(normalizeEnterpriseAccountContext({
      accountMode: EnterpriseAccountMode.Enterprise,
      enterpriseId: 1001,
      nickname: 'Member',
      enterpriseContext: createContext(),
    })).toEqual(createContext());
  });

  test('preserves optional member quota period metadata', () => {
    const normalized = normalizeEnterpriseAccountContext({
      ...createContext(),
      memberQuota: {
        limit: 100,
        used: 40,
        reserved: 10,
        remaining: 50,
        refreshCycle: 'natural_week',
        periodStart: '2026-08-10T00:00:00+08:00',
        periodEndExclusive: '2026-08-17T00:00:00+08:00',
      },
    });

    expect(normalized?.memberQuota).toEqual({
      limit: 100,
      used: 40,
      reserved: 10,
      remaining: 50,
      refreshCycle: 'natural_week',
      periodStart: '2026-08-10T00:00:00+08:00',
      periodEndExclusive: '2026-08-17T00:00:00+08:00',
    });
  });

  test('preserves a validated enterprise default landing view', () => {
    const normalized = normalizeEnterpriseAccountContext({
      ...createContext(),
      clientPolicy: { defaultLandingView: 'experts' },
    });
    expect(normalized?.clientPolicy).toEqual({ defaultLandingView: 'experts' });

    const invalid = normalizeEnterpriseAccountContext({
      ...createContext(),
      clientPolicy: { defaultLandingView: 'run-arbitrary-command' },
    });
    expect(invalid?.clientPolicy).toBeUndefined();
  });

  test('preserves a default enterprise custom-menu landing target', () => {
    const normalized = normalizeEnterpriseAccountContext({
      ...createContext(),
      clientPolicy: {
        defaultLandingView: 'enterpriseCustomMenu',
        defaultCustomMenuId: 'portal',
      },
    });
    expect(normalized?.clientPolicy).toEqual({
      defaultLandingView: 'enterpriseCustomMenu',
      defaultCustomMenuId: 'portal',
    });
  });

  test('normalizes organization-required skill ids for main-process enforcement', () => {
    const normalized = normalizeEnterpriseAccountContext({
      ...createContext(),
      clientPolicy: {
        requiredSkillIds: [' skill-required ', 'skill-required', '', 42, 'bad\nid', 'skill-other'],
        requiredKitIds: [' kit-required ', 'kit-required', 'bad\nkit'],
      },
    });
    expect(normalized?.clientPolicy?.requiredSkillIds).toEqual([
      'skill-required',
      'skill-other',
    ]);
    expect(normalized?.clientPolicy?.requiredKitIds).toEqual(['kit-required']);
  });

  test('preserves capability booleans including fullAccess and drops invalid values', () => {
    const normalized = normalizeEnterpriseAccountContext({
      ...createContext(),
      clientPolicy: {
        features: {
          fullAccess: false,
          imChannels: false,
          imFeishu: false,
          skillInstall: true,
          highRiskSkillInstall: false,
          customMcpManagement: false,
          customSkillManagement: false,
          dshPlugins: false,
          terminalExecution: false,
          nodeExecution: false,
          pythonExecution: false,
          cloudSharing: 'no',
          cloudSharingFiles: false,
          cloudSharingVideos: false,
          cloudSharingSites: false,
          cloudSharingPublicAccess: false,
          library: false,
        },
      },
    });
    expect(normalized?.clientPolicy).toEqual({
      features: {
        skillInstall: true,
        highRiskSkillInstall: false,
        customMcpManagement: false,
        customSkillManagement: false,
        dshPlugins: false,
        terminalExecution: false,
        nodeExecution: false,
        pythonExecution: false,
        cloudSharingFiles: false,
        cloudSharingVideos: false,
        cloudSharingSites: false,
        cloudSharingPublicAccess: false,
        library: false,
        fullAccess: false,
        imChannels: false,
        imFeishu: false,
      },
    });
  });

  test('normalizes library data-source switches without losing explicit false values', () => {
    const normalized = normalizeEnterpriseAccountContext({
      ...createContext(),
      clientPolicy: {
        libraryPolicy: {
          autoCollectEnabled: false,
          manualAddEnabled: false,
          cloudFilesEnabled: true,
        },
      },
    });
    expect(normalized?.clientPolicy?.libraryPolicy).toEqual({
      autoCollectEnabled: false,
      manualAddEnabled: false,
      cloudFilesEnabled: true,
    });
  });

  test('preserves a validated enterprise navigation policy and drops malformed entries', () => {
    const normalized = normalizeEnterpriseAccountContext({
      ...createContext(),
      clientPolicy: {
        navigation: {
          version: 4,
          items: [
            { id: 'library', visible: true, label: ' 企业资料 ' },
            { id: 'experts', visible: false, label: null },
            { id: 'unknown', visible: true, label: 'ignored' },
          ],
        },
      },
    });
    expect(normalized?.clientPolicy?.navigation).toMatchObject({
      version: 4,
      items: expect.arrayContaining([
        { id: 'library', visible: true, label: '企业资料' },
        { id: 'experts', visible: false, label: null },
        { id: 'scheduledTasks', visible: true, label: null },
      ]),
    });
    expect(normalized?.clientPolicy?.navigation?.items.some(item => item.id === 'unknown')).toBe(false);
  });

  test('preserves a normalized enterprise new-conversation policy', () => {
    const normalized = normalizeEnterpriseAccountContext({
      ...createContext(),
      clientPolicy: {
        newConversation: {
          mainTitleEnabled: true,
          mainTitle: { zh: ' 企业 AI 工作台 ', en: 'Enterprise AI Workspace' },
          subtitleEnabled: true,
          subtitle: { zh: '从这里开始', en: '' },
          riskSuffixEnabled: true,
          riskSuffix: {
            zh: '详情见[规范](https://example.com/policy)',
            en: 'See [guidelines](https://example.com/policy).',
          },
        },
      },
    });

    expect(normalized?.clientPolicy?.newConversation).toEqual({
      mainTitleEnabled: true,
      mainTitle: { zh: '企业 AI 工作台', en: 'Enterprise AI Workspace' },
      subtitleEnabled: true,
      subtitle: { zh: '从这里开始', en: '' },
      riskSuffixEnabled: true,
      riskSuffix: {
        zh: '详情见[规范](https://example.com/policy)',
        en: 'See [guidelines](https://example.com/policy).',
      },
    });
  });

  test('preserves a normalized enterprise operation-slot policy', () => {
    const normalized = normalizeEnterpriseAccountContext({
      ...createContext(),
      clientPolicy: {
        operationSlot: {
          enabled: true,
          fallbackToPlatform: false,
          startDate: '2026-12-01',
          endDate: '2026-12-31',
          slides: [
            {
              id: 'guide',
              title: { zh: '新员工指南', en: 'New starter guide' },
              body: { zh: '了解常用工具', en: 'Explore everyday tools' },
              buttonLabel: { zh: '立即查看', en: 'Open guide' },
              targetType: 'internal',
              target: 'library',
            },
          ],
        },
      },
    });

    expect(normalized?.clientPolicy?.operationSlot).toMatchObject({
      enabled: true,
      fallbackToPlatform: false,
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      slides: [
        {
          id: 'guide',
          title: { zh: '新员工指南', en: 'New starter guide' },
          targetType: 'internal',
          target: 'library',
        },
      ],
    });
  });

  test('preserves validated enterprise sandbox rules and drops malformed rules', () => {
    const normalized = normalizeEnterpriseAccountContext({
      ...createContext(),
      clientPolicy: {
        sandboxPolicy: {
          enabled: true,
          fileRules: [
            { path: '~/.ssh/', read: 'deny', write: 'deny', delete: 'deny' },
            { path: '', read: 'deny', write: 'deny', delete: 'deny' },
          ],
          commandRules: [
            { prefix: 'sudo', action: 'deny' },
            { prefix: 'git', action: 'invalid' },
          ],
          networkRules: [
            { domain: '*.evil.com', action: 'deny' },
            { domain: 'https://bad.test/path', action: 'allow' },
          ],
          runtimeSafetyEnabled: true,
          runtimeSafetyRules: {
            bypass_safety: 'block',
            trojan_download: 'warn',
            privacy_leak: 'invalid',
          },
          runtimeSafetySceneRules: {
            bypass_safety: {
              prompt: 'block',
              tool_call: 'block',
              tool_result: 'warn',
            },
            privacy_leak: {
              prompt: 'invalid',
            },
          },
        },
      },
    });
    expect(normalized?.clientPolicy?.sandboxPolicy).toEqual({
      enabled: true,
      fileRules: [{ path: '~/.ssh/', read: 'deny', write: 'deny', delete: 'deny' }],
      commandRules: [{ prefix: 'sudo', action: 'deny' }],
      networkRules: [{ domain: '*.evil.com', action: 'deny' }],
      runtimeSafetyEnabled: true,
      runtimeSafetyRules: {
        bypass_safety: 'block',
        data_exfiltration: 'ask',
        harmful_content: 'ask',
        privacy_leak: 'ask',
        trojan_download: 'warn',
        malicious_network: 'ask',
        system_destruction: 'ask',
        dangerous_execution: 'ask',
      },
      runtimeSafetySceneRules: {
        bypass_safety: {
          prompt: 'block',
          tool_call: 'block',
          tool_result: 'warn',
        },
        data_exfiltration: {
          prompt: 'ask',
          tool_call: 'ask',
          tool_result: 'ask',
        },
        harmful_content: {
          prompt: 'ask',
          tool_call: 'ask',
          tool_result: 'ask',
        },
        privacy_leak: {
          prompt: 'ask',
          tool_call: 'ask',
          tool_result: 'ask',
        },
        trojan_download: { tool_call: 'warn' },
        malicious_network: { tool_call: 'ask' },
        system_destruction: { tool_call: 'ask' },
        dangerous_execution: {
          tool_call: 'ask',
          tool_result: 'ask',
        },
      },
    });
  });

  test('ignores invalid optional member quota period metadata', () => {
    const normalized = normalizeEnterpriseAccountContext({
      ...createContext(),
      memberQuota: {
        limit: 100,
        used: 40,
        remaining: 60,
        refreshCycle: 'rolling_week',
        periodStart: 'not-a-date',
        periodEndExclusive: 'also-not-a-date',
      },
    });

    expect(normalized?.memberQuota).toEqual({
      limit: 100,
      used: 40,
      remaining: 60,
    });
  });

  test('ignores stale nested enterprise data when the account is personal', () => {
    expect(normalizeEnterpriseAccountContext({
      accountMode: EnterpriseAccountMode.Personal,
      enterpriseContext: createContext(),
    })).toBeNull();
  });

  test('treats a missing or malformed persisted value as no context', () => {
    const store = createStore();
    expect(getPersistedEnterpriseAccountContext(store)).toBeNull();

    store.set('enterprise_account_context', { enterpriseId: -1 });
    expect(getPersistedEnterpriseAccountContext(store)).toBeNull();
    expect(buildEnterpriseAccountRequestHeaders(null)).toEqual({});
  });

  test('normalizes only valid joined enterprise identities', () => {
    expect(normalizeEnterpriseAccountIdentities({
      enterprises: [
        { enterpriseId: '1001', enterpriseName: 'Enterprise A', role: 'super_admin' },
        { enterpriseId: 1002, enterpriseName: 'Enterprise B', role: 'member' },
        { enterpriseId: -1, enterpriseName: 'Invalid', role: 'member' },
      ],
    })).toEqual([
      { enterpriseId: 1001, enterpriseName: 'Enterprise A', role: 'super_admin' },
      { enterpriseId: 1002, enterpriseName: 'Enterprise B', role: 'member' },
    ]);
  });
});

describe('enterprise account context refresh', () => {
  test('persists a valid context and builds bounded request headers', async () => {
    const store = createStore();
    const context = createContext();
    const result = await fetchEnterpriseAccountContext({
      getServerBaseUrl: () => 'https://example.test',
      fetchWithAuth: async (_url, options) => {
        expect(options?.headers).toEqual({ Accept: 'application/json' });
        expect(options?.signal).toBeInstanceOf(AbortSignal);
        return jsonResponse({ code: 0, data: context });
      },
      store,
    });

    expect(result).toEqual({ success: true, context });
    expect(getPersistedEnterpriseAccountContext(store)).toEqual(context);
    expect(buildEnterpriseAccountRequestHeaders(context)).toEqual({
      'X-LobsterAI-Account-Mode': EnterpriseAccountMode.Enterprise,
      'X-LobsterAI-Enterprise-Id': '1001',
    });
  });

  test('reports the delivered navigation version after refreshing enterprise context', async () => {
    const store = createStore();
    const context: EnterpriseAccountContext = {
      ...createContext(),
      clientPolicy: {
        navigation: {
          version: 4,
          items: [{
            id: 'library',
            visible: true,
            label: '企业资料',
          }],
        },
      },
    };
    const requests: Array<{ url: string; options?: RequestInit }> = [];
    const result = await fetchEnterpriseAccountContext({
      getServerBaseUrl: () => 'https://example.test',
      fetchWithAuth: async (url, options) => {
        requests.push({ url, options });
        if (requests.length === 1) {
          return jsonResponse({ code: 0, data: context });
        }
        return jsonResponse({ code: 0, data: { version: 4, recorded: true } });
      },
      store,
    });

    expect(result.success).toBe(true);
    expect(result.context?.clientPolicy?.navigation?.version).toBe(4);
    expect(requests).toHaveLength(2);
    expect(requests[1]?.url).toBe(
      'https://example.test/api/enterprise/navigation/receipt',
    );
    expect(requests[1]?.options).toMatchObject({
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ version: 4 }),
    });
  });

  test('keeps the refreshed context when the navigation receipt fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const store = createStore();
    const context: EnterpriseAccountContext = {
      ...createContext(),
      clientPolicy: {
        navigation: {
          version: 7,
          items: [{
            id: 'experts',
            visible: true,
            label: null,
          }],
        },
      },
    };
    let requestCount = 0;
    const result = await fetchEnterpriseAccountContext({
      getServerBaseUrl: () => 'https://example.test',
      fetchWithAuth: async () => {
        requestCount += 1;
        if (requestCount === 1) {
          return jsonResponse({ code: 0, data: context });
        }
        throw new Error('receipt endpoint unavailable');
      },
      store,
    });

    expect(result.success).toBe(true);
    expect(result.context?.clientPolicy?.navigation?.version).toBe(7);
    expect(requestCount).toBe(2);
    expect(
      getPersistedEnterpriseAccountContext(store)?.clientPolicy?.navigation?.version,
    ).toBe(7);
  });

  test('clears persisted context when the server rejects the selected account', async () => {
    const store = createStore();
    const onAccountModeMismatch = vi.fn();
    persistEnterpriseAccountContext(store, createContext());
    const result = await fetchEnterpriseAccountContext({
      getServerBaseUrl: () => 'https://example.test',
      fetchWithAuth: async () => jsonResponse({
        code: String(EnterpriseApiErrorCode.AccountModeMismatch),
        message: 'Account changed',
      }),
      store,
      onAccountModeMismatch,
    });

    expect(result.success).toBe(false);
    expect(result.context).toBeNull();
    expect(getPersistedEnterpriseAccountContext(store)).toBeNull();
    expect(onAccountModeMismatch).toHaveBeenCalledOnce();
  });

  test('reports membership revocation before clearing the selected enterprise context', async () => {
    const store = createStore();
    const onMembershipRevoked = vi.fn(() => {
      expect(getPersistedEnterpriseAccountContext(store)).toEqual(createContext());
    });
    persistEnterpriseAccountContext(store, createContext());

    const result = await fetchEnterpriseAccountContext({
      getServerBaseUrl: () => 'https://example.test',
      fetchWithAuth: async () => jsonResponse({
        code: EnterpriseApiErrorCode.NotMember,
        message: 'Not an enterprise member',
      }),
      store,
      onMembershipRevoked,
    });

    expect(result.success).toBe(false);
    expect(result.context).toBeNull();
    expect(onMembershipRevoked).toHaveBeenCalledOnce();
    expect(getPersistedEnterpriseAccountContext(store)).toBeNull();
  });

  test('does not overwrite a newer account after auth state changes', async () => {
    const store = createStore();
    const currentContext = createContext(2002);
    persistEnterpriseAccountContext(store, currentContext);
    const result = await fetchEnterpriseAccountContext({
      getServerBaseUrl: () => 'https://example.test',
      fetchWithAuth: async () => jsonResponse({ code: 0, data: createContext(1001) }),
      store,
      isRequestCurrent: () => false,
    });

    expect(result.success).toBe(false);
    expect(result.context).toEqual(currentContext);
    expect(getPersistedEnterpriseAccountContext(store)).toEqual(currentContext);
  });

  test('preserves the cached context when an enterprise response is incomplete', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const store = createStore();
    const cachedContext = createContext();
    persistEnterpriseAccountContext(store, cachedContext);
    const result = await fetchEnterpriseAccountContext({
      getServerBaseUrl: () => 'https://example.test',
      fetchWithAuth: async () => jsonResponse({
        code: 0,
        data: {
          accountMode: EnterpriseAccountMode.Enterprise,
          enterpriseId: cachedContext.enterpriseId,
        },
      }),
      store,
    });

    expect(result).toEqual({
      success: false,
      context: cachedContext,
      error: 'Enterprise account context response was incomplete',
    });
    expect(getPersistedEnterpriseAccountContext(store)).toEqual(cachedContext);
  });

  test('times out without discarding the last valid cached context', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const store = createStore();
    const cachedContext = createContext();
    persistEnterpriseAccountContext(store, cachedContext);
    const result = await fetchEnterpriseAccountContext({
      getServerBaseUrl: () => 'https://example.test',
      fetchWithAuth: async (_url, options) => new Promise<Response>((_resolve, reject) => {
        options?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        }, { once: true });
      }),
      store,
      requestTimeoutMs: 5,
    });

    expect(result).toEqual({
      success: false,
      context: cachedContext,
      error: 'Enterprise account context request timed out',
    });
  });
});

describe('enterprise identity list refresh', () => {
  test('loads all enterprise identities through the authenticated API', async () => {
    const result = await fetchEnterpriseAccountIdentities({
      getServerBaseUrl: () => 'https://example.test',
      fetchWithAuth: async (url, options) => {
        expect(url).toBe('https://example.test/api/enterprise/identities');
        expect(options?.headers).toEqual({ Accept: 'application/json' });
        return jsonResponse({
          code: 0,
          data: {
            enterprises: [
              { enterpriseId: 1001, enterpriseName: 'Enterprise A', role: 'super_admin' },
              { enterpriseId: 1002, enterpriseName: 'Enterprise B', role: 'member' },
            ],
          },
        });
      },
    });

    expect(result).toEqual({
      success: true,
      identities: [
        { enterpriseId: 1001, enterpriseName: 'Enterprise A', role: 'super_admin' },
        { enterpriseId: 1002, enterpriseName: 'Enterprise B', role: 'member' },
      ],
    });
  });

  test('does not expose identities from a stale auth request', async () => {
    const result = await fetchEnterpriseAccountIdentities({
      getServerBaseUrl: () => 'https://example.test',
      fetchWithAuth: async () => jsonResponse({
        code: 0,
        data: {
          enterprises: [
            { enterpriseId: 1001, enterpriseName: 'Enterprise A', role: 'super_admin' },
          ],
        },
      }),
      isRequestCurrent: () => false,
    });

    expect(result.success).toBe(false);
    expect(result.identities).toEqual([]);
  });
});

describe('enterprise quota request', () => {
  test('submits a member quota request through the authenticated API', async () => {
    const result = await requestEnterpriseQuotaIncrease({
      getServerBaseUrl: () => 'https://example.test',
      fetchWithAuth: async (url, options) => {
        expect(url).toBe('https://example.test/api/enterprise/1001/quota-requests');
        expect(options?.method).toBe('POST');
        expect(options?.body).toBe(JSON.stringify({
          requestType: EnterpriseQuotaRequestType.MemberQuota,
        }));
        return jsonResponse({
          code: 0,
          data: {
            requestId: 3001,
            requestType: EnterpriseQuotaRequestType.MemberQuota,
            status: 'pending',
            created: true,
          },
        });
      },
    }, 1001, EnterpriseQuotaRequestType.MemberQuota);

    expect(result).toEqual({
      success: true,
      requestId: 3001,
      requestType: EnterpriseQuotaRequestType.MemberQuota,
      status: 'pending',
      created: true,
    });
  });

  test('rejects invalid IPC parameters before making a network request', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchWithAuth = vi.fn();
    const deps = {
      getServerBaseUrl: () => 'https://example.test',
      fetchWithAuth,
    };

    await expect(requestEnterpriseQuotaIncrease(
      deps,
      -1,
      EnterpriseQuotaRequestType.MemberQuota,
    )).resolves.toEqual({ success: false, error: 'Invalid enterprise ID' });
    await expect(requestEnterpriseQuotaIncrease(
      deps,
      1001,
      'unexpected' as EnterpriseQuotaRequestType,
    )).resolves.toEqual({
      success: false,
      error: 'Invalid enterprise quota request type',
    });
    expect(fetchWithAuth).not.toHaveBeenCalled();
  });

  test('times out a quota request so the renderer cannot remain stuck submitting', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = await requestEnterpriseQuotaIncrease({
      getServerBaseUrl: () => 'https://example.test',
      fetchWithAuth: async (_url, options) => new Promise<Response>((_resolve, reject) => {
        options?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        }, { once: true });
      }),
      requestTimeoutMs: 5,
    }, 1001, EnterpriseQuotaRequestType.EnterprisePool);

    expect(result).toEqual({
      success: false,
      error: 'Enterprise quota request timed out',
    });
  });

  test('normalizes a blocked quota status from enterprise context', () => {
    expect(normalizeEnterpriseAccountContext({
      accountMode: EnterpriseAccountMode.Enterprise,
      enterpriseId: 1001,
      memberId: 2001,
      enterpriseName: 'Example Enterprise',
      role: EnterpriseMemberRole.Member,
      memberQuota: { limit: 100, used: 100, remaining: 0 },
      enterprisePool: { total: 1000, used: 1000, remaining: 0 },
      quotaStatus: {
        available: false,
        reason: EnterpriseQuotaReason.EnterprisePoolExhausted,
        errorCode: EnterpriseApiErrorCode.EnterprisePoolExhausted,
      },
    })?.quotaStatus).toEqual({
      available: false,
      reason: EnterpriseQuotaReason.EnterprisePoolExhausted,
      errorCode: EnterpriseApiErrorCode.EnterprisePoolExhausted,
    });
  });
});

describe('enterprise custom menu sign-in URL request', () => {
  test('requests a one-time URL without exposing it in logs', async () => {
    const loginUrl = 'https://portal.example.com/sso/login?code=abcdefghijklmnopqrstuvwxyz012345&iss=https%3A%2F%2Fcogwork.example.com&target_link_uri=https%3A%2F%2Fportal.example.com%2Fhome';
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => {});
    const result = await requestEnterpriseCustomMenuLoginUrl({
      getServerBaseUrl: () => 'https://cogwork.example.com',
      fetchWithAuth: async (url, options) => {
        expect(url).toBe('https://cogwork.example.com/api/enterprise/custom-menus/portal/login-url');
        expect(options?.method).toBe('POST');
        expect(options?.body).toBe('{}');
        return jsonResponse({
          code: 0,
          data: {
            url: loginUrl,
            expiresAt: '2026-12-15T10:00:00.000Z',
            expiresIn: 60,
          },
        });
      },
    }, 'portal');
    expect(result).toEqual({
      success: true,
      url: loginUrl,
      expiresAt: '2026-12-15T10:00:00.000Z',
      expiresIn: 60,
    });
    expect(JSON.stringify(debug.mock.calls)).not.toContain(loginUrl);
  });

  test('rejects invalid ids, insecure URLs and stale auth responses', async () => {
    const fetchWithAuth = vi.fn();
    const deps = {
      getServerBaseUrl: () => 'https://cogwork.example.com',
      fetchWithAuth,
    };
    await expect(requestEnterpriseCustomMenuLoginUrl(deps, '../bad'))
      .resolves.toEqual({ success: false, error: 'Invalid custom menu ID' });
    expect(fetchWithAuth).not.toHaveBeenCalled();

    const insecure = await requestEnterpriseCustomMenuLoginUrl({
      ...deps,
      fetchWithAuth: async () => jsonResponse({
        code: 0,
        data: { url: 'http://portal.example.com/sso?code=abcdefghijklmnopqrstuvwxyz012345' },
      }),
    }, 'portal');
    expect(insecure).toEqual({ success: false, error: 'Enterprise sign-in URL is invalid' });

    const stale = await requestEnterpriseCustomMenuLoginUrl({
      ...deps,
      fetchWithAuth: async () => jsonResponse({
        code: 0,
        data: { url: 'https://portal.example.com/sso?code=abcdefghijklmnopqrstuvwxyz012345' },
      }),
      isRequestCurrent: () => false,
    }, 'portal');
    expect(stale.success).toBe(false);
    expect(stale.error).toContain('Authentication state changed');
  });
});

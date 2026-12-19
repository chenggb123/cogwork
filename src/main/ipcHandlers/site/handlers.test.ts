import { beforeEach, describe, expect, test, vi } from 'vitest';

const { registeredHandlers } = vi.hoisted(() => ({
  registeredHandlers: new Map<string, (...args: unknown[]) => unknown>(),
}));

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn((channel: string, handler: (...args: unknown[]) => unknown) => {
      registeredHandlers.set(channel, handler);
    }),
  },
}));

import {
  HtmlShareAccessMode,
  HtmlShareStatus,
} from '../../../shared/htmlShare/constants';
import { SiteIpc } from '../../../shared/site/constants';
import { registerSiteIpcHandlers } from './handlers';

describe('registerSiteIpcHandlers enterprise sharing policy', () => {
  beforeEach(() => {
    registeredHandlers.clear();
  });

  test('blocks publishing and public access actions before calling the server', async () => {
    const fetchWithAuth = vi.fn();
    const denial = {
      success: false as const,
      code: 403,
      error: 'restricted by policy',
    };
    const policy = vi.fn(() => denial);
    registerSiteIpcHandlers({
      fetchWithAuth,
      getServerApiBaseUrl: () => 'https://server.example',
      getSitePolicyDenial: policy,
    });

    const updateAccessMode = registeredHandlers.get(SiteIpc.UpdateAccessMode)!;
    await expect(Promise.resolve(updateAccessMode({}, {
      shareId: 'site_1',
      accessMode: HtmlShareAccessMode.Public,
    }))).resolves.toEqual(denial);
    const updateAccessStatus = registeredHandlers.get(SiteIpc.UpdateAccessStatus)!;
    await expect(Promise.resolve(updateAccessStatus({}, {
      shareId: 'site_1',
      status: HtmlShareStatus.Live,
    }))).resolves.toEqual(denial);
    const createReservation = registeredHandlers.get(SiteIpc.CreateQuotaReservation)!;
    await expect(Promise.resolve(createReservation({}, {
      requestKey: 'request-1',
    }))).resolves.toEqual(denial);

    expect(policy).toHaveBeenCalledWith(HtmlShareAccessMode.Public);
    expect(policy).toHaveBeenCalledTimes(3);
    expect(fetchWithAuth).not.toHaveBeenCalled();
  });

  test('allows disabling a site so members can clean up existing access', async () => {
    const fetchWithAuth = vi.fn(async () => new Response(JSON.stringify({
      code: 0,
      data: { shareId: 'site_1', status: HtmlShareStatus.Disabled },
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    const policy = vi.fn(() => null);
    registerSiteIpcHandlers({
      fetchWithAuth,
      getServerApiBaseUrl: () => 'https://server.example',
      getSitePolicyDenial: policy,
    });

    const updateAccessStatus = registeredHandlers.get(SiteIpc.UpdateAccessStatus)!;
    await expect(updateAccessStatus({}, {
      shareId: 'site_1',
      status: HtmlShareStatus.Disabled,
    })).resolves.toMatchObject({ success: true });

    expect(policy).not.toHaveBeenCalled();
    expect(fetchWithAuth).toHaveBeenCalledOnce();
  });
});

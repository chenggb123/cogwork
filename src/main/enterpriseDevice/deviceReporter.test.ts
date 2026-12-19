import { describe, expect, test, vi } from 'vitest';

import {
  buildDeviceHeartbeatPayload,
  createDeviceReporter,
  type DeviceHeartbeatFacts,
} from './deviceReporter';

const facts: DeviceHeartbeatFacts = {
  installationId: 'install-1',
  hostname: 'RD-MAC-01',
  platform: 'darwin',
  arch: 'arm64',
  appVersion: '2026.12.14',
};

const jsonResponse = (status: number, body: unknown): Response => new Response(
  JSON.stringify(body),
  { status, headers: { 'content-type': 'application/json' } },
);

describe('buildDeviceHeartbeatPayload', () => {
  test('keeps the fields the server stores and trims runtimeVersion', () => {
    expect(buildDeviceHeartbeatPayload({ ...facts, runtimeVersion: ' 0.2.2 ' })).toEqual({
      installationId: 'install-1',
      hostname: 'RD-MAC-01',
      platform: 'darwin',
      arch: 'arm64',
      appVersion: '2026.12.14',
      runtimeVersion: '0.2.2',
    });
  });

  test('returns null without an installation id', () => {
    expect(buildDeviceHeartbeatPayload({ ...facts, installationId: '   ' })).toBeNull();
  });

  test('clamps oversized values instead of sending them', () => {
    const payload = buildDeviceHeartbeatPayload({ ...facts, hostname: 'x'.repeat(400) });
    expect(payload?.hostname).toHaveLength(120);
  });
});

describe('device reporter', () => {
  test('skips when enterprise mode or auth is missing', async () => {
    const fetch = vi.fn();
    const reporter = createDeviceReporter({
      getServerBaseUrl: () => null,
      getAccessToken: () => 'token',
      getFacts: () => facts,
      fetch: fetch as never,
    });
    expect(await reporter.tick()).toBe('skipped');
    expect(fetch).not.toHaveBeenCalled();
  });

  test('posts the heartbeat with the bearer token', async () => {
    const fetch = vi.fn(async () => jsonResponse(200, { code: 0, data: { status: 'active' } }));
    const reporter = createDeviceReporter({
      getServerBaseUrl: () => 'https://cogwork.example.com/',
      getAccessToken: () => 'token-1',
      getFacts: () => facts,
      fetch: fetch as never,
    });
    expect(await reporter.tick()).toBe('sent');
    expect(fetch).toHaveBeenCalledWith(
      'https://cogwork.example.com/api/enterprise/devices/heartbeat',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ authorization: 'Bearer token-1' }),
      }),
    );
  });

  test('reports revocation once and calls onRevoked', async () => {
    const onRevoked = vi.fn();
    const warn = vi.fn();
    const reporter = createDeviceReporter({
      getServerBaseUrl: () => 'https://cogwork.example.com',
      getAccessToken: () => 'token-1',
      getFacts: () => facts,
      fetch: (async () => jsonResponse(200, { code: 0, data: { status: 'revoked' } })) as never,
      onRevoked,
      warn,
    });
    expect(await reporter.tick()).toBe('revoked');
    expect(onRevoked).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls.join(' ')).toContain('revoked');
  });

  test('notifies the update coordinator once per admin update request', async () => {
    let requestedAt = '2026-12-14T10:00:00.000Z';
    const onUpdateRequested = vi.fn();
    const reporter = createDeviceReporter({
      getServerBaseUrl: () => 'https://cogwork.example.com',
      getAccessToken: () => 'token-1',
      getFacts: () => facts,
      fetch: (async () => jsonResponse(200, {
        code: 0,
        data: {
          status: 'active',
          update: { targetVersion: '2026.12.20', requestedAt },
        },
      })) as never,
      onUpdateRequested,
    });

    expect(await reporter.tick()).toBe('sent');
    expect(await reporter.tick()).toBe('sent');
    expect(onUpdateRequested).toHaveBeenCalledTimes(1);
    expect(onUpdateRequested).toHaveBeenLastCalledWith({
      targetVersion: '2026.12.20',
      requestedAt: '2026-12-14T10:00:00.000Z',
    });

    requestedAt = '2026-12-14T11:00:00.000Z';
    await reporter.tick();
    expect(onUpdateRequested).toHaveBeenCalledTimes(2);
  });

  test('tolerates network failures without throwing', async () => {
    const reporter = createDeviceReporter({
      getServerBaseUrl: () => 'https://cogwork.example.com',
      getAccessToken: () => 'token-1',
      getFacts: () => facts,
      fetch: (async () => { throw new Error('offline'); }) as never,
      warn: vi.fn(),
    });
    expect(await reporter.tick()).toBe('failed');
  });

  test('does not start two interval timers', () => {
    const reporter = createDeviceReporter({
      getServerBaseUrl: () => null,
      getAccessToken: () => null,
      getFacts: () => null,
      fetch: vi.fn() as never,
      intervalMs: 60_000,
    });
    reporter.start();
    reporter.start();
    expect(reporter.isRunning()).toBe(true);
    reporter.stop();
    expect(reporter.isRunning()).toBe(false);
  });
});

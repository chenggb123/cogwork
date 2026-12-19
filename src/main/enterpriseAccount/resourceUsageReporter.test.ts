import { afterEach, describe, expect, test, vi } from 'vitest';

import { EnterpriseResourceUsageKind } from '../../shared/enterpriseAccount/resourceUsage';
import {
  EnterpriseResourceUsageReporter,
  type PersistedEnterpriseResourceUsage,
} from './resourceUsageReporter';

afterEach(() => {
  vi.useRealTimers();
});

describe('enterprise resource usage reporter', () => {
  test('waits for the backing store before restoring queued events', () => {
    let ready = false;
    const reporter = new EnterpriseResourceUsageReporter({
      send: vi.fn(async () => true),
      getAccountKey: () => 'member-1',
      flushIntervalMs: 60_000,
      loadQueue: () => {
        if (!ready) throw new Error('Store not initialized');
        return [{
          accountKey: 'member-1',
          event: {
            id: 'persisted-resource-event',
            deviceId: null,
            resourceKind: EnterpriseResourceUsageKind.Skill,
            resourceId: 'docx',
            action: 'invoke',
            occurredAt: '2026-12-15T00:00:00.000Z',
          },
        }];
      },
    });
    expect(reporter.pendingCount()).toBe(0);
    ready = true;
    reporter.hydrate();
    expect(reporter.pendingCount()).toBe(1);
    reporter.dispose();
  });
  test('queues account-isolated events and removes only acknowledged batches', async () => {
    let accountKey = 'member-a';
    const send = vi.fn(async () => true);
    const reporter = new EnterpriseResourceUsageReporter({
      send,
      getAccountKey: () => accountKey,
      getDeviceId: () => 'device-1',
      flushIntervalMs: 60_000,
    });
    reporter.record({
      resourceKind: EnterpriseResourceUsageKind.Skill,
      resourceId: 'skill-a',
      action: 'install',
    });
    accountKey = 'member-b';
    reporter.record({
      resourceKind: EnterpriseResourceUsageKind.Expert,
      resourceId: 'expert-b',
      action: 'invoke',
    });
    expect(reporter.pendingCount()).toBe(2);
    expect(await reporter.flush()).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![0]).toEqual([
      expect.objectContaining({
        deviceId: 'device-1',
        resourceKind: 'expert',
        resourceId: 'expert-b',
        action: 'invoke',
      }),
    ]);
    expect(reporter.pendingCount()).toBe(1);
    accountKey = 'member-a';
    expect(await reporter.flush()).toBe(true);
    expect(send.mock.calls[1]![0]).toEqual([
      expect.objectContaining({ resourceKind: 'skill', resourceId: 'skill-a' }),
    ]);
    expect(reporter.pendingCount()).toBe(0);
    reporter.dispose();
  });

  test('persists and restores valid events while dropping malformed entries', async () => {
    let accountKey = 'member-a';
    let persisted: PersistedEnterpriseResourceUsage[] = [];
    const send = vi.fn(async () => true);
    const first = new EnterpriseResourceUsageReporter({
      send,
      getAccountKey: () => accountKey,
      flushIntervalMs: 60_000,
      saveQueue: items => { persisted = items; },
    });
    first.record({
      resourceKind: EnterpriseResourceUsageKind.Skill,
      resourceId: 'skill-a',
      action: 'invoke',
    });
    first.dispose();
    const restored = new EnterpriseResourceUsageReporter({
      send,
      getAccountKey: () => accountKey,
      flushIntervalMs: 60_000,
      loadQueue: () => [
        ...persisted,
        { accountKey, event: { id: 'bad', resourceId: '../secret' } },
      ],
    });
    expect(restored.pendingCount()).toBe(1);
    expect(await restored.flush()).toBe(true);
    expect(send).toHaveBeenCalledWith([
      expect.objectContaining({ resourceId: 'skill-a', action: 'invoke' }),
    ]);
    restored.dispose();
  });

  test('retains events after a transient failure and retries later', async () => {
    const send = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(true);
    const reporter = new EnterpriseResourceUsageReporter({
      send,
      getAccountKey: () => 'member-a',
      flushIntervalMs: 60_000,
    });
    reporter.record({
      resourceKind: EnterpriseResourceUsageKind.Expert,
      resourceId: 'expert-a',
      action: 'install',
    });
    expect(await reporter.flush()).toBe(false);
    expect(reporter.pendingCount()).toBe(1);
    expect(await reporter.flush()).toBe(true);
    expect(reporter.pendingCount()).toBe(0);
    reporter.dispose();
  });
});

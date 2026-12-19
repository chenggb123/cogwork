import { describe, expect, test, vi } from 'vitest';

import {
  EnterpriseClientSecurityEventAction,
  EnterpriseClientSecurityEventCategory,
} from '../../shared/enterpriseAccount/securityEvents';
import { EnterpriseSecurityEventReporter } from './securityEventReporter';

const input = {
  category: EnterpriseClientSecurityEventCategory.SensitiveData,
  action: EnterpriseClientSecurityEventAction.Redact,
  surface: 'main_chat',
  summary: '自动脱敏企业访问密钥',
  ruleNames: ['企业访问密钥'],
  occurrenceCount: 2,
};

describe('enterprise security event reporter', () => {
  test('batches by current account and removes events only after acknowledgement', async () => {
    let accountKey: string | null = 'member-1';
    const send = vi.fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const reporter = new EnterpriseSecurityEventReporter({
      send,
      getAccountKey: () => accountKey,
      getDeviceId: () => 'device-1',
      batchSize: 20,
      flushIntervalMs: 60_000,
    });
    reporter.record(input);
    accountKey = 'member-2';
    expect(await reporter.flush()).toBe(true);
    expect(send).not.toHaveBeenCalled();

    accountKey = 'member-1';
    expect(await reporter.flush()).toBe(false);
    expect(reporter.pendingCount()).toBe(1);
    expect(send.mock.calls[0]?.[0]).toEqual([expect.objectContaining({
      deviceId: 'device-1',
      category: 'sensitive_data',
      action: 'redact',
      surface: 'main_chat',
      occurrenceCount: 2,
    })]);

    expect(await reporter.flush()).toBe(true);
    expect(reporter.pendingCount()).toBe(0);
    reporter.dispose();
  });

  test('drops the oldest events at the configured queue cap', async () => {
    const send = vi.fn(async () => true);
    const reporter = new EnterpriseSecurityEventReporter({
      send,
      getAccountKey: () => 'member-1',
      batchSize: 10,
      maxQueueSize: 2,
      flushIntervalMs: 60_000,
    });
    reporter.record({ ...input, summary: 'one' });
    reporter.record({ ...input, summary: 'two' });
    reporter.record({ ...input, summary: 'three' });
    await reporter.flush();
    expect(send.mock.calls.flatMap(call => call[0]).map(event => event.summary))
      .toEqual(['two', 'three']);
    reporter.dispose();
  });

  test('restores an unsent queue after restart and removes it after acknowledgement', async () => {
    let persisted: unknown = [];
    const first = new EnterpriseSecurityEventReporter({
      send: async () => false,
      getAccountKey: () => 'member-1',
      flushIntervalMs: 60_000,
      saveQueue: items => {
        persisted = items;
      },
    });
    first.record(input);
    expect(await first.flush()).toBe(false);
    expect(persisted).toEqual([expect.objectContaining({
      accountKey: 'member-1',
      event: expect.objectContaining({ summary: '自动脱敏企业访问密钥' }),
    })]);
    first.dispose();

    const send = vi.fn(async () => true);
    const restored = new EnterpriseSecurityEventReporter({
      send,
      getAccountKey: () => 'member-1',
      flushIntervalMs: 60_000,
      loadQueue: () => persisted,
      saveQueue: items => {
        persisted = items;
      },
    });
    expect(restored.pendingCount()).toBe(1);
    expect(await restored.flush()).toBe(true);
    expect(send).toHaveBeenCalledOnce();
    expect(restored.pendingCount()).toBe(0);
    expect(persisted).toEqual([]);
    restored.dispose();
  });

  test('waits for the backing store before restoring the persisted queue', async () => {
    const send = vi.fn(async () => true);
    let ready = false;
    const reporter = new EnterpriseSecurityEventReporter({
      send,
      getAccountKey: () => 'member-1',
      flushIntervalMs: 60_000,
      loadQueue: () => {
        if (!ready) throw new Error('Store not initialized');
        return [{
          accountKey: 'member-1',
          event: {
            id: 'persisted-event',
            deviceId: null,
            ...input,
            occurredAt: '2026-12-15T00:00:00.000Z',
          },
        }];
      },
    });
    expect(reporter.pendingCount()).toBe(0);
    ready = true;
    reporter.hydrate();
    expect(reporter.pendingCount()).toBe(1);
    expect(await reporter.flush()).toBe(true);
    expect(send).toHaveBeenCalledOnce();
    reporter.dispose();
  });
});

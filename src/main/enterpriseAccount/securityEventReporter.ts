import { randomUUID } from 'node:crypto';

import {
  type EnterpriseClientSecurityEventInput,
  type EnterpriseClientSecurityEventPayload,
} from '../../shared/enterpriseAccount/securityEvents';

export interface PersistedEnterpriseSecurityEvent {
  accountKey: string;
  event: EnterpriseClientSecurityEventPayload;
}

export interface EnterpriseSecurityEventReporterDeps {
  send: (events: EnterpriseClientSecurityEventPayload[]) => Promise<boolean>;
  getAccountKey: () => string | null;
  getDeviceId?: () => string | null;
  batchSize?: number;
  flushIntervalMs?: number;
  maxQueueSize?: number;
  loadQueue?: () => unknown;
  saveQueue?: (items: PersistedEnterpriseSecurityEvent[]) => void;
}

export class EnterpriseSecurityEventReporter {
  private readonly queue: PersistedEnterpriseSecurityEvent[] = [];
  private readonly deps: EnterpriseSecurityEventReporterDeps;
  private readonly batchSize: number;
  private readonly flushIntervalMs: number;
  private readonly maxQueueSize: number;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private flushing: Promise<boolean> | null = null;
  private retryDelayMs = 0;
  private hydrated = false;

  constructor(deps: EnterpriseSecurityEventReporterDeps) {
    this.deps = deps;
    this.batchSize = Math.max(1, deps.batchSize ?? 20);
    this.flushIntervalMs = Math.max(100, deps.flushIntervalMs ?? 5_000);
    this.maxQueueSize = Math.max(1, deps.maxQueueSize ?? 200);
    this.hydrate();
  }

  /**
   * Restore queued receipts once the backing store is available. Startup
   * registers reporters before the asynchronous SQLite initialization finishes.
   */
  hydrate(): void {
    if (this.hydrated) return;
    try {
      this.restorePersistedQueue(this.deps.loadQueue?.());
      this.hydrated = true;
      if (this.queue.length > 0) this.schedule(this.flushIntervalMs);
    } catch {
      // The store is not ready yet; main calls hydrate() again after initStore.
    }
  }

  record(input: EnterpriseClientSecurityEventInput): void {
    const accountKey = this.deps.getAccountKey();
    const surface = input.surface.trim().slice(0, 80);
    if (!accountKey || !surface) return;
    this.queue.push({
      accountKey,
      event: {
        id: randomUUID(),
        deviceId: this.deps.getDeviceId?.() ?? null,
        category: input.category,
        action: input.action,
        surface,
        policyName: input.policyName?.trim().slice(0, 100) || null,
        summary: input.summary.trim().slice(0, 500),
        ruleNames: [...new Set((input.ruleNames ?? [])
          .map(name => name.trim().slice(0, 100))
          .filter(Boolean))].slice(0, 30),
        occurrenceCount: Math.max(1, Math.min(10_000, Math.trunc(input.occurrenceCount ?? 1))),
        occurredAt: input.occurredAt ?? new Date().toISOString(),
      },
    });
    if (this.queue.length > this.maxQueueSize) {
      this.queue.splice(0, this.queue.length - this.maxQueueSize);
    }
    this.persist();
    if (this.queue.length >= this.batchSize) void this.flush();
    else this.schedule(this.flushIntervalMs);
  }

  async flush(): Promise<boolean> {
    if (this.flushing) return this.flushing;
    this.clearTimer();
    const accountKey = this.deps.getAccountKey();
    if (!accountKey) return false;
    const batch = this.queue
      .filter(item => item.accountKey === accountKey)
      .slice(0, this.batchSize);
    if (batch.length === 0) return true;
    this.flushing = (async () => {
      try {
        const sent = await this.deps.send(batch.map(item => item.event));
        if (!sent) {
          this.retryDelayMs = Math.min(
            Math.max(this.flushIntervalMs, this.retryDelayMs * 2),
            60_000,
          );
          this.schedule(this.retryDelayMs);
          return false;
        }
        const sentIds = new Set(batch.map(item => item.event.id));
        for (let index = this.queue.length - 1; index >= 0; index -= 1) {
          if (sentIds.has(this.queue[index]!.event.id)) this.queue.splice(index, 1);
        }
        this.retryDelayMs = 0;
        this.persist();
        if (this.queue.some(item => item.accountKey === accountKey)) {
          this.schedule(0);
        }
        return true;
      } catch {
        this.retryDelayMs = Math.min(
          Math.max(this.flushIntervalMs, this.retryDelayMs * 2),
          60_000,
        );
        this.schedule(this.retryDelayMs);
        return false;
      } finally {
        this.flushing = null;
      }
    })();
    return this.flushing;
  }

  dispose(): void {
    this.clearTimer();
  }

  pendingCount(): number {
    return this.queue.length;
  }

  private schedule(delayMs: number): void {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, delayMs);
    this.timer.unref?.();
  }

  private clearTimer(): void {
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.timer = null;
  }

  private persist(): void {
    try {
      this.deps.saveQueue?.(this.queue.map(item => ({
        accountKey: item.accountKey,
        event: { ...item.event, ruleNames: [...item.event.ruleNames] },
      })));
    } catch {
      // Security receipts are best-effort and must never break a protected action.
    }
  }

  private restorePersistedQueue(value: unknown): void {
    if (!Array.isArray(value)) return;
    for (const raw of value.slice(-this.maxQueueSize)) {
      if (
        raw !== null
        && typeof raw === 'object'
        && typeof (raw as { accountKey?: unknown }).accountKey === 'string'
        && (raw as { event?: unknown }).event !== null
        && typeof (raw as { event?: unknown }).event === 'object'
      ) {
        const item = raw as PersistedEnterpriseSecurityEvent;
        if (
          typeof item.event.id === 'string'
          && typeof item.event.surface === 'string'
          && typeof item.event.summary === 'string'
          && typeof item.event.occurredAt === 'string'
          && Array.isArray(item.event.ruleNames)
        ) {
          this.queue.push({
            accountKey: item.accountKey,
            event: {
              ...item.event,
              ruleNames: item.event.ruleNames.filter(name => typeof name === 'string'),
            },
          });
        }
      }
    }
  }
}

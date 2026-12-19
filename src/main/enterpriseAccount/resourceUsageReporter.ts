import { randomUUID } from 'node:crypto';

import {
  type EnterpriseResourceUsageAction,
  type EnterpriseResourceUsageEventInput,
  type EnterpriseResourceUsageEventPayload,
  EnterpriseResourceUsageKind,
} from '../../shared/enterpriseAccount/resourceUsage';

export interface PersistedEnterpriseResourceUsage {
  accountKey: string;
  event: EnterpriseResourceUsageEventPayload;
}

export interface EnterpriseResourceUsageReporterDeps {
  send: (events: EnterpriseResourceUsageEventPayload[]) => Promise<boolean>;
  getAccountKey: () => string | null;
  getDeviceId?: () => string | null;
  batchSize?: number;
  flushIntervalMs?: number;
  maxQueueSize?: number;
  loadQueue?: () => unknown;
  saveQueue?: (items: PersistedEnterpriseResourceUsage[]) => void;
}

const resourceKinds = new Set<string>(Object.values(EnterpriseResourceUsageKind));
const resourceActions = new Set<string>(['install', 'invoke']);
const resourceIdPattern = /^[a-zA-Z0-9][a-zA-Z0-9_.:@/-]{0,159}$/u;

const validEvent = (value: unknown): value is EnterpriseResourceUsageEventPayload => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const event = value as Record<string, unknown>;
  return typeof event.id === 'string'
    && event.id.length > 0
    && event.id.length <= 100
    && (event.deviceId === null || typeof event.deviceId === 'string')
    && resourceKinds.has(String(event.resourceKind))
    && typeof event.resourceId === 'string'
    && resourceIdPattern.test(event.resourceId)
    && resourceActions.has(String(event.action))
    && typeof event.occurredAt === 'string'
    && Number.isFinite(Date.parse(event.occurredAt));
};

export class EnterpriseResourceUsageReporter {
  private readonly queue: PersistedEnterpriseResourceUsage[] = [];
  private readonly deps: EnterpriseResourceUsageReporterDeps;
  private readonly batchSize: number;
  private readonly flushIntervalMs: number;
  private readonly maxQueueSize: number;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private flushing: Promise<boolean> | null = null;
  private retryDelayMs = 0;
  private hydrated = false;

  constructor(deps: EnterpriseResourceUsageReporterDeps) {
    this.deps = deps;
    this.batchSize = Math.max(1, deps.batchSize ?? 40);
    this.flushIntervalMs = Math.max(100, deps.flushIntervalMs ?? 5_000);
    this.maxQueueSize = Math.max(1, deps.maxQueueSize ?? 1_000);
    this.hydrate();
  }

  /** Restore queued events after SQLite initialization completes. */
  hydrate(): void {
    if (this.hydrated) return;
    try {
      this.restorePersistedQueue(this.deps.loadQueue?.());
      this.hydrated = true;
      if (this.queue.length > 0) this.schedule(this.flushIntervalMs);
    } catch {
      // Startup registers this reporter before initStore; retry after it finishes.
    }
  }

  record(input: EnterpriseResourceUsageEventInput): void {
    const accountKey = this.deps.getAccountKey();
    const resourceId = input.resourceId.trim().slice(0, 160);
    if (!accountKey || !resourceIdPattern.test(resourceId)) return;
    const event: EnterpriseResourceUsageEventPayload = {
      id: randomUUID(),
      deviceId: this.deps.getDeviceId?.() ?? null,
      resourceKind: input.resourceKind,
      resourceId,
      action: input.action as EnterpriseResourceUsageAction,
      occurredAt: input.occurredAt ?? new Date().toISOString(),
    };
    if (!validEvent(event)) return;
    this.queue.push({ accountKey, event });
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
        if (this.queue.some(item => item.accountKey === accountKey)) this.schedule(0);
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
        event: { ...item.event },
      })));
    } catch {
      // Resource analytics are best-effort and must never affect a user action.
    }
  }

  private restorePersistedQueue(value: unknown): void {
    if (!Array.isArray(value)) return;
    for (const raw of value.slice(-this.maxQueueSize)) {
      if (
        raw === null
        || typeof raw !== 'object'
        || typeof (raw as { accountKey?: unknown }).accountKey !== 'string'
        || !validEvent((raw as { event?: unknown }).event)
      ) {
        continue;
      }
      const item = raw as PersistedEnterpriseResourceUsage;
      this.queue.push({ accountKey: item.accountKey, event: { ...item.event } });
    }
  }
}

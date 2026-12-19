# Media Task Runtime Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Execute authorized image and video generation entirely on the backend, including provider adapters, durable tasks, background polling, cancellation, result storage and credit settlement.

**Architecture:** Add a provider-neutral media runtime under `src/media/`. Routes validate and delegate to `MediaGenerationService`; an in-process, database-leased worker owns upstream polling. Every provider implements one adapter contract and never touches persistence directly.

**Tech Stack:** Fastify, PostgreSQL/pg-mem SQL migrations, Node.js fetch/AbortSignal, Vitest, existing provider encryption helpers.

**Spec:** `specs/features/media-generation-tools/2026-12-17-media-generation-tools-design.md`

## Global Constraints

- Do not expose provider credentials in task JSON, logs, errors or API responses.
- Idempotency is mandatory for task creation and unique per organization, member, media type and key.
- Existing task outcomes that are unknown must never be automatically resubmitted.
- Provider polling runs on the backend; the desktop must not query upstream providers.
- Supported protocols are `aliyun-bailian`, `volcengine-ark`, `minimax`, and declarative `generic-http`.
- Do not add or enable arbitrary script execution for the custom protocol.
- New migrations only; never edit published migrations.

## Review Focus

- A repeated create request with the same idempotency key but a changed body returns a conflict and does not reserve or submit twice.
- A worker crash after upstream acceptance resumes reconciliation from `provider_task_id` without creating a second provider task.
- A permission revoked after submission blocks new tasks but still lets the original owner query or cancel the existing task.
- A provider timeout with unknown outcome keeps the reservation pending rather than refunding or resubmitting.
- Generic protocol path/header/URL mapping cannot escape the configured provider origin or read server environment/files.

---

### Task 1: Add Durable Media Task and Billing Schema

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\db\migrations\114_media_generation_tasks.sql`
- Create: `C:\Users\cheng\cogwork-server\src\media\taskStore.ts`
- Test: `C:\Users\cheng\cogwork-server\test\media-task-store.test.ts`

**Interfaces:**
- `MediaTaskStatus = { Pending, Processing, Succeeded, Failed, Timeout, Cancelled, Unknown }`.
- `createTask`, `findByIdempotencyKey`, `claimDueTasks`, `saveProviderAcceptance`, `savePollResult`, `requestCancel`.
- Unique key: `(org_id, member_id, media_type, idempotency_key)`.
- Due-work index: `(status, next_poll_at, lease_expires_at)`.

- [ ] **Step 1: Write failing store tests**

Verify idempotency duplicate lookup, request-hash conflict data, task ownership queries, lease claim exclusion, expired-lease reclaim and terminal-state immutability.

- [ ] **Step 2: Run and verify failure**

Run: `npm test -- media-task-store`
Expected: FAIL because migration and store are missing.

- [ ] **Step 3: Implement schema and store**

Store normalized request metadata, provider task ID, status/progress, result descriptors, error, attempts, polling schedule, lease owner/expiry, estimated/actual credits and billing status. Keep secrets out of `request_json`.

- [ ] **Step 4: Re-run the tests**

Run: `npm test -- media-task-store`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/db/migrations/114_media_generation_tasks.sql src/media/taskStore.ts test/media-task-store.test.ts
git commit -m "feat(media): add durable task storage"
```

### Task 2: Reserve, Settle and Release Media Credits

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\db\migrations\115_media_credit_reservations.sql`
- Create: `C:\Users\cheng\cogwork-server\src\media\billing.ts`
- Test: `C:\Users\cheng\cogwork-server\test\media-billing.test.ts`

**Interfaces:**
- `computeMediaEstimate(model, request): number`.
- `reserveTaskCredits(input)`, `settleTaskCredits(input)`, `releaseTaskCredits(input)` return idempotent ledger results.
- Available balance is `limit - used - activeReserved`.

- [ ] **Step 1: Write failing billing tests**

Cover exact reservation, insufficient member quota, insufficient enterprise pool, terminal success settlement delta, clear failure release, unknown outcome retention and repeated settlement idempotency.

- [ ] **Step 2: Run and verify failure**

Run: `npm test -- media-billing`
Expected: FAIL because reservation table/module is missing.

- [ ] **Step 3: Implement billing transactions**

Use one transaction to create/update the task ledger and apply member/org reserved/used deltas. Store one immutable media usage record per task terminal result. Do not reuse personal subscription fallback paths.

- [ ] **Step 4: Re-run the tests**

Run: `npm test -- media-billing`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/db/migrations/115_media_credit_reservations.sql src/media/billing.ts test/media-billing.test.ts
git commit -m "feat(media): reserve and settle generation credits"
```

### Task 3: Define the Provider Adapter Contract and Alibaba Adapter

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\media\providers\contracts.ts`
- Create: `C:\Users\cheng\cogwork-server\src\media\providers\registry.ts`
- Create: `C:\Users\cheng\cogwork-server\src\media\providers\aliyunBailian.ts`
- Test: `C:\Users\cheng\cogwork-server\test\media-provider-aliyun.test.ts`

**Interfaces:**
- `MediaProviderAdapter` exposes `create`, `poll`, `cancel`, and `normalizeError`.
- `create` returns `{ providerTaskId?, accepted, immediate?: NormalizedPollResult }`.
- `poll` returns normalized status/progress/assets/usage/error.
- Adapter constructors receive only the decrypted provider runtime config and a `fetchImpl`.

- [ ] **Step 1: Write failing contract tests with a mock HTTP server**

Assert Alibaba request mapping, auth header, model parameter validation, synchronous image success normalization, asynchronous video task polling, cancel response and stable error codes.

- [ ] **Step 2: Run and verify failure**

Run: `npm test -- media-provider-aliyun`
Expected: FAIL because contract, registry and adapter are missing.

- [ ] **Step 3: Implement the contract, registry and Alibaba adapter**

Use fetch with AbortSignal. Keep response parsing and status mapping inside the adapter. Reject unsupported model parameters before the HTTP call.

- [ ] **Step 4: Re-run the tests**

Run: `npm test -- media-provider-aliyun`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/media/providers test/media-provider-aliyun.test.ts
git commit -m "feat(media): add provider adapter contract and Alibaba support"
```

### Task 4: Add Volcengine Seedance and MiniMax Adapters

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\media\providers\volcengineArk.ts`
- Create: `C:\Users\cheng\cogwork-server\src\media\providers\minimax.ts`
- Modify: `C:\Users\cheng\cogwork-server\src\media\providers\registry.ts`
- Test: `C:\Users\cheng\cogwork-server\test\media-provider-volcengine.test.ts`
- Test: `C:\Users\cheng\cogwork-server\test\media-provider-minimax.test.ts`

**Interfaces:**
- Registry resolves `volcengine-ark` and `minimax`.
- Normalized request supports text-to-image/video, first/last frame, reference images/video/audio, duration, resolution, ratio, seed, count and audio flags where supported by each model schema.

- [ ] **Step 1: Write failing mock-server tests**

Cover Seedream image, Seedance text/image video, first/last-frame payload mapping, MiniMax video task create/poll/cancel, unsupported mixed input rejection and usage extraction.

- [ ] **Step 2: Run and verify failure**

Run: `npm test -- media-provider-volcengine media-provider-minimax`
Expected: FAIL because both adapters are unregistered.

- [ ] **Step 3: Implement both adapters**

Share only HTTP/JSON helpers, not vendor-specific payload logic. Validate reference limits per model metadata before creating a provider task.

- [ ] **Step 4: Re-run the tests**

Run: `npm test -- media-provider-volcengine media-provider-minimax`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/media/providers test/media-provider-volcengine.test.ts test/media-provider-minimax.test.ts
git commit -m "feat(media): add Volcengine and MiniMax adapters"
```

### Task 5: Add the Declarative Generic HTTP Adapter

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\media\providers\genericHttpConfig.ts`
- Create: `C:\Users\cheng\cogwork-server\src\media\providers\genericHttp.ts`
- Modify: `C:\Users\cheng\cogwork-server\src\media\providers\registry.ts`
- Test: `C:\Users\cheng\cogwork-server\test\media-provider-generic-http.test.ts`

**Interfaces:**
- `parseGenericHttpConfig(value)` validates declarative create/poll/cancel mappings and rejects scripts, forbidden schemes and unsafe hosts.
- Template variables are limited to allowlisted request, model, task and parameter fields.
- Relative paths resolve only against the provider’s configured `base_url`; redirects to a different origin are rejected.

- [ ] **Step 1: Write failing mapping and security tests**

Exercise POST JSON create, GET poll, POST cancel, nested JSON field paths, result arrays and usage mapping. Assert rejection of `javascript:`, file paths, environment references, absolute path escape and non-allowlisted template variables.

- [ ] **Step 2: Run and verify failure**

Run: `npm test -- media-provider-generic-http`
Expected: FAIL because the parser and adapter do not exist.

- [ ] **Step 3: Implement safe mapping and adapter execution**

Use structured field paths/templates, not `eval`. Bound response bytes and nesting. Map provider errors through the same normalized contract as built-in adapters.

- [ ] **Step 4: Re-run the tests**

Run: `npm test -- media-provider-generic-http`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/media/providers test/media-provider-generic-http.test.ts
git commit -m "feat(media): add declarative generic HTTP adapter"
```

### Task 6: Implement Media Service, Authorization and Idempotent Submission

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\media\service.ts`
- Modify: `C:\Users\cheng\cogwork-server\src\routes\media.ts`
- Modify: `C:\Users\cheng\cogwork-server\src\app.ts`
- Test: `C:\Users\cheng\cogwork-server\test\media-generation-service.test.ts`

**Interfaces:**
- `createMediaTask({ member, mediaType, modelId?, prompt, params, idempotencyKey })`.
- `getMediaTask({ member, taskId })`.
- `cancelMediaTask({ member, taskId })`.
- Server model fallback chooses the allowed enabled default, then first allowed by `sort_order`; explicit models are reauthorized.
- Route facades remain at `/api/media/images/*` and `/api/media/videos/*`.

- [ ] **Step 1: Write failing service/route tests**

Cover omitted model fallback, explicit denied model, no allowed model, duplicate idempotency key, conflicting body, insufficient credits, cross-org task ID, revoked access on new task, and owner-only status/cancel.

- [ ] **Step 2: Run and verify failure**

Run: `npm test -- media-generation-service`
Expected: FAIL because create/task service and routes are missing.

- [ ] **Step 3: Implement service and route facades**

Validate authentication-derived member/org only. Create task + reservation transactionally. Resolve protocol adapter. If provider accepts immediately, store `provider_task_id`; if a synchronous provider returns assets, store a terminal result.

- [ ] **Step 4: Re-run the tests**

Run: `npm test -- media-generation-service`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/media/service.ts src/routes/media.ts src/app.ts test/media-generation-service.test.ts
git commit -m "feat(media): add authorized task service"
```

### Task 7: Add Background Polling Worker

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\media\worker.ts`
- Modify: `C:\Users\cheng\cogwork-server\src\app.ts`
- Modify: `C:\Users\cheng\cogwork-server\src\config.ts`
- Test: `C:\Users\cheng\cogwork-server\test\media-worker.test.ts`

**Interfaces:**
- `MediaTaskWorker.start()` and `stop()` bind to Fastify lifecycle hooks.
- Each tick claims due tasks with lease owner/expiry, polls adapters, persists results, settles/releases credits and schedules exponential backoff.
- Terminal/timeout/cancel transitions are idempotent.

- [ ] **Step 1: Write failing worker tests**

Run multiple workers against one task and assert one lease owner. Simulate restart after provider acceptance, transient poll error, max attempts, success settlement, clear failure release, cancellation and unknown outcome retention.

- [ ] **Step 2: Run and verify failure**

Run: `npm test -- media-worker`
Expected: FAIL because worker is missing.

- [ ] **Step 3: Implement worker lifecycle and scheduling**

Use DB transactions for claim/update, stale-lease recovery, bounded backoff and configurable poll interval. Never create a replacement provider task during polling.

- [ ] **Step 4: Re-run the tests**

Run: `npm test -- media-worker`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/media/worker.ts src/app.ts src/config.ts test/media-worker.test.ts
git commit -m "feat(media): add leased background task worker"
```

### Task 8: Persist Results and Add Authenticated Asset Download

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\media\assets.ts`
- Modify: `C:\Users\cheng\cogwork-server\src\media\worker.ts`
- Modify: `C:\Users\cheng\cogwork-server\src\routes\media.ts`
- Test: `C:\Users\cheng\cogwork-server\test\media-assets.test.ts`

**Interfaces:**
- Successful provider assets are downloaded with limits/redirect checks and stored under the configured server media storage.
- `GET /api/media/tasks/:taskId/assets/:index` authenticates the task owner and streams the stored asset.
- Stored result metadata contains storage key, media type, MIME, size, filename and provider provenance, never a credential.

- [ ] **Step 1: Write failing asset tests**

Assert safe storage path, redirect/origin checks, size/MIME limits, cross-owner denial, deleted-temp-file behavior and persistent result download after the provider URL expires.

- [ ] **Step 2: Run and verify failure**

Run: `npm test -- media-assets`
Expected: FAIL because storage/download does not exist.

- [ ] **Step 3: Implement storage and authenticated streaming**

Use a local filesystem adapter first behind a small storage interface. Reject path traversal. Persist task result only after all required assets are stored.

- [ ] **Step 4: Re-run the tests**

Run: `npm test -- media-assets`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/media/assets.ts src/media/worker.ts src/routes/media.ts test/media-assets.test.ts
git commit -m "feat(media): persist generated result assets"
```

### Task 9: Capability Discovery, Long Wait and End-to-End Runtime Test

**Files:**
- Modify: `C:\Users\cheng\cogwork-server\src\routes\media.ts`
- Modify: `C:\Users\cheng\cogwork-server\src\routes\enterprise.ts` only if capabilities are added to enterprise context.
- Create: `C:\Users\cheng\cogwork-server\test\media-generation-e2e.test.ts`

**Interfaces:**
- `GET /api/media/capabilities` returns `image` and `video` availability, default summary and allowed model summaries for the signed-in member/client.
- `GET /api/media/tasks/:taskId?waitMs=0..30000` returns the current task; when `waitMs > 0`, it waits for a terminal transition or returns the latest non-terminal task at timeout.
- Status/list/cancel routes read backend task state only and never call providers directly.

- [ ] **Step 1: Write the failing end-to-end test**

Using a seeded admin/member and a mock generic provider, configure a model, grant member access, fetch capabilities, create an idempotent video task, let the worker poll to success, download the persisted asset and verify credit settlement and audit rows.

- [ ] **Step 2: Run and verify failure**

Run: `npm test -- media-generation-e2e`
Expected: FAIL because capability/wait endpoints are missing.

- [ ] **Step 3: Implement capability and wait endpoints**

Use one capability resolver shared with model listing. Cap wait duration and return promptly on abort. Do not block a worker thread.

- [ ] **Step 4: Run full backend gates**

Run: `npm run typecheck && npm test && npm run admin:build`
Expected: all exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/routes test/media-generation-e2e.test.ts
git commit -m "feat(media): expose capabilities and verify hosted runtime"
```

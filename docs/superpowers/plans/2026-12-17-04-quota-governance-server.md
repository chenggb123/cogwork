# Quota Governance Server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the scattered member quota, enterprise pool and usage-limit checks with one policy resolver, one credit ledger and an idempotent quota-request workflow in `cogwork-server`.

**Architecture:** Add an isolated `src/quota/governance/` domain for calendar periods, policy resolution, credit reservation/settlement and grants. Text and future media adapters call that domain; Fastify routes only validate transport input and permissions. Existing quota fields remain readable during an organization-scoped cutover.

**Tech Stack:** Fastify, TypeScript, PostgreSQL, Vitest, local PostgreSQL integration tests.

**Spec:** `C:\Users\cheng\lobsterai\specs\features\quota-governance\2026-12-17-quota-governance-design.md`

## Global Constraints

- New schema changes use new numbered migrations after `113_media_model_access.sql`; never edit a published migration.
- Do not commit unless the user explicitly asks; the server directory is not currently a Git repository.
- No limit configured means unlimited; it must never be interpreted as zero.
- Weekly periods use Asia/Shanghai Monday 00:00 and monthly periods use Asia/Shanghai day 1 00:00.
- Shared budgets all apply; personal allowance uses member override, nearest department default, then global default.
- Every debit and grant is append-only. Approval must use an idempotency key and transactional request lock.
- Provider credentials must never enter quota records, audit details or error responses.
- Run `npm run typecheck` and targeted Vitest tests after every task; run the PostgreSQL integration suite before cutover work is considered complete.

## Review Focus

- A new organization with zero configuration must allow calls while still recording credit usage.
- Concurrent reservations must not overspend the weakest configured shared budget or personal allowance.
- A member changing departments must not move historical usage into the new department budget.
- Approved request retries must create exactly one grant even when two administrators click approve concurrently.
- A partially configured personal allowance must not fall back per period; the winning object controls both periods.

---

### Task 1: Add Quota Governance Schema and Domain Types

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\db\migrations\114_quota_governance.sql`
- Create: `C:\Users\cheng\cogwork-server\src\quota\governance\types.ts`
- Test: `C:\Users\cheng\cogwork-server\test\quota-governance-schema.test.ts`

**Interfaces:**
- Produces `QuotaPeriod = 'week' | 'month'`.
- Produces `QuotaTargetKind = 'personal' | 'department_budget' | 'organization_budget'`.
- Produces `QuotaMode = 'legacy' | 'v2'`.
- Tables: `quota_settings`, `quota_budgets`, `quota_allowances`, `quota_grants`, `quota_rates`, `quota_holds`, `quota_ledger`.
- `quota_grants` has a unique nullable `source_request_id`; `quota_ledger` is append-only.

- [ ] **Step 1: Write the failing schema test**

```ts
test('migration 114 creates one quota settings row per organization and rejects duplicate grants', async () => {
  await runMigrations(current.db, ['001_init.sql', '114_quota_governance.sql']);
  const tables = await current.db.query(
    `select table_name from information_schema.tables
     where table_name like 'quota_%' order by table_name`,
  );
  expect(tables.map(row => row.table_name)).toEqual(expect.arrayContaining([
    'quota_settings', 'quota_budgets', 'quota_allowances', 'quota_grants',
    'quota_rates', 'quota_holds', 'quota_ledger',
  ]));
});
```

- [ ] **Step 2: Run the test and verify it fails**

Run: `npm test -- quota-governance-schema`
Expected: FAIL because migration 114 and the governance tables do not exist.

- [ ] **Step 3: Create migration 114 and the exported types**

Use `bigint` for fixed-point credit amounts, timestamptz for period boundaries, and JSONB only for immutable audit snapshots. Add uniqueness on allowance scope and budget scope so the resolver never has to choose between two records at the same exact scope. Add foreign keys to the existing `orgs`, `departments`, members and models tables using their actual column names from current migrations.

Export the literals above plus `QuotaUnlimited = null` as the representation for an unset period:

```ts
export const QuotaPeriod = { Week: 'week', Month: 'month' } as const;
export type QuotaPeriod = typeof QuotaPeriod[keyof typeof QuotaPeriod];

export interface QuotaLimitSet {
  weeklyLimitMicros: number | null;
  monthlyLimitMicros: number | null;
}
```

- [ ] **Step 4: Run the schema test**

Run: `npm test -- quota-governance-schema`
Expected: PASS.

---

### Task 2: Implement Calendar Periods and Deterministic Policy Resolution

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\quota\governance\periods.ts`
- Create: `C:\Users\cheng\cogwork-server\src\quota\governance\resolver.ts`
- Test: `C:\Users\cheng\cogwork-server\test\quota-governance-resolver.test.ts`

**Interfaces:**
- Produces `quotaPeriodWindow(period, now): { startUtc: string; endUtc: string }`.
- Produces `resolveEffectiveLimits(db, input): Promise<EffectiveQuotaLimits>`.
- `EffectiveQuotaLimits` contains `personal` and ordered `sharedBudgets`, each with `limitMicros`, `sourceType`, `sourceId` and `periodWindow`.

- [ ] **Step 1: Write failing resolver tests**

```ts
test('no configured limit resolves to unlimited', async () => {
  const result = await resolveEffectiveLimits(app.db, memberInput);
  expect(result.personal).toBeNull();
  expect(result.sharedBudgets).toEqual([]);
});

test('member override replaces the complete department allowance object', async () => {
  await setAllowance(app.db, departmentScope, { weekly: 200, monthly: 800 });
  await setAllowance(app.db, memberScope, { weekly: 100, monthly: null });
  const result = await resolveEffectiveLimits(app.db, memberInput);
  expect(result.personal).toMatchObject({ weekly: 100, monthly: null, sourceType: 'member' });
});

test('organization, parent department and child department budgets all remain active', async () => {
  const result = await resolveEffectiveLimits(app.db, childDepartmentMember);
  expect(result.sharedBudgets.map(item => item.sourceType)).toEqual([
    'organization_budget', 'department_budget', 'department_budget',
  ]);
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- quota-governance-resolver`
Expected: FAIL because the period and resolver modules do not exist.

- [ ] **Step 3: Implement the period helper and resolver**

Convert the input instant into `Asia/Shanghai` calendar fields, calculate the start and end in that zone, then return UTC ISO timestamps for storage. The resolver loads the full organization policy set once and performs precedence in memory:

```ts
const personal = memberAllowance
  ?? nearestConfiguredDepartmentAllowance
  ?? globalAllowance
  ?? null;
const sharedBudgets = [
  organizationMonthly,
  organizationWeekly,
  ...departmentMonthlyAndWeeklyBudgets,
].filter(isConfigured);
```

Never create a 0 limit for an absent record. Do not use the current `listUsageLimitPolicies` ordering as policy precedence.

- [ ] **Step 4: Run period and resolver tests**

Run: `npm test -- quota-governance-resolver quota-cycle`
Expected: PASS, including the 2026-12-21 00:00 Asia/Shanghai week boundary.

---
### Task 3: Add the Atomic Credit Ledger

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\quota\governance\ledger.ts`
- Test: `C:\Users\cheng\cogwork-server\test\quota-governance-ledger.test.ts`
- Test: `C:\Users\cheng\cogwork-server\test\quota-governance-ledger.postgres.test.ts`

**Interfaces:**
- Produces `reserveCredits(db, input): Promise<QuotaReservation>`.
- Produces `settleCredits(db, reservationId, actualMicros, usage): Promise<QuotaSettlement>`.
- Produces `releaseCredits(db, reservationId, reason): Promise<void>`.
- Produces `grantCredits(db, input): Promise<QuotaGrant>`.
- `reserveCredits` returns a business failure instead of throwing for `quota_exceeded`, with the blocking scope and reset time.

- [ ] **Step 1: Write failing unit and PostgreSQL concurrency tests**

```ts
test('unlimited usage still appends a settled ledger entry', async () => {
  const reservation = await reserveCredits(current.db, unlimitedInput);
  await settleCredits(current.db, reservation.id, 125, usage);
  expect(await settledTotal(current.db, current.memberId)).toBe(125);
});

test('twenty concurrent reservations cannot exceed a 100-point monthly budget', async () => {
  const outcomes = await Promise.all(
    Array.from({ length: 20 }, () => reserveCredits(pgDb, { ...budgetedInput, estimatedMicros: 10 }),
  );
  expect(outcomes.filter(outcome => outcome.ok)).toHaveLength(10);
  expect(await activeTotal(pgDb, budgetId)).toBe(100);
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- quota-governance-ledger`
Expected: FAIL because the ledger module does not exist.

- [ ] **Step 3: Implement transactional reserve, settle, release and grant**

Within one transaction, acquire an organization-scoped advisory lock, resolve all applicable limits, aggregate ledger and active holds for the same period, then insert a hold only when every configured limit has enough remaining capacity. Store the member's department path snapshot on the hold and ledger row. On settlement, append an actual entry and close any remaining hold; on release, close the hold without changing settled usage.

Use an internal idempotency key for every hold operation. Re-running settle or release for an already closed hold must be harmless. Grants are append-only and carry the target and exact period window.

- [ ] **Step 4: Run both ledger suites**

Run: `npm test -- quota-governance-ledger`
Expected: PASS, including the PostgreSQL concurrency test.

---
### Task 4: Add Model Consumption Rates and Route Text Usage Through the Ledger

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\quota\governance\modelRates.ts`
- Modify: `C:\Users\cheng\cogwork-server\src\routes\proxy.ts`
- Test: `C:\Users\cheng\cogwork-server\test\quota-model-rates.test.ts`
- Test: `C:\Users\cheng\cogwork-server\test\quota-proxy.test.ts`

**Interfaces:**
- Produces `readModelRate(db, modelId): Promise<ModelRate>` and `upsertModelRate(...)`.
- `ModelRate` contains `unitKind`, `creditsPerUnitMicros`, `version` and timestamps.
- Proxy calls the ledger before the upstream request and settles from the provider usage payload.

- [ ] **Step 1: Write failing model-rate and proxy tests**

Assert that an unconfigured model uses the compatibility default of 1 credit per 100 tokens, a configured model rate changes new calls only, a settled usage row stores the old rate version after a later edit, and an exhausted scope is blocked before any upstream request is made.

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- quota-model-rates quota-proxy`
Expected: FAIL because rates and ledger interception are absent.

- [ ] **Step 3: Implement rate persistence and proxy reservation**

Keep streaming and non-streaming proxy paths on one reservation id. Release the hold when upstream rejects or the request aborts before billable usage; settle when final usage is known. Do not let a failure to settle erase a successful provider response, but write a visible reconciliation ledger event if settlement cannot complete.

- [ ] **Step 4: Run the targeted tests and compile**

Run: `npm test -- quota-model-rates quota-proxy`
Run: `npm run typecheck`
Expected: PASS.

---
### Task 5: Expose Admin Policy and Model-Rate Routes

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\routes\adminQuotaGovernance.ts`
- Modify: `C:\Users\cheng\cogwork-server\src\app.ts`
- Test: `C:\Users\cheng\cogwork-server\test\admin-quota-governance.test.ts`

**Interfaces:**
- `GET /admin/api/quota-governance` returns mode, budgets, allowances, model rates and migration status.
- `PUT /admin/api/quota-governance/budgets/:scope/:scopeId`
- `PUT /admin/api/quota-governance/allowances/:scope/:scopeId`
- `PUT /admin/api/quota-governance/model-rates/:modelId`
- All writes require `policy.publish`; reads require `policy.read`.

- [ ] **Step 1: Write failing authorization and validation tests**

Assert that scope targets must belong to the authenticated organization, null clears a period, zero is rejected, members cannot call admin routes, and a successful model-rate edit increments the version.

- [ ] **Step 2: Run the test and verify it fails**

Run: `npm test -- admin-quota-governance`
Expected: FAIL because the routes are not registered.

- [ ] **Step 3: Implement thin route handlers and audit writes**

Keep validation and persistence in governance modules. Audit only IDs and changed fields, never request tokens, prompts or provider credentials. Register the routes beside existing admin usage-limit routes.

- [ ] **Step 4: Run the route test**

Run: `npm test -- admin-quota-governance`
Expected: PASS.

---
### Task 6: Add Client Quota Summary and the Complete Request API

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\routes\enterpriseQuota.ts`
- Modify: `C:\Users\cheng\cogwork-server\src\routes\enterprise.ts`
- Modify: `C:\Users\cheng\cogwork-server\src\app.ts`
- Test: `C:\Users\cheng\cogwork-server\test\enterprise-quota-request.test.ts`

**Interfaces:**
- `GET /api/enterprise/:enterpriseId/quota` returns personal allowance, applicable shared budgets, used, reserved, remaining, reset time and rate summary.
- `GET /api/enterprise/:enterpriseId/quota-requests` returns the current member's requests.
- `POST /api/enterprise/:enterpriseId/quota-requests` accepts `{ targetKind, targetId, period, requestedCreditsMicros, reason }`.
- Legacy `{ requestType: 'member_quota' | 'enterprise_pool' }` remains accepted during rollout.

- [ ] **Step 1: Write failing member API tests**

Assert that the summary says `unlimited: true` when no limits exist, never leaks another department's budget, validates department membership for department requests, and accepts a new structured request exactly once.

- [ ] **Step 2: Run the test and verify it fails**

Run: `npm test -- enterprise-quota-request`
Expected: FAIL because the new routes and body shape are not implemented.

- [ ] **Step 3: Implement the client routes**

Resolve the member from the authenticated enterprise session, not from client-provided IDs. Convert requested display credits to fixed-point internal units at the boundary. Keep request creation independent from approval and store an immutable description of the requested target and period.

- [ ] **Step 4: Re-run the API test**

Run: `npm test -- enterprise-quota-request`
Expected: PASS.

---
### Task 7: Make Admin Approval Grant Automatically and Idempotently

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\quota\governance\requests.ts`
- Create: `C:\Users\cheng\cogwork-server\src\routes\adminQuotaRequests.ts`
- Modify: `C:\Users\cheng\cogwork-server\src\routes\adminApi.ts`
- Modify: `C:\Users\cheng\cogwork-server\src\app.ts`
- Test: `C:\Users\cheng\cogwork-server\test\admin-quota-approval.test.ts`

**Interfaces:**
- `decideQuotaRequest(db, input): Promise<QuotaRequestDecision>`.
- Approval input contains `requestId`, `approvedCreditsMicros`, optional reason and an idempotency key.
- Approval and grant insertion happen in the same transaction.

- [ ] **Step 1: Write failing approval tests**

```ts
test('approval grants the approved amount without replacing the base allowance', async () => {
  const before = await effectiveRemaining(current.db, current.memberId);
  await decideQuotaRequest(current.db, { ...approval, approvedCreditsMicros: 300 });
  expect(await effectiveRemaining(current.db, current.memberId)).toBe(before + 300);
});

test('a repeated approval returns the original grant and does not add credits twice', async () => {
  const first = await decideQuotaRequest(pgDb, approval);
  const second = await decideQuotaRequest(pgDb, approval);
  expect(second.grant.id).toBe(first.grant.id);
  expect(await activeGrantTotal(pgDb, approval.requestId)).toBe(300);
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- admin-quota-approval`
Expected: FAIL because approval still only updates status or a replacement limit.

- [ ] **Step 3: Implement transactional decision logic**

Lock the request row, verify pending state and target permissions, validate that the requested period is still active for a cycle grant, insert the grant, transition the request and record audit in one transaction. Reject approval amounts above the request unless a separate explicit adjustment path is added. Rejecting a request never modifies a grant.

- [ ] **Step 4: Run the approval test**

Run: `npm test -- admin-quota-approval`
Expected: PASS.

---
### Task 8: Add Organization Cutover and Legacy Migration Preview

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\quota\governance\migration.ts`
- Create: `C:\Users\cheng\cogwork-server\src\routes\adminQuotaMigration.ts`
- Modify: `C:\Users\cheng\cogwork-server\src\app.ts`
- Test: `C:\Users\cheng\cogwork-server\test\quota-governance-migration.test.ts`

**Interfaces:**
- `previewQuotaMigration(db, orgId): Promise<QuotaMigrationPreview>`.
- `activateQuotaGovernance(db, orgId, actorId): Promise<QuotaMigrationResult>`.
- Existing organizations remain `legacy` until explicit activation; newly created organizations start in `v2`.

- [ ] **Step 1: Write failing migration tests**

Assert that an existing member limit appears in the preview as a proposed member override, unsupported model/application-filtered policies are reported as unresolved instead of discarded, activation is blocked while unresolved items remain, and an activated organization with all migrated settings removed becomes unlimited.

- [ ] **Step 2: Run the test and verify it fails**

Run: `npm test -- quota-governance-migration`
Expected: FAIL because cutover is not implemented.

- [ ] **Step 3: Implement preview, resolution and atomic activation**

Read legacy member quotas, enterprise pools and usage-limit policies without changing them. Map unambiguous values into proposed v2 records. On activation, copy confirmed records and set `quota_settings.mode = 'v2'` in one transaction. Leave legacy tables untouched for rollback and reconciliation.

- [ ] **Step 4: Run the migration tests and complete server verification**

Run: `npm test -- quota-governance-migration`
Run: `npm test -- quota-governance`
Run: `npm run typecheck`
Expected: PASS. Confirm no existing test changed meaning because an unconfigured organization was silently capped.

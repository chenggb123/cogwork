# Quota Governance Admin UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the separate usage-limit and request pages with one simple “用量与额度” admin area for shared budgets, inherited personal allowances, model rates, approvals and migration.

**Architecture:** Keep all server-derived effective values in the API response; React renders them and never recalculates inheritance. Split the page by responsibility into budget, allowance, model-rate and request panels under `features/quota-governance/`, with pure view-model functions tested by Vitest.

**Tech Stack:** React 19, TypeScript, TanStack Query, existing admin design-system components, Vitest, Vite.

**Spec:** `C:\Users\cheng\lobsterai\specs\features\quota-governance\2026-12-17-quota-governance-design.md`

**Server plan:** `C:\Users\cheng\lobsterai\docs\superpowers\plans\2026-12-17-04-quota-governance-server.md`

## Global Constraints

- The UI never treats an unset limit as zero; it shows “未设置上限”.
- No free-form priority ordering or drag-and-drop rule list.
- Personal allowance offers “继承” and “自定义”, with local copy explaining that a custom object controls both periods and a blank period is unlimited.
- Approval defaults to the requested amount and submits the approved amount rather than a replacement quota.
- All visible strings are Chinese admin copy consistent with the current admin application; keep shared labels in view-model constants where compared more than once.
- Do not commit unless the user explicitly asks.
- Verify every task with `npm run admin:typecheck`; run the owning Vitest files and finish with `npm run admin:build`.

## Review Focus

- Clearing one period in a custom member allowance must show unlimited for that period, not the inherited department value.
- Removing the custom member setting must visibly restore department or global inheritance.
- A department user must not see or edit another department’s budget.
- An approval for an expired period must show an actionable error and keep the request pending.
- Legacy policies that cannot migrate must remain visible as unresolved instead of disappearing after the page refactor.

---

### Task 1: Add the Governance API Client, View Types and Unified Route

**Files:**
- Create: `C:\Users\cheng\cogwork-server\web\admin\src\features\quota-governance\api.ts`
- Create: `C:\Users\cheng\cogwork-server\web\admin\src\features\quota-governance\viewModel.ts`
- Create: `C:\Users\cheng\cogwork-server\web\admin\src\features\quota-governance\QuotaGovernancePage.tsx`
- Modify: `C:\Users\cheng\cogwork-server\web\admin\src\app\router.tsx`
- Modify: `C:\Users\cheng\cogwork-server\web\admin\src\navigation\adminNavigation.ts`
- Test: `C:\Users\cheng\cogwork-server\test\admin-quota-governance-view-model.test.ts`

**Interfaces:**
- `quotaGovernanceApi.snapshot()` wraps `GET /admin/api/quota-governance`.
- `quotaGovernanceApi.saveBudget`, `saveAllowance` and `saveModelRate` return the updated snapshot items.
- `formatLimit(limitMicros | null)` returns `"未设置上限"` for null.
- `allowanceMode(record)` returns `'inherit' | 'custom'`.

- [ ] **Step 1: Write failing view-model tests**

```ts
test('null limits are rendered as unlimited rather than zero', () => {
  expect(formatLimit(null)).toBe('未设置上限');
  expect(formatLimit(12_500_000)).toBe('12.5 积分');
});

test('allowance source copy distinguishes member, department and global', () => {
  expect(allowanceSourceLabel({ sourceType: 'department', sourceName: '研发部' }))
    .toBe('继承自研发部');
});
```

- [ ] **Step 2: Run the test and verify it fails**

Run: `npm test -- admin-quota-governance-view-model`
Expected: FAIL because the feature module does not exist.

- [ ] **Step 3: Implement API types, pure formatters and the page shell**

The page uses header tabs for “团队预算”, “成员额度”, “模型消耗” and “额度申请”. Register `/quota-governance` and replace the two old navigation entries only after all panels exist; until Task 5, keep the routes reachable through the new page tabs without deleting the old pages.

- [ ] **Step 4: Run the view-model test and admin typecheck**

Run: `npm test -- admin-quota-governance-view-model`
Run: `npm run admin:typecheck`
Expected: PASS.

---
### Task 2: Build the Shared Budget Panel

**Files:**
- Create: `C:\Users\cheng\cogwork-server\web\admin\src\features\quota-governance\SharedBudgetsPanel.tsx`
- Test: `C:\Users\cheng\cogwork-server\test\admin-quota-budget-view-model.test.ts`

**Interfaces:**
- Consumes `snapshot.budgets`, `snapshot.departments` and `saveBudget`.
- Produces rows for organization and department scopes, each with optional weekly and monthly values.
- Budget IDs use the existing stable server scope values; no display-name keys are sent to the server.

- [ ] **Step 1: Write failing budget form tests**

Assert that an empty input serializes to `null`, `0` is rejected with “额度必须大于 0”, a department budget sends both `scopeType` and `scopeId`, and a department's own budget is not shown under a sibling department.

- [ ] **Step 2: Run the test and verify it fails**

Run: `npm test -- admin-quota-budget-view-model`
Expected: FAIL because the form conversion helpers do not exist.

- [ ] **Step 3: Implement organization and department budget editing**

Use one organization panel followed by a department table. Empty weekly or monthly fields mean unlimited for that period. Saving an all-empty row can remove the budget through an explicit “删除预算” action, not by submitting zero. Show a short explanation that every configured applicable budget is enforced and none of them override each other.

- [ ] **Step 4: Run the test and typecheck**

Run: `npm test -- admin-quota-budget-view-model`
Run: `npm run admin:typecheck`
Expected: PASS.

---
### Task 3: Build the Inherited Member Allowance Panel

**Files:**
- Create: `C:\Users\cheng\cogwork-server\web\admin\src\features\quota-governance\MemberAllowancesPanel.tsx`
- Test: `C:\Users\cheng\cogwork-server\test\admin-quota-allowance-view-model.test.ts`

**Interfaces:**
- Consumes allowance records and server-provided `effective` values.
- Global and department rows display inherited/unlimited state; member rows offer “恢复继承” when an override exists.
- A custom object may contain `weeklyLimitMicros: null` or `monthlyLimitMicros: null`, both meaning unlimited for the winning custom object.

- [ ] **Step 1: Write failing precedence-display tests**

```ts
test('a custom member object does not display department values for blank periods', () => {
  const row = buildMemberAllowanceRow({
    override: { weekly: 100, monthly: null },
    inherited: { weekly: 80, monthly: 500 },
  });
  expect(row.effective.weekly.sourceType).toBe('member');
  expect(row.effective.monthly).toEqual({ unlimited: true, sourceType: 'member' });
});

test('removing an override presents the inherited source again', () => {
  const row = buildMemberAllowanceRow({ override: null, inherited: { weekly: 80, monthly: 500 } });
  expect(row.effective.weekly.sourceType).toBe('department');
});
```

- [ ] **Step 2: Run the test and verify it fails**

Run: `npm test -- admin-quota-allowance-view-model`
Expected: FAIL because the allowance row builder does not exist.

- [ ] **Step 3: Implement global, department and member editors**

Use separate sections rather than a generalized tree editor. For a member, the default editor state is inherit; opening custom edit copies the currently inherited values as a convenience but saves the whole custom object. Clearing a field after entering custom mode saves null, not inherited data. “恢复继承” deletes the member override.

- [ ] **Step 4: Run the test and typecheck**

Run: `npm test -- admin-quota-allowance-view-model`
Run: `npm run admin:typecheck`
Expected: PASS.

---
### Task 4: Build the Model Consumption Panel

**Files:**
- Create: `C:\Users\cheng\cogwork-server\web\admin\src\features\quota-governance\ModelRatesPanel.tsx`
- Test: `C:\Users\cheng\cogwork-server\test\admin-quota-model-rate-view-model.test.ts`

**Interfaces:**
- Consumes models with current rate, unit label, version and updated metadata.
- Sends a decimal display value converted to integer microcredits by a tested helper.

- [ ] **Step 1: Write failing rate conversion tests**

Assert that `1`, `0.25` and `12.5` convert without floating-point drift, invalid/negative/zero rates are rejected, and the UI labels text, image and video units with the model type.

- [ ] **Step 2: Run the test and verify it fails**

Run: `npm test -- admin-quota-model-rate-view-model`
Expected: FAIL because the rate helpers and panel do not exist.

- [ ] **Step 3: Implement the model-rate table and edit dialog**

Show one editable numeric value per model and the unit description supplied by the server. Explain that changes affect only future calls and that historical usage keeps its recorded version. Do not add input/output or tier fields.

- [ ] **Step 4: Run the test and typecheck**

Run: `npm test -- admin-quota-model-rate-view-model`
Run: `npm run admin:typecheck`
Expected: PASS.

---
### Task 5: Replace Request Approval and Retire the Old Policy Pages

**Files:**
- Create: `C:\Users\cheng\cogwork-server\web\admin\src\features\quota-governance\QuotaRequestsPanel.tsx`
- Create: `C:\Users\cheng\cogwork-server\web\admin\src\features\quota-governance\CutoverPanel.tsx`
- Modify: `C:\Users\cheng\cogwork-server\web\admin\src\features\quota\api.ts`
- Modify: `C:\Users\cheng\cogwork-server\web\admin\src\app\router.tsx`
- Modify: `C:\Users\cheng\cogwork-server\web\admin\src\navigation\adminNavigation.ts`
- Modify: `C:\Users\cheng\cogwork-server\web\admin\src\components\layout\AdminTopbar.tsx`
- Test: `C:\Users\cheng\cogwork-server\test\admin-quota-requests-view-model.test.ts`

**Interfaces:**
- Approval payload is `{ requestId, decision, approvedCreditsMicros, reason, idempotencyKey }`.
- The modal initializes `approvedCreditsMicros` from the request and never asks for a replacement quota.
- Cutover panel shows proposed mappings and unresolved legacy policies before activation.

- [ ] **Step 1: Write failing approval and cutover view tests**

Assert that the approval amount defaults to the requested delta, a larger amount cannot be entered, increasing a base quota is absent from the approval dialog, unresolved migration items disable activation, and an expired request shows the server error while leaving the modal open.

- [ ] **Step 2: Run the test and verify it fails**

Run: `npm test -- admin-quota-requests-view-model`
Expected: FAIL because the new request view model and cutover panel do not exist.

- [ ] **Step 3: Implement request review, partial approval and cutover**

Show target, period, requested delta, reason and current blocking scope before the decision. Approval submits an idempotency key generated once per modal open. Redirect `/requests` and the old usage-limits route to the matching tab in `/quota-governance`; keep read-only links to the legacy pages until the server reports all organizations migrated, then remove them in a separate change.

- [ ] **Step 4: Run complete admin verification**

Run: `npm test -- admin-quota-budget-view-model admin-quota-allowance-view-model admin-quota-model-rate-view-model admin-quota-requests-view-model`
Run: `npm run admin:typecheck`
Run: `npm run admin:build`
Expected: PASS with no new build warnings.

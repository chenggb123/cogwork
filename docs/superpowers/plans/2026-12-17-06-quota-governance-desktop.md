# Quota Governance Desktop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a complete desktop “用量与额度” experience that shows effective limits and reset times, submits targeted quota requests and turns quota errors into an actionable application flow.

**Architecture:** The renderer consumes a normalized server view through narrow contextBridge IPC methods in the main process. React never derives inheritance or budget precedence. A persistent settings component shows current quota, while a reusable request dialog is opened from both settings and the existing quota prompt.

**Tech Stack:** Electron main/preload IPC, React 19, Redux current enterprise context, TypeScript, Vitest, existing renderer i18n.

**Spec:** `C:\Users\cheng\lobsterai\specs\features\quota-governance\2026-12-17-quota-governance-design.md`

**Server plan:** `C:\Users\cheng\lobsterai\docs\superpowers\plans\2026-12-17-04-quota-governance-server.md`

**Admin plan:** `C:\Users\cheng\lobsterai\docs\superpowers\plans\2026-12-17-05-quota-governance-admin.md`

## Global Constraints

- Enterprise accounts use the authenticated server quota APIs; local personal-mode quota behavior must not change.
- Never expose bearer tokens, provider keys or raw server error bodies in the renderer.
- Render server-provided `unlimited` and `sourceType`; do not infer limits from legacy `members.quota_limit`.
- Request retries reuse one idempotency key for the same open dialog.
- All user-visible strings require both Chinese and English i18n keys; developer logs stay English.
- Do not commit unless the user explicitly asks.
- Run owning Vitest files, `npx tsc --noEmit`, then `npm run compile:electron` for main/preload changes.

## Review Focus

- A server response with no configured limits must display “未设置上限”, not zero remaining.
- The quota dialog must not allow submission after the user switches enterprise account.
- A department-budget block must submit a department request, not silently request a personal override that cannot unblock the call.
- Closing and reopening an application must not duplicate the previous request through a stale idempotency key.
- Offline or older-server failures must leave the settings page usable and explain that quota details are temporarily unavailable.

---
### Task 1: Add Shared Quota Protocol, Main API Calls and IPC

**Files:**
- Create: `C:\Users\cheng\lobsterai\src\shared\enterpriseAccount\quotaGovernance.ts`
- Create: `C:\Users\cheng\lobsterai\src\main\enterpriseAccount\quotaGovernance.ts`
- Modify: `C:\Users\cheng\lobsterai\src\main\enterpriseAccount\context.ts`
- Modify: `C:\Users\cheng\lobsterai\src\main\preload.ts`
- Modify: `C:\Users\cheng\lobsterai\src\renderer\types\electron.d.ts`
- Test: `C:\Users\cheng\lobsterai\src\main\enterpriseAccount\quotaGovernance.test.ts`

**Interfaces:**
- Produces `EnterpriseQuotaSummary`, `EnterpriseQuotaBudget`, `EnterpriseQuotaRequestInput`, `EnterpriseQuotaRequestRecord` in shared code.
- Main exposes `getEnterpriseQuotaSummary()`, `getEnterpriseQuotaRequests()`, and `submitEnterpriseQuotaRequest(input)`.
- Every call captures the current enterprise/account identity before fetch and discards the result if identity changed.

- [ ] **Step 1: Write failing main API tests**

```ts
test('normalizes unlimited quota fields without coercing null to zero', () => {
  const summary = parseQuotaSummary(serverSummaryWithNullLimits);
  expect(summary.personal.weekly).toEqual({ unlimited: true, sourceType: 'global' });
  expect(summary.sharedBudgets).toEqual([]);
});

test('drops a quota response after the enterprise account changed', async () => {
  let resolveFetch!: (value: Response) => void;
  const pending = getEnterpriseQuotaSummary({ fetchImpl: () => new Promise(r => { resolveFetch = r; }) });
  switchActiveEnterprise();
  resolveFetch(responseWithQuota);
  await expect(pending).resolves.toMatchObject({ success: false, error: 'account_changed' });
});
```

- [ ] **Step 2: Run the test and verify it fails**

Run: `npm test -- quotaGovernance`
Expected: FAIL because the shared protocol and main module do not exist.

- [ ] **Step 3: Implement parsing, authenticated fetch, timeout and IPC**

Use explicit parsers for the server's new structured response and the legacy fallback. Never pass arbitrary renderer strings into the URL; IDs are normalized before interpolation. Convert the request description to a bounded string and require a positive finite display amount. Generate an idempotency key in the renderer per open dialog and preserve it on retry.

- [ ] **Step 4: Run tests and compile main**

Run: `npm test -- quotaGovernance`
Run: `npm run compile:electron`
Expected: PASS.

---
### Task 2: Add the “用量与额度” Settings Page

**Files:**
- Create: `C:\Users\cheng\lobsterai\src\renderer\features\enterpriseAccount\components\EnterpriseQuotaSettings.tsx`
- Create: `C:\Users\cheng\lobsterai\src\renderer\features\enterpriseAccount\quotaGovernanceViewModel.ts`
- Modify: `C:\Users\cheng\lobsterai\src\renderer\components\Settings.tsx`
- Modify: `C:\Users\cheng\lobsterai\src\renderer\components\settings\settingsTabs.ts`
- Test: `C:\Users\cheng\lobsterai\src\renderer\features\enterpriseAccount\quotaGovernanceViewModel.test.ts`

**Interfaces:**
- Settings page section is visible only for the active self-hosted enterprise account and when the server reports the quota capability.
- The view model produces personal limit cards, shared budget rows, usage/progress labels and the recommended request target.

- [ ] **Step 1: Write failing view-model tests**

```ts
test('renders an unconfigured limit as unlimited', () => {
  const view = buildQuotaSettingsView(unlimitedSummary, t);
  expect(view.personal.weekly.label).toBe('未设置上限');
});

test('recommends a department budget request when that budget is the blocker', () => {
  const view = buildQuotaSettingsView(departmentBlockedSummary, t);
  expect(view.primaryRequest.targetKind).toBe('department_budget');
  expect(view.primaryRequest.targetId).toBe('dept-research');
});
```

- [ ] **Step 2: Run the test and verify it fails**

Run: `npm test -- quotaGovernanceViewModel`
Expected: FAIL because the view model does not exist.

- [ ] **Step 3: Implement the settings page**

Show personal weekly/monthly first, then applicable shared budgets, then reset time and current model-rate summary. Include loading, empty-unlimited, offline and retry states. Use the existing enterprise-account settings insertion pattern in `Settings.tsx`; do not add a second independent settings modal.

- [ ] **Step 4: Run the view-model test and renderer typecheck**

Run: `npm test -- quotaGovernanceViewModel`
Run: `npx tsc --noEmit`
Expected: PASS.

---
### Task 3: Add the Request Dialog and Request History

**Files:**
- Create: `C:\Users\cheng\lobsterai\src\renderer\features\enterpriseAccount\components\EnterpriseQuotaRequestDialog.tsx`
- Create: `C:\Users\cheng\lobsterai\src\renderer\features\enterpriseAccount\components\EnterpriseQuotaRequestHistory.tsx`
- Create: `C:\Users\cheng\lobsterai\src\renderer\features\enterpriseAccount\quotaRequestViewModel.ts`
- Test: `C:\Users\cheng\lobsterai\src\renderer\features\enterpriseAccount\quotaRequestViewModel.test.ts`

**Interfaces:**
- Dialog input includes target, period, amount and reason.
- The default target and period come from the server blocking scope when present.
- History rows display pending, approved amount or rejected reason without allowing edits.

- [ ] **Step 1: Write failing request-form tests**

Assert that the dialog requires a positive amount and non-empty reason, does not allow a target outside the current user's server-provided options, preserves an idempotency key across a failed retry, creates a new key after close/reopen, and rejects an expired period selected from stale data.

- [ ] **Step 2: Run the test and verify it fails**

Run: `npm test -- quotaRequestViewModel`
Expected: FAIL because the request view model does not exist.

- [ ] **Step 3: Implement dialog, submission and refresh**

On success, close the dialog, refresh quota summary and request history, and show the new remaining limit only from the refreshed server response. On network failure show retry with the same key. On validation/business failure show the translated server reason and allow correction only when the server marks the request as not created.

- [ ] **Step 4: Run the test and typecheck**

Run: `npm test -- quotaRequestViewModel`
Run: `npx tsc --noEmit`
Expected: PASS.

---
### Task 4: Turn Existing Quota Prompts into the Same Flow

**Files:**
- Modify: `C:\Users\cheng\lobsterai\src\renderer\features\enterpriseAccount\components\EnterpriseQuotaPrompt.tsx`
- Modify: `C:\Users\cheng\lobsterai\src\renderer\features\enterpriseAccount\quotaPromptState.ts`
- Modify: `C:\Users\cheng\lobsterai\src\renderer\features\enterpriseAccount\components\EnterpriseAccountMenu.tsx`
- Test: `C:\Users\cheng\lobsterai\src\renderer\features\enterpriseAccount\quotaPromptState.test.ts`

**Interfaces:**
- A structured quota error opens the quota request dialog with the blocker returned by the server.
- The account menu continues to expose a direct route to “用量与额度” even when the account is not currently blocked.

- [ ] **Step 1: Write failing prompt-state tests**

Add cases proving that personal, department and organization blockers select different request targets, stale quota errors do not reopen the dialog after an account switch, and a successful summary refresh clears the blocking state.

- [ ] **Step 2: Run the test and verify it fails**

Run: `npm test -- quotaPromptState`
Expected: FAIL for the new blocker-to-target cases.

- [ ] **Step 3: Replace one-click submission with the shared dialog**

Preserve the existing error classification behavior. The prompt may still run the manual quota check, but submitting an application must use `EnterpriseQuotaRequestDialog` so amount and reason are always captured. Do not keep two independent request implementations.

- [ ] **Step 4: Run the prompt tests**

Run: `npm test -- quotaPromptState`
Expected: PASS.

---
### Task 5: Complete i18n and End-to-End Verification

**Files:**
- Modify: `C:\Users\cheng\lobsterai\src\renderer\services\i18n.ts`
- Modify: `C:\Users\cheng\lobsterai\src\renderer\features\enterpriseAccount\components\EnterpriseQuotaSettings.tsx`
- Modify: `C:\Users\cheng\lobsterai\src\renderer\features\enterpriseAccount\components\EnterpriseQuotaRequestDialog.tsx`
- Test: `C:\Users\cheng\lobsterai\src\renderer\features\enterpriseAccount\quotaGovernanceViewModel.test.ts`

**Interfaces:**
- All new renderer copy uses stable `enterpriseQuota*` keys in both Chinese and English dictionaries.

- [ ] **Step 1: Add failing copy coverage assertions**

Extend the view-model tests with both locales and assert that no `enterpriseQuota*` key resolves to the raw key for unlimited, reset, request target, form validation, pending, approved and rejected states.

- [ ] **Step 2: Add both locale dictionaries**

Use product language consistently: “未设置上限” for unlimited, “团队预算” for shared budgets, “个人额度” for personal allowance, “申请额度” for the action and “本次增加” for request deltas.

- [ ] **Step 3: Run all affected tests and type checks**

Run: `npm test -- quotaGovernance quotaGovernanceViewModel quotaRequestViewModel quotaPromptState enterpriseAccount`
Run: `npx tsc --noEmit`
Run: `npm run compile:electron`
Expected: PASS.

- [ ] **Step 4: Verify in the running app**

Run: `npm run electron:dev`

Verify against the local server: unlimited account displays unlimited; a configured personal limit displays source and reset time; a department block opens a department request; submitting creates one pending request; switching accounts in the dialog cannot leak the previous summary; and the refresh after submission updates remaining quota from the server.

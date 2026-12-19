# Platform Model Catalog Admin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the fragmented provider/model/voice/media tabs with one capability-driven model center for chat, decision, speech, OCR, image and video.

**Architecture:** The page renders capability metadata returned by the server and uses one shared table shell plus capability-specific editor sections. It never infers model validity or default resolution. Provider management remains a shared management tab because providers are not model capabilities.

**Tech Stack:** React 19, TypeScript, TanStack Query, existing admin components, Vitest, Vite.

**Spec:** `C:\Users\cheng\lobsterai\specs\features\platform-model-catalog\2026-12-17-platform-model-catalog-design.md`

**Server plan:** `C:\Users\cheng\lobsterai\docs\superpowers\plans\2026-12-17-07-platform-model-catalog-server.md`

## Global Constraints

- The server's capability registry is authoritative; do not duplicate protocol validation or default resolution in React.
- The capability tabs are 语言模型、决策模型、语音模型、OCR 模型、图片模型、视频模型.
- 供应商与凭证 is a shared management entry, not a model capability tab.
- Secret values are write-only and never displayed after save.
- Existing `/models?tab=...` links continue to resolve to the matching capability.
- Do not commit unless the user explicitly asks.
- Run owning Vitest tests, `npm run admin:typecheck`, then `npm run admin:build`.

## Review Focus

- A provider used by a language and video model must be editable once without duplicating credentials.
- A user changing capability in the add dialog must not retain fields invalid for the new capability.
- Disabling a default model must show the server-selected fallback or an explicit “未配置” state.
- Deleting a provider or backing vision model must show its references before confirmation.
- Old speech and media links must land on the new tab rather than a blank or duplicate page.

---
### Task 1: Add Unified Admin API Types and Capability Model

**Files:**
- Create: `C:\Users\cheng\cogwork-server\web\admin\src\features\models\platformApi.ts`
- Create: `C:\Users\cheng\cogwork-server\web\admin\src\features\models\platformViewModel.ts`
- Test: `C:\Users\cheng\cogwork-server\test\admin-platform-model-view-model.test.ts`

**Interfaces:**
- `platformModelsApi.snapshot()` reads `/admin/api/platform-models`.
- `PlatformCapability` contains `type`, `label`, `description`, `supportedClients`, `protocols`, `consumptionUnits` and optional `children`.
- `parseModelCenterRoute(searchParams)` maps old and new tab names to one capability.

- [ ] **Step 1: Write failing route and view-model tests**

```ts
test('maps legacy speech and media tabs to the unified capability tabs', () => {
  expect(parseModelCenterRoute(new URLSearchParams('tab=asr'))).toMatchObject({
    capability: 'speech', subTab: 'asr',
  });
  expect(parseModelCenterRoute(new URLSearchParams('tab=video'))).toMatchObject({
    capability: 'video',
  });
});

test('never offers a protocol that the capability registry does not declare', () => {
  expect(protocolOptionsFor(capabilityFixture, 'ocr')).toEqual(['ocr-http', 'vision-chat']);
});
```

- [ ] **Step 2: Run the test and verify it fails**

Run: `npm test -- admin-platform-model-view-model`
Expected: FAIL because the unified API and view model do not exist.

- [ ] **Step 3: Implement typed API methods and pure view helpers**

Types include models, providers, effective defaults, rates, capability metadata, reference lists and warnings. Do not import server source files into the admin bundle.

- [ ] **Step 4: Run the test and admin typecheck**

Run: `npm test -- admin-platform-model-view-model`
Run: `npm run admin:typecheck`
Expected: PASS.

---
### Task 2: Build the Model Center Shell and Unified Table

**Files:**
- Create: `C:\Users\cheng\cogwork-server\web\admin\src\features\models\PlatformModelsPage.tsx`
- Create: `C:\Users\cheng\cogwork-server\web\admin\src\features\models\PlatformModelTable.tsx`
- Modify: `C:\Users\cheng\cogwork-server\web\admin\src\app\router.tsx`
- Test: `C:\Users\cheng\cogwork-server\test\admin-platform-model-table.test.ts`

**Interfaces:**
- `PlatformModelsPage` reads capability metadata from the server and renders one tab per capability.
- `PlatformModelTable` renders columns: 模型、供应商、协议、能力摘要、默认、状态、适用客户端、权限、消耗、操作.
- Filters are state in URL query parameters so refresh preserves the current capability.

- [ ] **Step 1: Write failing table view-model tests**

Assert status and default labels, client compatibility warnings, filter behavior, and empty-capability copy. Assert that provider credentials are not part of any table row type.

- [ ] **Step 2: Run the test and verify it fails**

Run: `npm test -- admin-platform-model-table`
Expected: FAIL because the unified table does not exist.

- [ ] **Step 3: Implement the shell, overview cards, tabs, filters and table**

Render speech children as 识别/合成 inside the speech capability. Render decision and OCR tabs directly from capability metadata. Keep row actions disabled according to `models.write` and access according to `resource_policy`.

- [ ] **Step 4: Run the table test**

Run: `npm test -- admin-platform-model-table`
Expected: PASS.

---
### Task 3: Build the Type-Aware Model Editor for Existing Capabilities

**Files:**
- Create: `C:\Users\cheng\cogwork-server\web\admin\src\features\models\PlatformModelEditor.tsx`
- Create: `C:\Users\cheng\cogwork-server\web\admin\src\features\models\editors\ChatModelFields.tsx`
- Create: `C:\Users\cheng\cogwork-server\web\admin\src\features\models\editors\SpeechModelFields.tsx`
- Create: `C:\Users\cheng\cogwork-server\web\admin\src\features\models\editors\MediaModelFields.tsx`
- Test: `C:\Users\cheng\cogwork-server\test\admin-platform-model-editor.test.ts`

**Interfaces:**
- Editor consumes a capability definition and a `Partial<PlatformModelDraft>`.
- Common fields are model key, display name, description, provider, enabled, clients, rate and sort order.
- Capability-specific components receive only their own draft section and return field errors by path.

- [ ] **Step 1: Write failing draft tests**

Assert selecting a new capability drops incompatible fields, switching provider retains shared metadata but clears a provider-specific endpoint override, and a failed save preserves all entered values.

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- admin-platform-model-editor`
Expected: FAIL because the editor framework does not exist.

- [ ] **Step 3: Implement the common editor and three existing-capability field groups**

Reuse existing form fields and validators where they do not embed page-owned mutations. Test connection calls the server adapter test endpoint and shows redacted diagnostics.

- [ ] **Step 4: Run editor tests**

Run: `npm test -- admin-platform-model-editor`
Expected: PASS.

---
### Task 4: Add Decision and OCR Editors

**Files:**
- Create: `C:\Users\cheng\cogwork-server\web\admin\src\features\models\editors\DecisionModelFields.tsx`
- Create: `C:\Users\cheng\cogwork-server\web\admin\src\features\models\editors\OcrModelFields.tsx`
- Test: `C:\Users\cheng\cogwork-server\test\admin-platform-decision-ocr-editor.test.ts`

**Interfaces:**
- Decision fields show System One protocol, model ID, optional endpoint and structured-output capabilities.
- OCR fields select `独立 OCR 协议` or `视觉语言模型`; vision mode requires a same-organization backing chat model.

- [ ] **Step 1: Write failing adapter-form tests**

Assert changing OCR adapter kind clears the other adapter's required fields, a deleted backing model is marked invalid before save, and decision/OCR rates use only units declared by their adapter.

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- admin-platform-decision-ocr-editor`
Expected: FAIL because the two editor groups do not exist.

- [ ] **Step 3: Implement both field groups**

Display the effective OCR permission note: permission is attached to the OCR entry, not the backing chat entry. Use the server-provided rate unit options.

- [ ] **Step 4: Run editor tests**

Run: `npm test -- admin-platform-decision-ocr-editor`
Expected: PASS.

---
### Task 5: Add Defaults, Rates, Access and Reference-Aware Deletion

**Files:**
- Create: `C:\Users\cheng\cogwork-server\web\admin\src\features\models\PlatformDefaultRulesDialog.tsx`
- Create: `C:\Users\cheng\cogwork-server\web\admin\src\features\models\ModelReferenceDialog.tsx`
- Test: `C:\Users\cheng\cogwork-server\test\admin-platform-model-governance.test.ts`

**Interfaces:**
- Default dialog is scoped to one capability; it cannot choose a model from another capability.
- Rate and access actions select the unified catalog entry ID.
- Reference dialog is used before provider or backing-model deletion.

- [ ] **Step 1: Write failing governance tests**

Assert capability-scoped default options, fallback display, denial of disabled targets, unified `platform_model` access calls, and blocking copy for referenced providers/models.

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- admin-platform-model-governance`
Expected: FAIL because the governance dialogs do not exist.

- [ ] **Step 3: Implement default rules, rate editing, permissions and reference deletion**

Reuse the existing priority/scope editor pattern for every capability. The UI never computes the fallback itself; it refreshes the server resolution after changes.

- [ ] **Step 4: Run governance tests**

Run: `npm test -- admin-platform-model-governance`
Expected: PASS.

---
### Task 6: Retire Fragmented Routes and Complete Verification

**Files:**
- Modify: `C:\Users\cheng\cogwork-server\web\admin\src\features\models\ModelsPage.tsx`
- Modify: `C:\Users\cheng\cogwork-server\web\admin\src\features\models\VoiceModelsPanel.tsx`
- Modify: `C:\Users\cheng\cogwork-server\web\admin\src\features\models\MediaModelsPanel.tsx`
- Modify: `C:\Users\cheng\cogwork-server\web\admin\src\app\router.tsx`
- Test: `C:\Users\cheng\cogwork-server\test\admin-platform-model-routes.test.ts`

**Interfaces:**
- `/models` renders `PlatformModelsPage`.
- `/voice-models` redirects to `/models?tab=speech`.
- Existing query values `providers`, `models`, `asr`, `tts`, `image`, `video` resolve to their unified destination.

- [ ] **Step 1: Write failing route tests**

Assert legacy URLs redirect to the right capability/sub-tab and no duplicate page remains reachable from navigation.

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- admin-platform-model-routes`
Expected: FAIL until routes are switched.

- [ ] **Step 3: Replace old page composition with compatibility redirects**

Remove provider management from the capability tab list and link it from the shared toolbar. Do not delete legacy components until the compatibility route tests prove no path still imports them.

- [ ] **Step 4: Run complete admin verification**

Run: `npm test -- admin-platform-model admin-platform-decision-ocr-editor admin-platform-model-governance`
Run: `npm run admin:typecheck`
Run: `npm run admin:build`
Expected: PASS with no secret fields in built API types.

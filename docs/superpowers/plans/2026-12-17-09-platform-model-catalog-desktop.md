# Platform Model Catalog Desktop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the desktop consume the unified model catalog by capability, including enterprise-managed decision and OCR models, while keeping personal-mode behavior intact.

**Architecture:** Main process fetches and validates the capability-grouped catalog and exposes a narrow IPC projection to renderer and runtime consumers. Each tool or engine requests models by capability and never scans unrelated model types. Enterprise decision configuration comes from the catalog and locks local overrides; personal mode retains the existing local decision configuration.

**Tech Stack:** Electron main/preload IPC, React 19, TypeScript, Vitest, existing DSH and tool runtimes.

**Spec:** `C:\Users\cheng\lobsterai\specs\features\platform-model-catalog\2026-12-17-platform-model-catalog-design.md`

**Server plan:** `C:\Users\cheng\lobsterai\docs\superpowers\plans\2026-12-17-07-platform-model-catalog-server.md`

**Admin plan:** `C:\Users\cheng\lobsterai\docs\superpowers\plans\2026-12-17-08-platform-model-catalog-admin.md`

## Global Constraints

- Renderer and tools consume server-resolved defaults; they never compute default priority.
- Enterprise models are selected only by capability; never fall back from OCR or decision to chat.
- Personal mode keeps local decision-model settings and never uploads its API key.
- Enterprise mode blocks local decision endpoint/key overrides.
- Provider credentials remain write-only.
- Do not commit unless the user explicitly asks.
- Run owning Vitest suites, `npx tsc --noEmit`, then `npm run compile:electron`.

## Review Focus

- Missing OCR configuration must disable OCR only, leaving chat usable.
- Enterprise account switching must prevent an old decision catalog from leaking into the new account.
- A local decision key entered in personal mode must remain untouched after switching to enterprise and back.
- A vision OCR entry must be usable without exposing its backing chat model in the chat picker.
- Older servers that return only legacy model endpoints must continue using the existing compatibility path.

---
### Task 1: Add Shared Platform Model Protocol and Normalization

**Files:**
- Create: `C:\Users\cheng\lobsterai\src\shared\enterpriseAccount\platformModels.ts`
- Modify: `C:\Users\cheng\lobsterai\src\shared\enterpriseAccount\clientPolicy.ts`
- Test: `C:\Users\cheng\lobsterai\src\shared\enterpriseAccount\platformModels.test.ts`

**Interfaces:**
- Produces `PlatformModelType`, `PlatformModelSummary`, `PlatformModelCatalog`, `PlatformCapabilityCatalog` and `PlatformDefaultResolution`.
- `normalizePlatformModelCatalog(value)` drops malformed models and preserves “unconfigured” explicitly.
- Capability keys are `chat`, `decision`, `asr`, `tts`, `ocr`, `image`, `video`.

- [ ] **Step 1: Write failing protocol tests**

```ts
test('keeps capabilities separate and preserves an unconfigured OCR result', () => {
  const catalog = normalizePlatformModelCatalog(serverCatalogWithNoOcr);
  expect(catalog.byType.chat.models.length).toBeGreaterThan(0);
  expect(catalog.byType.ocr.defaultModel).toBeNull();
  expect(catalog.byType.ocr.configured).toBe(false);
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- platformModels`
Expected: FAIL because the shared protocol does not exist.

- [ ] **Step 3: Implement runtime-safe parsing**

Validate IDs, capability values, client lists, protocol labels and non-secret execution metadata. Reject provider keys even if a hostile server includes them in a response.

- [ ] **Step 4: Run protocol tests**

Run: `npm test -- platformModels`
Expected: PASS.

---
### Task 2: Fetch the Catalog in Main and Expose Narrow IPC

**Files:**
- Create: `C:\Users\cheng\lobsterai\src\main\enterpriseAccount\platformModels.ts`
- Modify: `C:\Users\cheng\lobsterai\src\main\enterpriseAccount\context.ts`
- Modify: `C:\Users\cheng\lobsterai\src\main\preload.ts`
- Modify: `C:\Users\cheng\lobsterai\src\renderer\types\electron.d.ts`
- Test: `C:\Users\cheng\lobsterai\src\main\enterpriseAccount\platformModels.test.ts`

**Interfaces:**
- Main exposes `getPlatformModelCatalog()`, `getPlatformModelsFor(type)` and `refreshPlatformModelCatalog()`.
- Results include account identity generation; stale fetches after account switch are discarded.
- Main keeps an in-memory last-known catalog only for the matching account scope.

- [ ] **Step 1: Write failing account-scope and timeout tests**

Assert stale fetches are discarded, errors return structured unavailable state, credentials are absent, and a 30-second timeout cannot leave the UI loading forever.

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- enterpriseAccount/platformModels`
Expected: FAIL because catalog fetching does not exist.

- [ ] **Step 3: Implement authenticated catalog fetch and IPC**

Use existing authenticated enterprise fetch infrastructure. Do not expose arbitrary paths or server URLs to renderer. Cache by enterprise ID, member ID and account generation.

- [ ] **Step 4: Run main tests and compile**

Run: `npm test -- enterpriseAccount/platformModels`
Run: `npm run compile:electron`
Expected: PASS.

---
### Task 3: Route Existing Chat, Speech and Media Consumers Through Capability Catalogs

**Files:**
- Create: `C:\Users\cheng\lobsterai\src\main\platformModels\consumers.ts`
- Modify: `C:\Users\cheng\lobsterai\src\main\desktopCompanion\languageToolsController.ts`
- Modify: `C:\Users\cheng\lobsterai\src\main\ipcHandlers\asr\handlers.ts`
- Modify: `C:\Users\cheng\lobsterai\src\main\mediaRunAccountScopes.ts`
- Test: `C:\Users\cheng\lobsterai\src\main\platformModels\consumers.test.ts`

**Interfaces:**
- Produces `resolveChatModel`, `resolveSpeechModel`, `resolveMediaModel` through one `resolvePlatformCapability(type)` function.
- Consumers use `defaultModel` from the capability catalog; renderer chat picker still uses only `chat.selectableModels`.

- [ ] **Step 1: Write failing consumer tests**

Assert chat never selects a decision/OCR/video model, ASR and TTS resolve separately, speech selection does not infer TTS from ASR, and legacy server fallback remains available when the unified catalog endpoint is absent.

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- platformModels/consumers`
Expected: FAIL because consumers still call legacy endpoints directly.

- [ ] **Step 3: Implement one capability resolver and update consumers**

Keep adapter execution in the existing chat, speech and media modules. The resolver only returns validated execution configuration for the requested capability.

- [ ] **Step 4: Run consumer tests**

Run: `npm test -- platformModels/consumers`
Expected: PASS.

---
### Task 4: Move Enterprise Decision Models to the Platform Catalog

**Files:**
- Create: `C:\Users\cheng\lobsterai\src\main\decisionModel\enterpriseDecisionModel.ts`
- Modify: `C:\Users\cheng\lobsterai\src\main\ipcHandlers\decisionModel\handlers.ts`
- Modify: `C:\Users\cheng\lobsterai\src\main\libs\decisionModelConfig.ts`
- Modify: `C:\Users\cheng\lobsterai\src\renderer\components\DecisionModelExperimentalSettings.tsx`
- Test: `C:\Users\cheng\lobsterai\src\main\decisionModel\enterpriseDecisionModel.test.ts`

**Interfaces:**
- Enterprise source returns platform catalog decision execution config and reports `managedBy: 'enterprise'`.
- Personal source continues returning the existing local `DECISION_MODEL_CONFIG_STORE_KEY` config.
- Enterprise config-save and connection-test paths reject local endpoint/model/key overrides.

- [ ] **Step 1: Write failing policy tests**

Assert enterprise mode ignores any legacy local `enabled: true` override, personal mode still loads its saved key, switching modes preserves but does not use the other source, and enterprise save calls fail with a translated managed message.

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- enterpriseDecisionModel`
Expected: FAIL because decision handlers still always use local config.

- [ ] **Step 3: Implement source selection and locked UI**

Decision tool activity is true only when the selected source is enabled and configured. Enterprise settings show the approved model read-only and link to administrator contact; personal settings keep existing controls.

- [ ] **Step 4: Run decision tests**

Run: `npm test -- enterpriseDecisionModel decisionModelConfig`
Run: `npm run compile:electron`
Expected: PASS.

---
### Task 5: Add OCR Capability Runtime and Tool Consumption

**Files:**
- Create: `C:\Users\cheng\lobsterai\src\main\platformModels\ocr\index.ts`
- Create: `C:\Users\cheng\lobsterai\src\main\platformModels\ocr\ocrHttpAdapter.ts`
- Create: `C:\Users\cheng\lobsterai\src\main\platformModels\ocr\visionChatAdapter.ts`
- Test: `C:\Users\cheng\lobsterai\src\main\platformModels\ocr\adapters.test.ts`

**Interfaces:**
- Both adapters implement `recognize(request): Promise<OcrResult>`.
- `visionChatAdapter` uses the resolved OCR execution config and backing model connection without adding the backing model to chat selectors.
- No OCR default returns a typed `ocr_unconfigured` result.

- [ ] **Step 1: Write failing adapter tests**

Assert independent OCR response mapping, vision response mapping, image/page limits, provider errors mapped without secrets, and missing default returning `ocr_unconfigured`.

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- platformModels/ocr`
Expected: FAIL because OCR adapters do not exist.

- [ ] **Step 3: Implement both adapters behind one registry entry**

Use injectable fetch implementations in tests. Normalize text, blocks and page results rather than leaking vendor-specific payloads to callers.

- [ ] **Step 4: Run OCR adapter tests**

Run: `npm test -- platformModels/ocr`
Expected: PASS.

---
### Task 6: Complete UI States and End-to-End Verification

**Files:**
- Modify: `C:\Users\cheng\lobsterai\src\renderer\features\enterpriseAccount\modelQuotaGate.ts`
- Modify: `C:\Users\cheng\lobsterai\src\renderer\features\enterpriseAccount\components\EnterpriseQuotaPrompt.tsx`
- Modify: `C:\Users\cheng\lobsterai\src\renderer\services\i18n.ts`
- Test: `C:\Users\cheng\lobsterai\src\renderer\features\enterpriseAccount\platformModelErrors.test.ts`

**Interfaces:**
- Capability errors distinguish `unconfigured`, `policy_denied`, `provider_disabled`, `client_incompatible` and `quota_exceeded`.
- Quota prompts use the blocked model capability in copy and request routing.

- [ ] **Step 1: Write failing error-state tests**

Assert unconfigured OCR does not show a quota prompt, policy denial does not offer an administrator quota request, and quota exhaustion identifies the capability accurately.

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- platformModelErrors`
Expected: FAIL because all errors are still classified as generic model/quota failures.

- [ ] **Step 3: Add capability-specific error classification and bilingual copy**

Keep existing quota-request behavior for quota failures only. Do not send users to quota requests for missing configuration or denied permission.

- [ ] **Step 4: Run complete desktop verification**

Run: `npm test -- platformModels enterpriseDecisionModel platformModelErrors`
Run: `npx tsc --noEmit`
Run: `npm run compile:electron`
Expected: PASS.

- [ ] **Step 5: Run the app against the local catalog server**

Run: `npm run electron:dev`

Verify chat, decision, ASR, TTS, independent OCR, vision OCR, image and video each select only their own capability. Verify enterprise decision settings are read-only, personal decision settings remain editable, missing OCR disables OCR only, and account switching does not leak resolved model configuration.

# Desktop Unified Media Tools Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expose backend-authorized `image-gen` and `media-gen` tools to the agent, remove per-session media model selection and client provider polling, and preserve historical media rendering.

**Architecture:** Add canonical tool-name helpers and a backend media capability client. Extract the current media callback runtime from `main.ts` into a focused desktop media module that creates/reads/cancels backend tasks. DSH tool descriptors are conditionally exposed from backend capabilities; history parsers accept old names for migration only.

**Tech Stack:** Electron main/preload, React/Redux renderer, DSH host tool bridge, Vitest, TypeScript.

**Spec:** `specs/features/media-generation-tools/2026-12-17-media-generation-tools-design.md`

## Global Constraints

- New model-visible tool names are exactly `image-gen` and `media-gen`.
- Legacy names `lobsterai_image_generate` and `lobsterai_video_generate` are history/migration aliases only.
- Provider API keys and upstream provider polling stay outside the desktop.
- Backend authorization is authoritative; hidden desktop tools are not a security boundary.
- Preserve local generated file persistence and historical image/video rendering.
- Do not modify DSH upstream or `vendor/dsh-runtime`; use adapter/host bundle code.
- Run `npx tsc --noEmit`, `npm run compile:electron`, targeted Vitest and ESLint for touched TypeScript files.

## Review Focus

- A denied user sees neither `image-gen` nor `media-gen`, but direct backend calls are independently rejected.
- A permitted user can omit `model`; server-selected model is used and no stale per-session preference overrides it.
- Account switching in the middle of a task never attaches the old task response to the new account.
- Historical messages containing old tool names still render as images/videos and keep file links.
- A task whose backend status is pending never causes the desktop to submit a second provider request.

---

### Task 1: Define Canonical and Legacy Tool Names

**Files:**
- Create: `C:\Users\cheng\lobsterai\src\shared\media\toolNames.ts`
- Test: `C:\Users\cheng\lobsterai\src\shared\media\toolNames.test.ts`
- Modify: `C:\Users\cheng\lobsterai\src\main\mediaGenerationPolicy.ts`
- Test: `C:\Users\cheng\lobsterai\src\main\mediaGenerationPolicy.test.ts`

**Interfaces:**
- `MediaToolName = { Image: 'image-gen', Video: 'media-gen' }`.
- `LegacyMediaToolName = { Image: 'lobsterai_image_generate', Video: 'lobsterai_video_generate' }`.
- `normalizeMediaToolName(value): 'image-gen' | 'media-gen' | null` accepts canonical and legacy names.
- `isLegacyMediaToolName(value): boolean`.

**Review Focus mapping:** A historical message with either old name must normalize to the right media tool.

- [ ] **Step 1: Write failing name and policy tests**

Assert canonical names serialize exactly, both legacy names normalize, unknown names return null, and the media gate exposes the new tool constants.

- [ ] **Step 2: Run and verify failure**

Run: `npx vitest run src/shared/media/toolNames.test.ts src/main/mediaGenerationPolicy.test.ts`
Expected: FAIL because the shared name module does not exist and policy still returns old names.

- [ ] **Step 3: Implement name helpers and update policy constants**

Use one source of truth for new and legacy names. Keep policy behavior otherwise unchanged until later tasks replace its local selection gate.

- [ ] **Step 4: Re-run the tests**

Run: `npx vitest run src/shared/media/toolNames.test.ts src/main/mediaGenerationPolicy.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/shared/media/toolNames.ts src/shared/media/toolNames.test.ts src/main/mediaGenerationPolicy.ts src/main/mediaGenerationPolicy.test.ts
git commit -m "refactor(media): define unified media tool names"
```

### Task 2: Fetch Backend Media Capabilities

**Files:**
- Create: `C:\Users\cheng\lobsterai\src\main\libs\mediaGeneration\mediaCapabilities.ts`
- Test: `C:\Users\cheng\lobsterai\src\main\libs\mediaGeneration\mediaCapabilities.test.ts`
- Modify: `C:\Users\cheng\lobsterai\src\main\libs\dsh\dshMediaGenerationTool.ts`
- Test: `C:\Users\cheng\lobsterai\src\main\libs\dsh\dshMediaGenerationTool.test.ts`

**Interfaces:**
- `MediaCapabilities` contains `image` and `video`: `{ available: boolean; defaultModelId?: string; models: MediaModelSummary[] }`.
- `resolveMediaCapabilities(authSnapshot, fetchWithAuth)` caches only by current account generation and fails closed.
- `createDshMediaGenerationProvider` receives a capability resolver and returns only authorized descriptors.

**Review Focus mapping:** A denied user must not receive a descriptor; account changes must invalidate cached capability state.

- [ ] **Step 1: Write failing capability and descriptor tests**

Assert image-only, video-only, both, and neither configurations list the correct descriptors. Assert account generation change drops old cached results and fetch failure fails closed.

- [ ] **Step 2: Run and verify failure**

Run: `npx vitest run src/main/libs/mediaGeneration/mediaCapabilities.test.ts src/main/libs/dsh/dshMediaGenerationTool.test.ts`
Expected: FAIL because capability resolution and conditional descriptors are missing.

- [ ] **Step 3: Implement capability fetching and descriptor filtering**

Fetch `/api/media/capabilities` with the existing authenticated fetch client. Keep model lists account-scoped and do not read local media preferences.

- [ ] **Step 4: Re-run the tests**

Run: `npx vitest run src/main/libs/mediaGeneration/mediaCapabilities.test.ts src/main/libs/dsh/dshMediaGenerationTool.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/main/libs/mediaGeneration src/main/libs/dsh/dshMediaGenerationTool.ts src/main/libs/dsh/dshMediaGenerationTool.test.ts
git commit -m "feat(media): gate DSH tools by backend capabilities"
```

### Task 3: Extract the Desktop Media Runtime from `main.ts`

**Files:**
- Create: `C:\Users\cheng\lobsterai\src\main\libs\mediaGeneration\desktopMediaRuntime.ts`
- Create: `C:\Users\cheng\lobsterai\src\main\libs\mediaGeneration\desktopMediaRuntime.test.ts`
- Modify: `C:\Users\cheng\lobsterai\src\main\main.ts`

**Interfaces:**
- Runtime preserves current callback contract: `executeMediaTool(request) -> MediaGenerationResponse`.
- Runtime owns prompt/reference normalization, task submission, status/cancel, result download, local persistence and confirmation hooks.
- `main.ts` constructs and injects store/auth/path/notification dependencies, then calls the runtime; it no longer contains provider task polling branches.

**Extraction proposal (for approval with this plan):**

- Responsibility moved: media tool execution, account checks, task tracking, status/cancel, result persistence and task polling.
- New module boundary: `desktopMediaRuntime.ts` exposes creation/execution plus injectable dependencies; provider HTTP logic stays in this module.
- Types moved or referenced: `MediaGenerationRequest/Response`, account scope, persisted generated-asset helpers, confirmation callbacks and task store types.
- Migration steps: add the new module, delegate the existing handler to it without behavior change, then replace provider calls with backend task calls in Task 4.
- Must-not-change behavior: local file saving, caller account isolation, image edit/watermark flows, confirmations, artifact metadata and session ownership.

- [ ] **Step 1: Write failing extraction tests**

Move representative handler tests or add module tests proving session ownership, account generation checks, task tracking, image edit hooks, confirmation hooks and injected result persistence.

- [ ] **Step 2: Run and verify failure**

Run: `npx vitest run src/main/libs/mediaGeneration/desktopMediaRuntime.test.ts`
Expected: FAIL because the module does not exist.

- [ ] **Step 3: Extract with no behavior change**

Move the media callback body out of `main.ts`, inject dependencies, and make `main.ts` a thin adapter. Keep old provider calls temporarily so this task can be verified independently.

- [ ] **Step 4: Re-run existing + new tests**

Run: `npx vitest run src/main/libs/mediaGeneration/desktopMediaRuntime.test.ts src/main/libs/mediaConfirmationBridge.test.ts src/main/mediaGenerationPolicy.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/main/main.ts src/main/libs/mediaGeneration/desktopMediaRuntime.ts src/main/libs/mediaGeneration/desktopMediaRuntime.test.ts
git commit -m "refactor(media): extract desktop media runtime"
```

### Task 4: Route Desktop Tools Through Backend Tasks

**Files:**
- Modify: `C:\Users\cheng\lobsterai\src\main\libs\mediaGeneration\desktopMediaRuntime.ts`
- Modify: `C:\Users\cheng\lobsterai\src\main\libs\mediaGeneration\desktopMediaRuntime.test.ts`
- Modify: `C:\Users\cheng\lobsterai\src\main\libs\dsh\dshMediaGenerationTool.ts`
- Test: `C:\Users\cheng\lobsterai\src\main\libs\dsh\dshMediaGenerationTool.test.ts`

**Interfaces:**
- `image-gen` calls `POST /api/media/images/generate` with `Idempotency-Key`.
- `media-gen` calls `POST /api/media/videos/generate` with `Idempotency-Key`.
- `status` calls backend task status and optional bounded `waitMs`; it never calls a provider URL.
- `cancel` calls backend cancel for video tasks.
- Local tool inputs no longer require `resolveMediaSelectionForSession`; `model` is optional and forwarded only when explicitly supplied.

**Review Focus mapping:** Pending backend state must return without creating a second generation request; account switch must reject stale responses.

- [ ] **Step 1: Write failing runtime tests**

Assert correct endpoint, body, idempotency header reuse, omitted model, explicit model, backend status waiting, cancel, result asset download and no direct provider polling.

- [ ] **Step 2: Run and verify failure**

Run: `npx vitest run src/main/libs/mediaGeneration/desktopMediaRuntime.test.ts src/main/libs/dsh/dshMediaGenerationTool.test.ts`
Expected: FAIL because the runtime still calls old endpoints/provider paths.

- [ ] **Step 3: Replace provider lifecycle with backend task client**

Use backend task state as the only source of truth. Keep bounded client waiting only against the backend status endpoint; remove local supplier polling schedules and media-selection gates.

- [ ] **Step 4: Re-run the tests**

Run: `npx vitest run src/main/libs/mediaGeneration/desktopMediaRuntime.test.ts src/main/libs/dsh/dshMediaGenerationTool.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/main/libs/mediaGeneration src/main/libs/dsh/dshMediaGenerationTool.ts src/main/libs/dsh/dshMediaGenerationTool.test.ts
git commit -m "feat(media): execute media tools through backend tasks"
```

### Task 5: Update Agent Instructions and Host Helpers to New Names

**Files:**
- Modify: `C:\Users\cheng\lobsterai\src\main\libs\agentEngine\mediaGenerationTurnInstruction.ts`
- Modify: `C:\Users\cheng\lobsterai\src\main\libs\agentEngine\mediaGenerationTurnInstruction.test.ts`
- Modify: `C:\Users\cheng\lobsterai\src\shared\pptCreation\cover.ts`
- Modify: `C:\Users\cheng\lobsterai\src\shared\imageEditing\prompts.ts`
- Modify: `C:\Users\cheng\lobsterai\dsh-bundles\lobsterai-host\plugins` only if a host prompt or tool-name guard contains old names.

**Review Focus mapping:** The model must see only new names in active instructions.

- [ ] **Step 1: Write or update failing prompt tests**

Assert generated instructions contain `image-gen` and `media-gen`, do not advertise legacy names, and still state that unavailable tools must not be called.

- [ ] **Step 2: Run and verify failure**

Run: `npx vitest run src/main/libs/agentEngine/mediaGenerationTurnInstruction.test.ts`
Expected: FAIL because active prompts still contain old names.

- [ ] **Step 3: Update active instructions and templates**

Use `MediaToolName` constants or shared name imports. Do not alter behavior unrelated to naming and capability availability.

- [ ] **Step 4: Re-run the tests**

Run: `npx vitest run src/main/libs/agentEngine/mediaGenerationTurnInstruction.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/main/libs/agentEngine/mediaGenerationTurnInstruction.ts src/main/libs/agentEngine/mediaGenerationTurnInstruction.test.ts src/shared/pptCreation/cover.ts src/shared/imageEditing/prompts.ts
git commit -m "refactor(media): use image-gen and media-gen names"
```

### Task 6: Remove Renderer Media Model Selection UI

**Files:**
- Modify: `C:\Users\cheng\lobsterai\src\renderer\components\cowork\CoworkPromptInput.tsx`
- Modify: `C:\Users\cheng\lobsterai\src\renderer\components\cowork\CoworkPromptInput.homeLayout.test.ts`
- Modify: `C:\Users\cheng\lobsterai\src\renderer\components\cowork\CoworkSessionDetail.tsx`
- Delete or stop using: media selection picker, custom media model pill and selection/default-policy wiring under `src/renderer/components/cowork/*` once no consumers remain.
- Test: `C:\Users\cheng\lobsterai\src\renderer\components\cowork\CoworkPromptInput.homeLayout.test.ts`

**Interfaces:**
- No `MediaModelPicker`, custom-media-model badge or user media model preference is rendered in the composer.
- Existing attachment previews, image editing entry points and history rendering remain.
- Legacy media preference storage is ignored, not destructively deleted.

**Review Focus mapping:** Existing old preference records must not override or block a server-authorized tool.

- [ ] **Step 1: Write failing UI structure tests**

Assert the rendered composer contains no media model picker, custom media model badge or media default-mode controls, while retaining attachments and ordinary model selector.

- [ ] **Step 2: Run and verify failure**

Run: `npx vitest run src/renderer/components/cowork/CoworkPromptInput.homeLayout.test.ts`
Expected: FAIL because selection UI and state are still rendered.

- [ ] **Step 3: Remove selection wiring**

Stop reading/resolving media selection in prompt and session components, remove unused props/hooks/badges and retain legacy preference migration utilities only where they are needed by upgrade compatibility.

- [ ] **Step 4: Run renderer checks**

Run: `npx vitest run src/renderer/components/cowork/CoworkPromptInput.homeLayout.test.ts src/renderer/components/cowork/mediaOverrideBadge.test.ts && npx tsc --noEmit`
Expected: PASS and no TypeScript errors.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/components/cowork src/renderer/store/slices/coworkSlice.ts
git commit -m "refactor(media): remove per-session model selection"
```

### Task 7: Preserve Historical Tool Rendering and Artifact Detection

**Files:**
- Modify: `C:\Users\cheng\lobsterai\src\renderer\store\slices\coworkSlice.ts`
- Modify: `C:\Users\cheng\lobsterai\src\renderer\components\cowork\messageDisplayUtils.ts`
- Modify: `C:\Users\cheng\lobsterai\src\renderer\components\cowork\mediaTaskPresentation.ts`
- Modify: `C:\Users\cheng\lobsterai\src\renderer\services\artifactParser.ts`
- Modify: `C:\Users\cheng\lobsterai\src\renderer\components\artifacts\inlineVideoLayout.ts`
- Update tests beside each file.

**Review Focus mapping:** Old saved sessions and new sessions must both display media steps and artifacts.

- [ ] **Step 1: Add failing mixed-name tests**

Test both canonical names and both legacy names across activity classification, task polling presentation, artifact parsing and inline video layout.

- [ ] **Step 2: Run and verify failure**

Run: `npx vitest run src/renderer/components/cowork/messageDisplayUtils.test.ts src/renderer/components/cowork/mediaTaskPresentation.test.ts src/renderer/services/artifactParser.test.ts`
Expected: FAIL where code only recognizes canonical or only legacy names.

- [ ] **Step 3: Route every classification through `normalizeMediaToolName`**

Use canonical names for new records and normalize both forms when reading persisted messages. Keep existing file/video layouts unchanged.

- [ ] **Step 4: Re-run the tests**

Run: `npx vitest run src/renderer/components/cowork/messageDisplayUtils.test.ts src/renderer/components/cowork/mediaTaskPresentation.test.ts src/renderer/services/artifactParser.test.ts src/renderer/components/artifacts/inlineVideoLayout.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/renderer/store/slices/coworkSlice.ts src/renderer/components/cowork/messageDisplayUtils.ts src/renderer/components/cowork/mediaTaskPresentation.ts src/renderer/services/artifactParser.ts src/renderer/components/artifacts/inlineVideoLayout.ts
git commit -m "feat(media): render canonical and legacy media tools"
```

### Task 8: End-to-End Verification and Rollout Guard

**Files:**
- Modify: `C:\Users\cheng\lobsterai\src\main\libs\mediaGeneration\mediaCapabilities.ts` if a feature flag or capability header is needed.
- Modify: `C:\Users\cheng\lobsterai\specs\features\media-generation-tools\2026-12-17-media-generation-tools-design.md` only if implementation reveals a contract correction.
- Test: `C:\Users\cheng\lobsterai\src\main\libs\mediaGeneration\mediaGenerationE2e.test.ts`

- [ ] **Step 1: Write the failing end-to-end desktop test**

Using a mock backend, verify capability discovery, `image-gen` and `media-gen` descriptor listing, omitted model, task creation with idempotency, status wait, cancel, result download/local persistence and account-switch rejection.

- [ ] **Step 2: Run and verify failure**

Run: `npx vitest run src/main/libs/mediaGeneration/mediaGenerationE2e.test.ts`
Expected: FAIL until capability and backend runtime pieces are connected.

- [ ] **Step 3: Wire the feature flag and final account lifecycle**

Prefer backend capability negotiation so an old backend that lacks capabilities fails closed. Do not expose legacy names in new descriptors.

- [ ] **Step 4: Run all desktop gates**

Run: `npx tsc --noEmit && npm run compile:electron && npx vitest run src/main/libs/mediaGeneration src/main/libs/dsh/dshMediaGenerationTool.test.ts src/main/mediaGenerationPolicy.test.ts src/renderer/components/cowork/messageDisplayUtils.test.ts src/renderer/components/cowork/mediaTaskPresentation.test.ts src/renderer/services/artifactParser.test.ts src/renderer/components/cowork/CoworkPromptInput.homeLayout.test.ts && npm run build`
Expected: all commands exit 0.

- [ ] **Step 5: Run touched-file ESLint**

Run the repository CI ESLint command with `--max-warnings 0 --no-warn-ignored` on every touched TS/TSX file.
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add src specs/features/media-generation-tools
git commit -m "feat(media): unify desktop generation tools"
```

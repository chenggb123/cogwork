# Platform Model Catalog Server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add one capability-aware platform model catalog over the existing chat, speech and media tables, with independent defaults, unified permissions, consumption metadata, and new decision and OCR capabilities.

**Architecture:** Create a common `platform_models` catalog entry per managed model and keep protocol-specific details in type adapters. Existing `models`, `speech_models` and `media_models` remain the detail stores through `source_kind/source_id`; new decision and OCR detail tables are added. Default resolution, access and client catalog delivery operate only on the unified entry.

**Tech Stack:** Fastify, TypeScript, PostgreSQL/pg-mem SQL migrations, Vitest.

**Spec:** `C:\Users\cheng\lobsterai\specs\features\platform-model-catalog\2026-12-17-platform-model-catalog-design.md`

## Global Constraints

- New migrations start at the next unused number after `113_media_model_access.sql`; never edit a published migration.
- `cogwork-server` is not currently a Git repository; do not run commit or reset commands there.
- Provider keys are write-only and must never enter catalog responses, audit details or logs.
- All existing language, speech and media routes must keep working through compatibility until the final cutover task.
- Do not silently fall back across model capabilities.
- Only enabled, authorized, provider-enabled and client-compatible models may resolve as defaults.
- No forced test requirement may prevent saving an otherwise valid non-default model.

## Review Focus

- A legacy model duplicated by migration must not create two catalog entries or two permission decisions.
- A disabled provider must invalidate every capability using it without deleting the model.
- Deleting a vision chat model used by an OCR adapter must fail before deleting either record.
- Existing default rules must keep selecting the same chat model after the catalog cutover.
- A member without direct access to a backing vision model must still be able to use an independently authorized OCR entry.

---

### Task 1: Add the Unified Catalog Schema

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\db\migrations\114_platform_model_catalog.sql`
- Create: `C:\Users\cheng\cogwork-server\src\platformModels\types.ts`
- Test: `C:\Users\cheng\cogwork-server\test\platform-model-catalog-schema.test.ts`

**Interfaces:**
- Produces `PlatformModelType = 'chat' | 'decision' | 'asr' | 'tts' | 'ocr' | 'image' | 'video'`.
- Produces `PlatformModelSourceKind = 'model' | 'speech_model' | 'media_model' | 'decision_model' | 'ocr_model'`.
- `platform_models` contains `id`, `org_id`, `provider_id`, `model_type`, `source_kind`, `source_id`, `model_key`, `display_name`, `description`, `enabled`, `sort_order`, `applicable_clients` and timestamps.
- Adds `platform_model_default_rules`, `platform_model_rates`, `platform_decision_models` and `platform_ocr_models`.

- [ ] **Step 1: Write the failing migration test**

```ts
test('creates one catalog identity per organization, model type and source', async () => {
  await runPlatformCatalogMigration(current.db);
  const columns = await current.db.query(
    `select column_name from information_schema.columns
     where table_name = 'platform_models'`,
  );
  expect(columns.map(row => row.column_name)).toEqual(expect.arrayContaining([
    'model_type', 'source_kind', 'source_id', 'provider_id', 'applicable_clients',
  ]));
  await expect(insertDuplicateCatalogIdentity(current.db, current.orgId)).rejects.toThrow();
});
```

- [ ] **Step 2: Run the test and verify it fails**

Run: `npm test -- platform-model-catalog-schema`
Expected: FAIL because migration 114 and catalog tables do not exist.

- [ ] **Step 3: Implement migration 114 and domain constants**

Add uniqueness on `(org_id, model_type, source_kind, source_id)` and `(org_id, model_type, model_key)`. Keep capability check constraints explicit. Use `provider_override` only where the adapter permits an endpoint override. Do not copy vendor secrets into catalog tables.

- [ ] **Step 4: Run the migration test**

Run: `npm test -- platform-model-catalog-schema`
Expected: PASS.

---
### Task 2: Add Catalog Projectors for Existing Models

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\platformModels\catalog.ts`
- Create: `C:\Users\cheng\cogwork-server\src\platformModels\projectors.ts`
- Test: `C:\Users\cheng\cogwork-server\test\platform-model-projectors.test.ts`

**Interfaces:**
- Produces `syncPlatformModelCatalog(db, orgId): Promise<CatalogSyncResult>`.
- Produces `listPlatformModels(db, orgId, filter): Promise<PlatformModelView[]>`.
- Language rows project from `models`, ASR/TTS from `speech_models`, image/video from `media_models`, decision from `platform_decision_models`, OCR from `platform_ocr_models`.

- [ ] **Step 1: Write failing projector tests**

Assert that one row of each existing table creates exactly one catalog entry, running sync twice is idempotent, provider changes are reflected, and missing provider rows remain selectable for repair without deleting the catalog item.

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- platform-model-projectors`
Expected: FAIL because catalog projectors do not exist.

- [ ] **Step 3: Implement idempotent projectors**

Use `insert ... on conflict ... do update` keyed by source identity. Project capability summaries without exposing provider credentials. Keep source rows authoritative for type-specific fields until the corresponding CRUD adapter is migrated.

- [ ] **Step 4: Run projector tests**

Run: `npm test -- platform-model-projectors`
Expected: PASS.

---
### Task 3: Implement the Capability Adapter Registry

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\platformModels\adapters\registry.ts`
- Create: `C:\Users\cheng\cogwork-server\src\platformModels\adapters\chat.ts`
- Create: `C:\Users\cheng\cogwork-server\src\platformModels\adapters\speech.ts`
- Create: `C:\Users\cheng\cogwork-server\src\platformModels\adapters\media.ts`
- Test: `C:\Users\cheng\cogwork-server\test\platform-model-adapters.test.ts`

**Interfaces:**
- Produces `PlatformModelAdapter` with `type`, `protocols`, `validate(input)`, `test(connection)`, `resolveExecutionConfig(model)` and `consumptionUnit`.
- Registry lookup by `modelType` returns exactly one adapter; unknown protocol returns a structured validation failure.

- [ ] **Step 1: Write failing adapter tests**

Assert each existing capability is registered, a media protocol cannot be saved on a chat model, asr and tts are separate adapters despite sharing a UI group, and execution config never returns a provider key.

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- platform-model-adapters`
Expected: FAIL because the registry does not exist.

- [ ] **Step 3: Implement adapter interfaces and existing-type wrappers**

Reuse current validation functions where possible. Keep network testing injectable through a `fetchImpl` dependency so tests do not call vendors.

- [ ] **Step 4: Run adapter tests**

Run: `npm test -- platform-model-adapters`
Expected: PASS.

---
### Task 4: Implement Independent Default Resolution

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\platformModels\defaults.ts`
- Test: `C:\Users\cheng\cogwork-server\test\platform-model-defaults.test.ts`

**Interfaces:**
- Produces `resolvePlatformModelDefault(db, input): Promise<PlatformDefaultResolution>`.
- Input includes `orgId`, `memberId`, `modelType` and `client`.
- Result is either `{ configured: true, model }` or `{ configured: false, reason }`.

- [ ] **Step 1: Write failing resolution tests**

```ts
test('resolves member, department and organization defaults independently by capability', async () => {
  const resolution = await resolvePlatformModelDefault(current.db, {
    orgId: current.orgId, memberId: current.memberId, modelType: 'ocr', client: 'desktop',
  });
  expect(resolution).toMatchObject({ configured: true, model: { modelType: 'ocr' } });
});

test('does not fall back from missing OCR to a chat model', async () => {
  expect(await resolvePlatformModelDefault(emptyOcrDb, ocrInput)).toMatchObject({
    configured: false,
  });
});
```

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- platform-model-defaults`
Expected: FAIL because default resolution does not exist.

- [ ] **Step 3: Implement priority resolution and validity filtering**

Resolve enabled rules by priority, created-at and ID. Reject candidates whose model, provider, client or member access is invalid. Walk to the next valid rule; return unconfigured when none remain.

- [ ] **Step 4: Run default tests**

Run: `npm test -- platform-model-defaults`
Expected: PASS.

---
### Task 5: Add Decision and OCR Capabilities

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\platformModels\adapters\decision.ts`
- Create: `C:\Users\cheng\cogwork-server\src\platformModels\adapters\ocr.ts`
- Test: `C:\Users\cheng\cogwork-server\test\platform-model-decision-ocr.test.ts`

**Interfaces:**
- Decision adapter accepts `systemone` protocol and validates model ID, optional endpoint override and output capabilities.
- OCR adapter accepts `ocr-http` and `vision-chat` adapter kinds.
- A `vision-chat` OCR entry stores `backingModelId`; deleting that backing model is blocked while referenced.

- [ ] **Step 1: Write failing tests**

Assert System One config validates, OCR accepts both adapter kinds, OCR vision refs must belong to the same organization, deleting a referenced chat model is blocked, and the OCR response exposes capabilities without provider secrets.

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- platform-model-decision-ocr`
Expected: FAIL because neither adapter exists.

- [ ] **Step 3: Implement both adapters and reference validation**

Keep OCR-specific permission identity on the OCR catalog entry. Its execution config may resolve the backing chat model’s provider and model key, but access evaluation does not reuse the backing model’s chat access policy.

- [ ] **Step 4: Run decision and OCR tests**

Run: `npm test -- platform-model-decision-ocr`
Expected: PASS.

---
### Task 6: Unify Permissions and Consumption

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\platformModels\access.ts`
- Create: `C:\Users\cheng\cogwork-server\src\platformModels\rates.ts`
- Create: `C:\Users\cheng\cogwork-server\src\db\migrations\115_platform_model_access.sql`
- Modify: `C:\Users\cheng\cogwork-server\src\access\resourceAccess.ts`
- Test: `C:\Users\cheng\cogwork-server\test\platform-model-access-rates.test.ts`

**Interfaces:**
- Resource kind `platform_model` replaces new writes to `model` and `media_model`.
- Compatibility aliases map old `model` and `media_model` to the same catalog entry.
- `platform_model_rates` records one administrator-facing rate plus a validated base unit and version.

- [ ] **Step 1: Write failing permission and rate tests**

Assert an old media visibility restriction is preserved when its catalog entry is queried as `platform_model`, an OCR vision entry is allowed independently of its backing chat entry, and editing a rate does not mutate historical snapshots.

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- platform-model-access-rates`
Expected: FAIL because platform-model access and rate modules do not exist.

- [ ] **Step 3: Implement unified resource access and rates**

Map source kinds to the new kind without rewriting historical rows in place. New policy writes use `platform_model`; compatibility reads translate old kinds. Validate consumption unit by capability adapter.

- [ ] **Step 4: Run access and rate tests**

Run: `npm test -- platform-model-access-rates`
Expected: PASS.

---
### Task 7: Add Unified Admin and Client APIs

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\routes\adminPlatformModels.ts`
- Create: `C:\Users\cheng\cogwork-server\src\routes\platformModels.ts`
- Modify: `C:\Users\cheng\cogwork-server\src\app.ts`
- Test: `C:\Users\cheng\cogwork-server\test\admin-platform-models.test.ts`
- Test: `C:\Users\cheng\cogwork-server\test\platform-models-client.test.ts`

**Interfaces:**
- Admin GET `/admin/api/platform-models` returns capability metadata, models, providers, defaults, rates and counts.
- Admin POST/PATCH/DELETE handle entries through adapter validation; PUT handles defaults and rates.
- Client GET `/api/platform-models/catalog` groups deployable models and effective defaults by capability.

- [ ] **Step 1: Write failing route tests**

Assert capability validation, secret redaction, client compatibility filtering, independent defaults, no cross-capability fallback, and blocked deletion of referenced models.

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- admin-platform-models platform-models-client`
Expected: FAIL because the unified routes are not registered.

- [ ] **Step 3: Implement thin routes over catalog, adapters and default services**

Routes must not duplicate capability logic. Preserve permission checks: models.read/write for administration, current member authentication for client catalog, resource_policy for access writes.

- [ ] **Step 4: Run both route suites**

Run: `npm test -- admin-platform-models platform-models-client`
Expected: PASS.

---
### Task 8: Add Compatibility and Rollout Verification

**Files:**
- Modify: `C:\Users\cheng\cogwork-server\src\routes\media.ts`
- Modify: `C:\Users\cheng\cogwork-server\src\routes\adminSpeechModels.ts`
- Modify: `C:\Users\cheng\cogwork-server\src\routes\adminGovernance.ts`
- Test: `C:\Users\cheng\cogwork-server\test\platform-model-compatibility.test.ts`

**Interfaces:**
- Existing language, speech and media endpoints continue returning their current shapes.
- Catalog sync is triggered after source table writes until compatibility endpoints retire.

- [ ] **Step 1: Write failing compatibility tests**

Assert a model created through each existing admin endpoint appears in the unified catalog, a legacy permission query sees migrated entries, and each existing client endpoint returns the same model IDs as before.

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- platform-model-compatibility`
Expected: FAIL until source writes synchronize catalog entries.

- [ ] **Step 3: Wire catalog synchronization into existing write paths**

Do not change legacy response shapes. Add catalog entries after successful source writes and translate `model`/`media_model` aliases on reads.

- [ ] **Step 4: Run compatibility tests and full verification**

Run: `npm test -- platform-model`
Run: `npm run typecheck`
Expected: PASS. Existing model, speech, media and resource-access suites must remain green.

# Media Model Governance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add backend-managed image and video model catalogs with model-equivalent enterprise, department and member access policies.

**Architecture:** Add an isolated `media_models` table and a `media_model` resource-access kind. Reuse the existing Models admin page with image/video tabs and expose only authorized, enabled, client-applicable models through the existing media model endpoints.

**Tech Stack:** Fastify, PostgreSQL/pg-mem SQL migrations, Vitest, React 19, TanStack Query, Vite.

**Spec:** `specs/features/media-generation-tools/2026-12-17-media-generation-tools-design.md`

## Global Constraints

- Do not add media rows to the existing `models` table.
- Do not change chat model routing, default rules, or DSH upstream code.
- All new migrations are new numbered files; never edit a published migration.
- Backend validation requires `npm run typecheck` and `npm test`.
- Admin UI requires `npm run admin:typecheck` and `npm run admin:build`.
- Provider credentials are never returned by admin or member APIs.

## Review Focus

- A restricted model must disappear immediately when the current member is outside every allowed department/member scope.
- A default model that is disabled, denied to the member, or not applicable to the current client must never be returned as the member default.
- Deleting or disabling the organization default must leave a deterministic fallback or no default, never a dangling default ID.
- Duplicate `modelKey` checks are scoped by organization and media type.
- Admin writes must not be able to attach a provider from another organization.

---

### Task 1: Add the `media_models` Schema and Domain Module

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\db\migrations\112_media_models.sql`
- Create: `C:\Users\cheng\cogwork-server\src\media\models.ts`
- Test: `C:\Users\cheng\cogwork-server\test\media-models.test.ts`

**Interfaces:**
- Produces `MediaType = { Image: 'image', Video: 'video' }`.
- Produces `MediaModelRow`, `MediaModelSummary`, `readMediaModelRow(row)`, `toPublicMediaModel(row)`, and `isMediaModelProtocol(value)`.
- `media_models` has a unique constraint on `(org_id, media_type, model_key)` and a partial unique index guaranteeing at most one enabled default per `(org_id, media_type)`.

- [ ] **Step 1: Write failing schema/domain tests**

Verify `image` and `video` may reuse the same `model_key`, duplicate keys within one media type fail, a second enabled default fails, and public serialization omits provider secrets.

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- media-models`
Expected: FAIL because the table and module do not exist.

- [ ] **Step 3: Implement the migration and domain parsing**

Include fields from the design: provider, media type, model key, display metadata, enabled/default/sort, applicable clients, protocol, metadata, timeout, max poll attempts and timestamps. Keep protocol validation in the domain module, not route handlers.

- [ ] **Step 4: Re-run the tests**

Run: `npm test -- media-models`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/db/migrations/112_media_models.sql src/media/models.ts test/media-models.test.ts
git commit -m "feat(media): add media model catalog"
```

### Task 2: Extend Resource Access to `media_model`

**Files:**
- Modify: `C:\Users\cheng\cogwork-server\src\access\resourceAccess.ts`
- Create: `C:\Users\cheng\cogwork-server\src\db\migrations\113_media_model_access.sql`
- Modify: `C:\Users\cheng\cogwork-server\web\admin\src\features\access\api.ts`
- Modify: `C:\Users\cheng\cogwork-server\web\admin\src\features\access\ResourceAccessManager.tsx`
- Modify: `C:\Users\cheng\cogwork-server\web\admin\src\features\access\queryCsv.ts`
- Modify: `C:\Users\cheng\cogwork-server\web\admin\src\features\access\accessQueryHistoryCsv.ts`
- Test: `C:\Users\cheng\cogwork-server\test\resource-access-media-model.test.ts`

**Interfaces:**
- Produces `ResourceAccessKind.MediaModel = 'media_model'`.
- `resourceTableForKind(ResourceAccessKind.MediaModel)` returns `'media_models'`.
- `normalizeResourceAccessKind('media_models' | 'media_model')` returns `ResourceAccessKind.MediaModel`.

- [ ] **Step 1: Write the failing resource-access test**

Assert that `normalizeResourceAccessKind('media_models') === 'media_model'`, `resourceTableForKind('media_model') === 'media_models'`, and an allow policy restricted to one department admits that member while denying a member in another department using the existing in-memory DB fixture and media table created in Task 1.

- [ ] **Step 2: Run the test and verify it fails**

Run: `npm test -- resource-access-media-model`
Expected: FAIL because `media_model` is not a supported access kind.

- [ ] **Step 3: Add the migration and TypeScript kind**

The migration replaces the three `check (resource_kind in (...))` constraints on `resource_visibility_rules`, `resource_access_policies`, and `resource_visibility_modes` with the same list plus `media_model`. Add the alias, table mapping, and admin labels for `media_model`.

- [ ] **Step 4: Re-run the test**

Run: `npm test -- resource-access-media-model`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/access/resourceAccess.ts src/db/migrations/113_media_model_access.sql web/admin/src/features/access test/resource-access-media-model.test.ts
git commit -m "feat(access): add media model resource kind"
```

### Task 3: Implement Admin Media Model CRUD

**Files:**
- Create: `C:\Users\cheng\cogwork-server\src\routes\adminMediaModels.ts`
- Modify: `C:\Users\cheng\cogwork-server\src\app.ts`
- Test: `C:\Users\cheng\cogwork-server\test\admin-media-models.test.ts`

**Interfaces:**
- `GET /admin/api/governance/media-models` returns providers and all media models with visibility summaries.
- `POST /admin/api/media-models`, `PATCH /admin/api/media-models/:id`, `DELETE /admin/api/media-models/:id`.
- `POST /admin/api/media-models/:id/default` selects a default within the same media type.
- Every mutation writes an audit event.

- [ ] **Step 1: Write failing admin route tests**

Create one image and one video model, reject cross-organization provider IDs, reject unsupported protocols, verify default switching is scoped by media type, verify disabling the default clears the flag, and verify secrets never appear in responses.

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- admin-media-models`
Expected: FAIL with 404 because the routes are not registered.

- [ ] **Step 3: Implement the routes**

Reuse admin permission checks and audit helpers from `adminApi.ts`. Validate provider ownership, media type, protocol, client list, numeric limits and default selection in one request without partial writes.

- [ ] **Step 4: Re-run the tests**

Run: `npm test -- admin-media-models`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/routes/adminMediaModels.ts src/app.ts test/admin-media-models.test.ts
git commit -m "feat(admin): manage image and video models"
```

### Task 4: Filter Media Model Listings by Access

**Files:**
- Modify: `C:\Users\cheng\cogwork-server\src\routes\media.ts`
- Test: `C:\Users\cheng\cogwork-server\test\media-model-access.test.ts`

**Interfaces:**
- `GET /api/media/images/models` and `/api/media/videos/models` authenticate the member and return only enabled, client-applicable models whose `media_model` decision is allowed.
- Response entries match the desktop `MediaModel` fields required by the current media tools.

- [ ] **Step 1: Write failing access tests**

Seed allowed and denied models at organization, department and member scopes. Assert lists are type-specific, filtered by client, hide disabled models, and never leak another organization's models.

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- media-model-access`
Expected: FAIL because both endpoints currently return an empty list.

- [ ] **Step 3: Implement filtered listing**

Read enabled rows for `member.org_id` and media type, resolve `media_model` access in one call, apply `modelIsAvailableToClient`, sort defaults first then `sort_order`, and serialize public model metadata.

- [ ] **Step 4: Re-run the tests**

Run: `npm test -- media-model-access`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/routes/media.ts test/media-model-access.test.ts
git commit -m "feat(media): filter model listings by access"
```

### Task 5: Add Image and Video Model Tabs to Admin

**Files:**
- Create: `C:\Users\cheng\cogwork-server\web\admin\src\features\models\MediaModelsPanel.tsx`
- Create: `C:\Users\cheng\cogwork-server\web\admin\src\features\models\MediaModelEditor.tsx`
- Create: `C:\Users\cheng\cogwork-server\web\admin\src\features\models\mediaModelsApi.ts`
- Modify: `C:\Users\cheng\cogwork-server\web\admin\src\features\models\ModelsPage.tsx`
- Modify: `C:\Users\cheng\cogwork-server\web\admin\src\features\models\viewModel.ts`
- Test: `C:\Users\cheng\cogwork-server\web\admin\src\features\models\mediaModelsViewModel.test.ts`

**Interfaces:**
- `ModelTab` accepts `image` and `video`.
- The page exposes `图片模型` and `视频模型` tabs while retaining providers, text models, ASR and TTS.
- Model rows can open the existing resource-access dialog with resource kind `media_model`.

- [ ] **Step 1: Write failing view-model tests**

Assert tab validation accepts `image`/`video`, protocol choices include `aliyun-bailian`, `volcengine-ark`, `minimax`, and `generic-http`, and the editor payload preserves protocol/meta/pricing without exposing credential fields.

- [ ] **Step 2: Run the tests and verify they fail**

Run: `npm test -- mediaModelsViewModel`
Expected: FAIL because the tabs, panel and API module do not exist.

- [ ] **Step 3: Implement the admin UI**

Build list, create/edit, enable/default/sort, visibility and delete flows using existing Model page controls and confirmation dialogs. Do not duplicate the access dialog: pass `media_model` into the shared resource-access component.

- [ ] **Step 4: Run frontend checks**

Run: `npm run admin:typecheck && npm test -- mediaModelsViewModel && npm run admin:build`
Expected: all commands exit 0.

- [ ] **Step 5: Commit**

```bash
git add web/admin/src/features/models
git commit -m "feat(admin): add media model management tabs"
```

### Task 6: Backend Regression and Documentation Check

**Files:**
- Modify: `C:\Users\cheng\cogwork-server\README.md` only if API/addressing documentation needs the new admin routes.

- [ ] **Step 1: Run the full backend gates**

Run: `npm run typecheck && npm test && npm run admin:build`
Expected: all commands exit 0.

- [ ] **Step 2: Inspect the diff**

Confirm no edits to existing migrations, no changes to `models` chat queries, no provider secrets in responses, and no unrelated generated files.

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs(server): document media model governance"
```

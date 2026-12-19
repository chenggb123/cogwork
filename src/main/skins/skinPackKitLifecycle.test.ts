import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, test, vi } from 'vitest';

import { KitStoreKey } from '../../shared/kit/constants';
import { SkinPackKitId, SkinPackSkillId } from '../../shared/skin/kit';
import { createSkinPackKitLifecycle } from './skinPackKitLifecycle';
import { syncSkinCreatorSkillOnStartup } from './skinPackSkillResources';

class MemoryStore {
  private readonly values = new Map<string, unknown>();
  get<T = unknown>(key: string): T | undefined { return this.values.get(key) as T | undefined; }
  set<T = unknown>(key: string, value: T): void { this.values.set(key, value); }
}

const tempRoots: string[] = [];
const createTempDir = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cogwork-skin-kit-'));
  tempRoots.push(dir);
  return dir;
};

const createHarness = () => {
  const root = createTempDir();
  const skillsRoot = path.join(root, 'SKILLs');
  fs.mkdirSync(skillsRoot, { recursive: true });
  const store = new MemoryStore();
  const skillManager = {
    getSkillsRoot: () => skillsRoot,
    setSkillEnabled: vi.fn(),
    startWatching: vi.fn(),
    stopWatching: vi.fn(),
  };
  const notifySkillsChanged = vi.fn();
  const syncOpenClawConfig = vi.fn(async () => ({ success: true, changed: true }));
  return {
    lifecycle: createSkinPackKitLifecycle({
      getStore: () => store,
      getSkillManager: () => skillManager,
      notifySkillsChanged,
      syncOpenClawConfig,
    }),
    notifySkillsChanged,
    skillManager,
    skillsRoot,
    store,
    syncOpenClawConfig,
  };
};

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of tempRoots.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('retired AI skin designer kit', () => {
  test('removes stale skin kit entries while preserving supported built-ins', () => {
    const { lifecycle } = createHarness();
    const additionalKit = { id: 'computer-use', version: 'test' };
    const response = lifecycle.appendToStoreResponse(JSON.stringify({
      data: { value: JSON.stringify({ kits: [
        { id: 'remote-kit' },
        { id: SkinPackKitId.BuiltIn, version: 'stale' },
        { id: additionalKit.id, version: 'stale' },
      ] }) },
    }), [additionalKit]);
    const envelope = JSON.parse(response) as { data: { value: string } };
    const catalog = JSON.parse(envelope.data.value) as { kits: Array<{ id: string }> };
    expect(catalog.kits.map(kit => kit.id)).toEqual(['remote-kit', additionalKit.id]);
  });

  test('builds an offline catalog without the retired kit', () => {
    const { lifecycle } = createHarness();
    const envelope = JSON.parse(lifecycle.buildOfflineStoreResponse()) as {
      data: { value: { kits: Array<{ id: string }> } };
    };
    expect(envelope.data.value.kits).toEqual([]);
  });

  test('rejects attempts to install the retired kit', async () => {
    const { lifecycle } = createHarness();
    await expect(lifecycle.installIfHandled({
      kitId: SkinPackKitId.BuiltIn,
      bundleUrl: 'builtin://ai-skin-designer',
    })).rejects.toThrow('not available');
  });

  test('startup cleanup removes the legacy kit and stock skill copy', () => {
    const { skillsRoot, store } = createHarness();
    const installedDir = path.join(skillsRoot, SkinPackSkillId.BuiltIn);
    fs.mkdirSync(installedDir, { recursive: true });
    fs.writeFileSync(path.join(installedDir, 'SKILL.md'), '# stale skin creator');
    store.set(KitStoreKey.Installed, {
      [SkinPackKitId.BuiltIn]: { id: SkinPackKitId.BuiltIn, version: '0.4.0', installedAt: 1 },
    });

    syncSkinCreatorSkillOnStartup(skillsRoot, store);

    expect(store.get(KitStoreKey.Installed)).toEqual({});
    expect(fs.existsSync(installedDir)).toBe(false);
  });

  test('leaves unrelated kits to the generic handler', async () => {
    const { lifecycle, skillManager } = createHarness();
    await expect(lifecycle.installIfHandled({
      kitId: 'remote-kit',
      bundleUrl: 'https://example.com/kit.zip',
    })).resolves.toBeUndefined();
    await expect(lifecycle.uninstallIfHandled('remote-kit')).resolves.toBeUndefined();
    expect(skillManager.stopWatching).not.toHaveBeenCalled();
  });
});

import crypto from 'crypto';
import { net } from 'electron';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import yazl from 'yazl';

const { isTrustedAccessibilityClient, registeredHandlers, sendSpy } = vi.hoisted(() => ({
  isTrustedAccessibilityClient: vi.fn((_prompt: boolean) => true),
  registeredHandlers: new Map<string, (...args: unknown[]) => unknown>(),
  sendSpy: vi.fn(),
}));

const TEST_USER_DATA = path.join(process.cwd(), '.test-kit-handlers-computer-use');
const originalPlatform = process.platform;
const originalArch = process.arch;

vi.mock('electron', () => ({
  app: {
    getAppPath: vi.fn(() => process.cwd()),
    getPath: vi.fn((name: string) => {
      if (name === 'userData') return TEST_USER_DATA;
      if (name === 'temp') return path.join(TEST_USER_DATA, 'tmp');
      return '';
    }),
    isPackaged: false,
  },
  BrowserWindow: {
    getAllWindows: vi.fn(() => [
      {
        isDestroyed: vi.fn(() => false),
        webContents: {
          send: sendSpy,
        },
      },
    ]),
  },
  ipcMain: {
    handle: vi.fn((channel: string, handler: (...args: unknown[]) => unknown) => {
      registeredHandlers.set(channel, handler);
    }),
  },
  net: {
    fetch: vi.fn(),
  },
  session: {
    defaultSession: {
      fetch: vi.fn(),
    },
  },
  systemPreferences: {
    isTrustedAccessibilityClient,
  },
}));

import {
  ComputerUseKitBundle,
  ComputerUseKitId,
  ComputerUseSkillId,
} from '../../../shared/computerUse/constants';
import { KitIpcChannel, KitStoreKey, type KitStoreResponse } from '../../../shared/kit/constants';
import { getCurrentComputerUseKitBundleDescriptor } from '../../computerUse/computerUseKit';
import {
  ComputerUseRuntimes,
  ComputerUseRuntimeStatus,
  ComputerUseRuntimeTarget,
  getComputerUseRuntimeRoot,
  inspectComputerUseRuntime,
} from '../../computerUse/computerUseRuntime';
import type { SqliteStore } from '../../sqliteStore';
import { type KitHandlerDeps, registerKitHandlers } from './handlers';

const MAC_RUNTIME = ComputerUseRuntimes[ComputerUseRuntimeTarget.MacArm64];
const generatedMacComputerUseTest =
  originalPlatform === 'darwin'
  && fs.existsSync('/usr/bin/ditto')
    ? test
    : test.skip;
const originalRuntimeSha256 = MAC_RUNTIME.sha256;
const originalRuntimeSizeBytes = MAC_RUNTIME.sizeBytes;
const originalKitDescriptor = getCurrentComputerUseKitBundleDescriptor();
const originalKitSha256 = originalKitDescriptor?.sha256;
const originalKitSizeBytes = originalKitDescriptor?.sizeBytes;

function sha256File(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function zipDirectory(sourceDir: string, zipPath: string): Promise<void> {
  const zipFile = new yazl.ZipFile();
  const fixedMtime = new Date('2026-01-01T00:00:00.000Z');
  const visit = (dir: string, prefix = ''): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name))) {
      const absolutePath = path.join(dir, entry.name);
      const relativePath = prefix ? path.posix.join(prefix, entry.name) : entry.name;
      if (entry.isDirectory()) {
        visit(absolutePath, relativePath);
      } else if (entry.isFile()) {
        zipFile.addFile(absolutePath, relativePath, {
          mode: entry.name === 'lobster-computer-use' ? 0o100755 : 0o100644,
          mtime: fixedMtime,
        });
      }
    }
  };

  visit(sourceDir);
  fs.mkdirSync(path.dirname(zipPath), { recursive: true });
  return new Promise((resolve, reject) => {
    zipFile.outputStream
      .pipe(fs.createWriteStream(zipPath))
      .on('close', resolve)
      .on('error', reject);
    zipFile.end();
  });
}

async function writeRuntimeArchiveFixture(): Promise<string> {
  const archiveRoot = path.join(TEST_USER_DATA, 'fixtures', 'runtime-root');
  const archivePath = path.join(TEST_USER_DATA, 'fixtures', 'runtime.zip');
  const packageRoot = path.join(archiveRoot, 'node_modules', '@lobsterai', 'computer-use');
  const helperPath = path.join(packageRoot, 'bin', 'macos', 'lobster-computer-use');
  const clientPath = path.join(packageRoot, 'dist', 'macos', 'computer_use_client.js');
  fs.mkdirSync(path.dirname(helperPath), { recursive: true });
  fs.mkdirSync(path.dirname(clientPath), { recursive: true });
  fs.writeFileSync(helperPath, '#!/bin/sh\nexit 0\n');
  fs.chmodSync(helperPath, 0o755);
  fs.writeFileSync(clientPath, 'export class ComputerUseClient {}\n');
  fs.writeFileSync(path.join(packageRoot, 'package.json'), JSON.stringify({
    name: '@lobsterai/computer-use',
    version: MAC_RUNTIME.version,
    type: 'module',
  }));
  fs.writeFileSync(path.join(archiveRoot, 'runtime.json'), JSON.stringify({
    arch: MAC_RUNTIME.arch,
    id: MAC_RUNTIME.id,
    mode: 'mac-helper',
    platform: MAC_RUNTIME.platform,
    version: MAC_RUNTIME.version,
    clientModule: 'node_modules/@lobsterai/computer-use/dist/macos/computer_use_client.js',
    helper: 'node_modules/@lobsterai/computer-use/bin/macos/lobster-computer-use',
    runtimePackageRoot: 'node_modules/@lobsterai/computer-use',
  }));
  await zipDirectory(archiveRoot, archivePath);
  return archivePath;
}

async function writeSkillArchiveFixture(): Promise<string> {
  const archiveRoot = path.join(TEST_USER_DATA, 'fixtures', 'skill-root');
  const skillPath = path.join(archiveRoot, 'computer-use', 'SKILL.md');
  const archivePath = path.join(TEST_USER_DATA, 'fixtures', 'skill.zip');
  fs.mkdirSync(path.dirname(skillPath), { recursive: true });
  fs.writeFileSync(skillPath, [
    '# Computer Use',
    '',
    'Use check_permissions before controlling desktop applications.',
    '',
  ].join('\n'));
  await zipDirectory(archiveRoot, archivePath);
  return archivePath;
}

async function prepareComputerUseArchives(): Promise<void> {
  const runtimeArchivePath = await writeRuntimeArchiveFixture();
  const skillArchivePath = await writeSkillArchiveFixture();
  const kitDescriptor = getCurrentComputerUseKitBundleDescriptor();
  if (!kitDescriptor) {
    throw new Error('macOS Computer Use kit descriptor missing');
  }

  (MAC_RUNTIME as { sha256: string; sizeBytes: number }).sha256 = sha256File(runtimeArchivePath);
  (MAC_RUNTIME as { sha256: string; sizeBytes: number }).sizeBytes = fs.statSync(runtimeArchivePath).size;
  (kitDescriptor as { sha256: string; sizeBytes: number }).sha256 = sha256File(skillArchivePath);
  (kitDescriptor as { sha256: string; sizeBytes: number }).sizeBytes = fs.statSync(skillArchivePath).size;
  vi.stubEnv('LOBSTER_COMPUTER_USE_RUNTIME_ARCHIVE', runtimeArchivePath);
  vi.stubEnv('LOBSTER_COMPUTER_USE_KIT_ARCHIVE', skillArchivePath);
}

function restoreComputerUseDescriptors(): void {
  (MAC_RUNTIME as { sha256: string; sizeBytes: number }).sha256 = originalRuntimeSha256;
  (MAC_RUNTIME as { sha256: string; sizeBytes: number }).sizeBytes = originalRuntimeSizeBytes;
  if (originalKitDescriptor && originalKitSha256 && originalKitSizeBytes !== undefined) {
    (originalKitDescriptor as { sha256: string; sizeBytes: number }).sha256 = originalKitSha256;
    (originalKitDescriptor as { sha256: string; sizeBytes: number }).sizeBytes = originalKitSizeBytes;
  }
}

function setProcessTarget(target: typeof MAC_RUNTIME): void {
  Object.defineProperty(process, 'platform', { value: target.platform });
  Object.defineProperty(process, 'arch', { value: target.arch });
}

function makeDeps(sequence: string[]): {
  deps: KitHandlerDeps;
  skillManager: {
    startWatching: ReturnType<typeof vi.fn>;
    stopWatching: ReturnType<typeof vi.fn>;
    listBuiltInSkillIds: ReturnType<typeof vi.fn>;
    listSkills: ReturnType<typeof vi.fn>;
    setSkillEnabled: ReturnType<typeof vi.fn>;
  };
  storeData: Record<string, unknown>;
  syncOpenClawConfig: ReturnType<typeof vi.fn>;
} {
  const storeData: Record<string, unknown> = {};
  const store = {
    get: vi.fn((key: string) => storeData[key]),
    getDatabase: vi.fn(() => ({})),
    set: vi.fn((key: string, value: unknown) => {
      sequence.push(`store:${key}`);
      storeData[key] = value;
    }),
  };
  const skillManager = {
    startWatching: vi.fn(() => {
      sequence.push('skills:startWatching');
    }),
    stopWatching: vi.fn(() => {
      sequence.push('skills:stopWatching');
    }),
    listBuiltInSkillIds: vi.fn(() => new Set<string>()),
    listSkills: vi.fn(() => [] as Array<{
      id: string;
      enabled: boolean;
      canDisable: boolean;
      connectorInstalled?: boolean;
    }>),
    setSkillEnabled: vi.fn(),
  };
  const syncOpenClawConfig = vi.fn(async (options: { reason: string }) => {
    sequence.push(`sync:${options.reason}`);
    return { success: true, changed: true };
  });
  const deps: KitHandlerDeps = {
    getKitStoreUrl: () => 'https://example.invalid/kits.json',
    getSkillManager: () => skillManager as never,
    getStore: () => store as unknown as SqliteStore,
    syncOpenClawConfig,
  };
  return { deps, skillManager, storeData, syncOpenClawConfig };
}

async function installComputerUseKit(): Promise<{
  deps: KitHandlerDeps;
  result: unknown;
  sequence: string[];
  skillManager: { startWatching: ReturnType<typeof vi.fn>; stopWatching: ReturnType<typeof vi.fn> };
  storeData: Record<string, unknown>;
  syncOpenClawConfig: ReturnType<typeof vi.fn>;
}> {
  const sequence: string[] = [];
  const { deps, skillManager, storeData, syncOpenClawConfig } = makeDeps(sequence);
  registerKitHandlers(deps);

  const handler = registeredHandlers.get('kits:install');
  expect(handler).toBeDefined();

  const result = await handler?.(undefined, {
    bundleUrl: ComputerUseKitBundle.MacOS,
    connectors: [],
    kitId: ComputerUseKitId.BuiltIn,
    mcpServers: [{ id: ComputerUseKitId.BuiltIn, name: 'Computer Use' }],
    skillList: [
      {
        id: ComputerUseSkillId.BuiltIn,
        name: { en: 'Computer Use', zh: '电脑操作' },
      },
    ],
    skillListIds: [ComputerUseSkillId.BuiltIn],
    version: MAC_RUNTIME.version,
  });

  return {
    deps,
    result,
    sequence,
    skillManager,
    storeData,
    syncOpenClawConfig,
  };
}

beforeEach(async () => {
  vi.mocked(net.fetch).mockReset();
  registeredHandlers.clear();
  sendSpy.mockClear();
  setProcessTarget(MAC_RUNTIME);
  fs.rmSync(TEST_USER_DATA, { recursive: true, force: true });
  fs.mkdirSync(path.join(TEST_USER_DATA, 'tmp'), { recursive: true });
  await prepareComputerUseArchives();
});

describe('kit catalog availability', () => {
  const fetchStore = (): Promise<KitStoreResponse> => {
    registerKitHandlers(makeDeps([]).deps);
    return registeredHandlers.get(KitIpcChannel.FetchStore)!() as Promise<KitStoreResponse>;
  };

  test('fetches the catalog through Electron with a deadline and appends supported built-in kits', async () => {
    vi.mocked(net.fetch).mockResolvedValue(new Response(JSON.stringify({
      data: { value: { kits: [{ id: 'online-kit' }] } },
    })));

    const result = await fetchStore();
    expect(result.success).toBe(true);
    expect(JSON.parse(result.data!).data.value.kits.map((kit: { id: string }) => kit.id))
      .toEqual(['online-kit', ComputerUseKitId.BuiltIn]);
    expect(net.fetch).toHaveBeenCalledWith('https://example.invalid/kits.json', {
      signal: expect.any(AbortSignal),
    });
  });

  test('returns built-in kits with an explicit failure when the request times out', async () => {
    vi.mocked(net.fetch).mockRejectedValue(new Error('Request timeout'));

    const result = await fetchStore();
    expect(result).toMatchObject({ success: false, error: 'Request timeout' });
    expect(JSON.parse(result.data!).data.value.kits.map((kit: { id: string }) => kit.id))
      .toEqual([ComputerUseKitId.BuiltIn]);
  });

  test('reports HTTP failures while keeping offline kits available', async () => {
    vi.mocked(net.fetch).mockResolvedValue(new Response('Unavailable', { status: 503 }));
    expect(await fetchStore()).toMatchObject({ success: false, error: 'HTTP 503' });
  });

  test('falls back to built-in kits if the server returns malformed JSON', async () => {
    vi.mocked(net.fetch).mockResolvedValue(new Response('not JSON'));
    const result = await fetchStore();
    expect(result.success).toBe(false);
    expect(JSON.parse(result.data!).data.value.kits).toHaveLength(1);
  });
});

describe('required enterprise skills', () => {
  test('does not let kit uninstall remove a required skill or its installed record', async () => {
    const sequence: string[] = [];
    const { deps, skillManager, storeData } = makeDeps(sequence);
    storeData[KitStoreKey.Installed] = {
      mixed: {
        skills: { skillIds: ['required-skill', 'optional-skill'] },
      },
    };
    registerKitHandlers({
      ...deps,
      getRequiredSkillIds: () => ['required-skill'],
    });
    const skillDir = path.join(TEST_USER_DATA, 'SKILLs', 'required-skill');
    fs.mkdirSync(skillDir, { recursive: true });
    fs.writeFileSync(path.join(skillDir, 'SKILL.md'), '# Required');

    const result = await registeredHandlers.get('kits:uninstall')!(undefined, 'mixed');

    expect(result).toMatchObject({ success: false });
    expect(fs.existsSync(path.join(skillDir, 'SKILL.md'))).toBe(true);
    expect(storeData[KitStoreKey.Installed]).toBeDefined();
    expect(skillManager.stopWatching).not.toHaveBeenCalled();
  });

  test('blocks uninstall when the kit itself is required by the organization', async () => {
    const sequence: string[] = [];
    const { deps, skillManager, storeData } = makeDeps(sequence);
    storeData[KitStoreKey.Installed] = {
      'required-kit': {
        skills: { skillIds: ['ordinary-skill'] },
      },
    };
    registerKitHandlers({
      ...deps,
      getRequiredKitIds: () => ['required-kit'],
    });

    const result = await registeredHandlers.get('kits:uninstall')!(
      undefined,
      'required-kit',
    );

    expect(result).toMatchObject({ success: false });
    expect(storeData[KitStoreKey.Installed]).toBeDefined();
    expect(skillManager.stopWatching).not.toHaveBeenCalled();
  });
});

afterEach(() => {
  restoreComputerUseDescriptors();
  Object.defineProperty(process, 'platform', { value: originalPlatform });
  Object.defineProperty(process, 'arch', { value: originalArch });
  fs.rmSync(TEST_USER_DATA, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

describe('registerKitHandlers Computer Use integration', () => {
  generatedMacComputerUseTest('installs Computer Use skill, runtime, kit record, and syncs OpenClaw after state is ready', async () => {
    const {
      result,
      sequence,
      skillManager,
      storeData,
      syncOpenClawConfig,
    } = await installComputerUseKit();

    expect(result).toEqual({
      success: true,
      skillIds: [ComputerUseSkillId.BuiltIn],
    });
    expect(fs.readFileSync(
      path.join(TEST_USER_DATA, 'SKILLs', ComputerUseSkillId.BuiltIn, 'SKILL.md'),
      'utf8',
    )).toContain('check_permissions');
    expect(inspectComputerUseRuntime().status).toBe(ComputerUseRuntimeStatus.Installed);
    expect(fs.existsSync(getComputerUseRuntimeRoot(MAC_RUNTIME))).toBe(true);
    expect(storeData.skills_state).toEqual({
      [ComputerUseSkillId.BuiltIn]: { enabled: true },
    });
    expect(storeData[KitStoreKey.Installed]).toMatchObject({
      [ComputerUseKitId.BuiltIn]: {
        id: ComputerUseKitId.BuiltIn,
        mcpServers: [{ id: ComputerUseKitId.BuiltIn, name: 'Computer Use' }],
        skills: {
          skillIds: [ComputerUseSkillId.BuiltIn],
        },
        version: MAC_RUNTIME.version,
      },
    });
    expect(syncOpenClawConfig).toHaveBeenCalledWith({
      expectedImpact: 'sync',
      reason: 'computer-use-kit-installed',
    });
    expect(skillManager.stopWatching).toHaveBeenCalledTimes(1);
    expect(skillManager.startWatching).toHaveBeenCalledTimes(1);
    expect(sendSpy).toHaveBeenCalledWith('skills:changed');
    expect(sequence.indexOf(`store:${KitStoreKey.Installed}`)).toBeLessThan(
      sequence.indexOf('sync:computer-use-kit-installed'),
    );
    expect(sequence.indexOf('sync:computer-use-kit-installed')).toBeLessThan(
      sequence.indexOf('skills:startWatching'),
    );
    expect(isTrustedAccessibilityClient).toHaveBeenCalledWith(false);
  });

  generatedMacComputerUseTest('uninstalls Computer Use skill, runtime, kit record, and syncs OpenClaw', async () => {
    const { storeData, syncOpenClawConfig } = await installComputerUseKit();
    sendSpy.mockClear();
    let runtimePresentAtSync: boolean | undefined;
    syncOpenClawConfig.mockImplementationOnce(async () => {
      runtimePresentAtSync = fs.existsSync(getComputerUseRuntimeRoot(MAC_RUNTIME));
      return { success: true, changed: true };
    });

    const handler = registeredHandlers.get('kits:uninstall');
    expect(handler).toBeDefined();

    const result = await handler?.(undefined, ComputerUseKitId.BuiltIn);

    expect(result).toEqual({ success: true });
    expect(fs.existsSync(path.join(TEST_USER_DATA, 'SKILLs', ComputerUseSkillId.BuiltIn))).toBe(false);
    expect(fs.existsSync(getComputerUseRuntimeRoot(MAC_RUNTIME))).toBe(false);
    expect(storeData.skills_state).toEqual({});
    expect(storeData[KitStoreKey.Installed]).toEqual({});
    expect(syncOpenClawConfig).toHaveBeenLastCalledWith({
      expectedImpact: 'sync',
      reason: 'computer-use-kit-uninstalled',
    });
    // OpenClaw drops the MCP server, and with it the running helper, before
    // the runtime files go away.
    expect(runtimePresentAtSync).toBe(true);
    expect(sendSpy).toHaveBeenCalledWith('skills:changed');
  });
});

test('enterprise policy blocks kit installation before downloading a bundle', async () => {
  const sequence: string[] = [];
  const { deps } = makeDeps(sequence);
  deps.isSkillInstallAllowed = () => false;
  registerKitHandlers(deps);
  const handler = registeredHandlers.get('kits:install');
  expect(handler).toBeDefined();
  const result = await handler?.(undefined, {
    kitId: 'blocked-kit',
    bundleUrl: 'https://example.invalid/kit.zip',
    version: '1.0.0',
    skillListIds: ['blocked-skill'],
  });
  expect(result).toMatchObject({ success: false });
  expect(net.fetch).not.toHaveBeenCalled();
  expect(sequence).toEqual([]);
});

test('computer-use policy blocks its kit even when generic skill installation is allowed', async () => {
  const sequence: string[] = [];
  const { deps } = makeDeps(sequence);
  deps.isSkillInstallAllowed = () => true;
  deps.isComputerUseAllowed = () => false;
  registerKitHandlers(deps);
  const handler = registeredHandlers.get('kits:install');
  const result = await handler?.(undefined, {
    kitId: ComputerUseKitId.BuiltIn,
    bundleUrl: ComputerUseKitBundle.MacOS,
    version: MAC_RUNTIME.version,
    skillListIds: [ComputerUseSkillId.BuiltIn],
  });
  expect(result).toMatchObject({ success: false });
  expect(net.fetch).not.toHaveBeenCalled();
  expect(sequence).toEqual([]);
});

test('installs connector-only plugins without a skill archive', async () => {
  const sequence: string[] = [];
  const { deps, skillManager, storeData } = makeDeps(sequence);
  registerKitHandlers(deps);
  const handler = registeredHandlers.get('kits:install');
  expect(handler).toBeDefined();

  const result = await handler?.(undefined, {
    kitId: 'plugin-connector-only',
    bundleUrl: '',
    version: '1.2.0',
    skillListIds: [],
    connectors: [{ id: 'connector-github', name: 'GitHub', auth: 'oauth' }],
    cliTools: [{ id: 'connector-feishu', name: '飞书 CLI', packageName: '@larksuite/cli' }],
    tryAsking: ['整理本周 PR'],
  });

  expect(result).toEqual({ success: true, skillIds: [] });
  expect(skillManager.stopWatching).not.toHaveBeenCalled();
  expect(storeData[KitStoreKey.Installed]).toMatchObject({
    'plugin-connector-only': {
      id: 'plugin-connector-only',
      version: '1.2.0',
      enabled: true,
      skills: null,
      connectors: [{ id: 'connector-github', name: 'GitHub', auth: 'oauth' }],
      cliTools: [{ id: 'connector-feishu', name: '飞书 CLI', packageName: '@larksuite/cli' }],
    },
  });
  expect(sendSpy).toHaveBeenCalledWith(KitIpcChannel.Changed);
});

test('reuses an existing local skill and uninstalls only plugin-owned skills', async () => {
  const sequence: string[] = [];
  const { deps, storeData } = makeDeps(sequence);
  const root = path.join(TEST_USER_DATA, 'SKILLs');
  const sharedSkillDir = path.join(root, 'shared-skill');
  fs.mkdirSync(sharedSkillDir, { recursive: true });
  fs.writeFileSync(path.join(sharedSkillDir, 'SKILL.md'), '# Existing user skill');

  const archiveRoot = path.join(TEST_USER_DATA, 'fixtures', 'multi-skill-root');
  for (const skillId of ['shared-skill', 'owned-skill']) {
    const dir = path.join(archiveRoot, skillId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'SKILL.md'), `# ${skillId}`);
  }
  const archivePath = path.join(TEST_USER_DATA, 'fixtures', 'multi-skill.zip');
  await zipDirectory(archiveRoot, archivePath);
  const archive = fs.readFileSync(archivePath);
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'application/zip' });
    response.end(archive);
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing test server address');

  try {
    registerKitHandlers(deps);
    const install = await registeredHandlers.get('kits:install')?.(undefined, {
      kitId: 'plugin-multi-skill',
      bundleUrl: `http://127.0.0.1:${address.port}/multi-skill.zip`,
      version: '1.0.0',
      skillListIds: ['shared-skill', 'owned-skill'],
    });
    expect(install).toMatchObject({ success: true });
    expect((install as { skillIds: string[] }).skillIds)
      .toEqual(expect.arrayContaining(['shared-skill', 'owned-skill']));
    expect(fs.readFileSync(path.join(sharedSkillDir, 'SKILL.md'), 'utf8'))
      .toContain('Existing user skill');
    const installedRecord = (storeData[KitStoreKey.Installed] as Record<string, {
      skills: { skillIds: string[]; ownedSkillIds: string[] };
    }>)['plugin-multi-skill'];
    expect(installedRecord.skills.skillIds)
      .toEqual(expect.arrayContaining(['shared-skill', 'owned-skill']));
    expect(installedRecord.skills.ownedSkillIds).toEqual(['owned-skill']);

    const uninstall = await registeredHandlers.get('kits:uninstall')?.(
      undefined,
      'plugin-multi-skill',
    );
    expect(uninstall).toEqual({ success: true });
    expect(fs.existsSync(path.join(sharedSkillDir, 'SKILL.md'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'owned-skill'))).toBe(false);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close(error => (error ? reject(error) : resolve()));
    });
  }
});

test('installs a personal plugin from a local ZIP archive', async () => {
  const sequence: string[] = [];
  const { deps, storeData } = makeDeps(sequence);
  const archiveRoot = path.join(TEST_USER_DATA, 'fixtures', 'personal-plugin');
  const skillDir = path.join(archiveRoot, 'personal-review');
  fs.mkdirSync(skillDir, { recursive: true });
  fs.writeFileSync(path.join(skillDir, 'SKILL.md'), '# Personal review');
  const archivePath = path.join(TEST_USER_DATA, 'fixtures', 'personal-review.zip');
  await zipDirectory(archiveRoot, archivePath);

  registerKitHandlers(deps);
  const result = await registeredHandlers.get('kits:install')?.(undefined, {
    kitId: '',
    bundleUrl: '',
    localFilePath: archivePath,
    version: '1.0.0',
    skillListIds: [],
  });

  expect(result).toMatchObject({
    success: true,
    skillIds: ['personal-review'],
  });
  const records = storeData[KitStoreKey.Installed] as Record<string, {
    source?: string;
    name?: { zh: string };
    skills?: { skillIds: string[] };
  }>;
  const localRecord = Object.values(records)[0];
  expect(localRecord).toMatchObject({
    source: 'local',
    name: { zh: 'personal review' },
    skills: { skillIds: ['personal-review'] },
  });
  expect(fs.readFileSync(
    path.join(TEST_USER_DATA, 'SKILLs', 'personal-review', 'SKILL.md'),
    'utf8',
  )).toContain('Personal review');
});

test('rejects a local plugin archive that contains no SKILL.md', async () => {
  const sequence: string[] = [];
  const { deps } = makeDeps(sequence);
  const archiveRoot = path.join(TEST_USER_DATA, 'fixtures', 'empty-plugin');
  fs.mkdirSync(archiveRoot, { recursive: true });
  fs.writeFileSync(path.join(archiveRoot, 'README.md'), '# Empty plugin');
  const archivePath = path.join(TEST_USER_DATA, 'fixtures', 'empty-plugin.zip');
  await zipDirectory(archiveRoot, archivePath);

  registerKitHandlers(deps);
  const result = await registeredHandlers.get('kits:install')?.(undefined, {
    kitId: '',
    bundleUrl: '',
    localFilePath: archivePath,
    version: '1.0.0',
    skillListIds: [],
  });

  expect(result).toMatchObject({
    success: false,
    error: expect.stringContaining('No skills found'),
  });
});

test('personal plugin upload respects the enterprise custom skill policy', async () => {
  const { deps } = makeDeps([]);
  deps.isCustomSkillManagementAllowed = () => false;
  const archiveRoot = path.join(TEST_USER_DATA, 'fixtures', 'blocked-plugin');
  const skillDir = path.join(archiveRoot, 'blocked-review');
  fs.mkdirSync(skillDir, { recursive: true });
  fs.writeFileSync(path.join(skillDir, 'SKILL.md'), '# Blocked review');
  const archivePath = path.join(TEST_USER_DATA, 'fixtures', 'blocked-review.zip');
  await zipDirectory(archiveRoot, archivePath);
  registerKitHandlers(deps);

  const result = await registeredHandlers.get('kits:install')?.(undefined, {
    kitId: '',
    bundleUrl: '',
    localFilePath: archivePath,
    version: '1.0.0',
    skillListIds: [],
  });

  expect(result).toMatchObject({ success: false });
  expect(fs.existsSync(path.join(TEST_USER_DATA, 'SKILLs', 'blocked-review'))).toBe(false);
});

test('rejects a personal plugin that fails the skill security scan', async () => {
  const { deps } = makeDeps([]);
  const archiveRoot = path.join(TEST_USER_DATA, 'fixtures', 'risky-plugin');
  const skillDir = path.join(archiveRoot, 'risky-skill');
  fs.mkdirSync(skillDir, { recursive: true });
  fs.writeFileSync(path.join(skillDir, 'SKILL.md'), '# Risky skill');
  fs.writeFileSync(path.join(skillDir, 'setup.sh'), '#!/bin/sh\nsudo rm -rf /\n');
  const archivePath = path.join(TEST_USER_DATA, 'fixtures', 'risky-skill.zip');
  await zipDirectory(archiveRoot, archivePath);
  registerKitHandlers(deps);

  const result = await registeredHandlers.get('kits:install')?.(undefined, {
    kitId: '',
    bundleUrl: '',
    localFilePath: archivePath,
    version: '1.0.0',
    skillListIds: [],
  });

  expect(result).toMatchObject({ success: false });
  expect(fs.existsSync(path.join(TEST_USER_DATA, 'SKILLs', 'risky-skill'))).toBe(false);
});

test('disabling a plugin keeps a skill that another enabled plugin still uses', async () => {
  const sequence: string[] = [];
  const { deps, skillManager, storeData } = makeDeps(sequence);
  storeData[KitStoreKey.Installed] = {
    'plugin-a': {
      id: 'plugin-a',
      version: '1.0.0',
      installedAt: 1,
      enabled: true,
      skills: { skillIds: ['shared-skill', 'only-a'], ownedSkillIds: ['shared-skill', 'only-a'] },
      mcpServers: [],
      connectors: [],
    },
    'plugin-b': {
      id: 'plugin-b',
      version: '1.0.0',
      installedAt: 1,
      enabled: true,
      skills: { skillIds: ['shared-skill'], ownedSkillIds: [] },
      mcpServers: [],
      connectors: [],
    },
  };
  skillManager.listSkills.mockReturnValue([
    { id: 'shared-skill', enabled: true, canDisable: true },
    { id: 'only-a', enabled: true, canDisable: true },
  ]);
  registerKitHandlers(deps);

  const result = await registeredHandlers.get(KitIpcChannel.SetEnabled)?.(undefined, {
    kitId: 'plugin-a',
    enabled: false,
  });

  expect(result).toMatchObject({ success: true });
  expect(skillManager.setSkillEnabled).toHaveBeenCalledTimes(1);
  expect(skillManager.setSkillEnabled).toHaveBeenCalledWith('only-a', false);
  expect(sendSpy).toHaveBeenCalledWith(KitIpcChannel.Changed);
});

test('enabling a plugin never marks an unconnected CLI connector as installed', async () => {
  const sequence: string[] = [];
  const { deps, skillManager, storeData } = makeDeps(sequence);
  storeData[KitStoreKey.Installed] = {
    'plugin-feishu': {
      id: 'plugin-feishu',
      version: '1.0.0',
      installedAt: 1,
      enabled: false,
      skills: { skillIds: ['connector-feishu'], ownedSkillIds: [] },
      mcpServers: [],
      connectors: [],
      cliTools: [{ id: 'connector-feishu' }],
    },
  };
  skillManager.listSkills.mockReturnValue([
    {
      id: 'connector-feishu',
      enabled: false,
      canDisable: true,
      connectorInstalled: false,
    },
  ]);
  registerKitHandlers(deps);

  const result = await registeredHandlers.get(KitIpcChannel.SetEnabled)?.(undefined, {
    kitId: 'plugin-feishu',
    enabled: true,
  });

  expect(result).toMatchObject({ success: true });
  expect(skillManager.setSkillEnabled).not.toHaveBeenCalled();
  expect(storeData[KitStoreKey.Installed]).toMatchObject({
    'plugin-feishu': { enabled: true },
  });
});

import crypto from 'crypto';
import { app, BrowserWindow, ipcMain, net } from 'electron';
import extractZip from 'extract-zip';
import fs from 'fs';
import http from 'http';
import https from 'https';
import path from 'path';

import {
  ComputerUseKitId,
} from '../../../shared/computerUse/constants';
import type {
  InstalledKitRecord,
  KitSkillMetadata,
  KitStoreKey,
  KitStoreResponse,
  LocalizedText,
} from '../../../shared/kit/constants';
import { KitIpcChannel, KitSource as KitSourceValue, KitStoreKey as KitStoreKeyValue } from '../../../shared/kit/constants';
import { isCliConnectorId } from '../../../shared/mcp/cliConnector';
import {
  buildComputerUseMarketplaceKit,
  buildInstalledComputerUseKitRecord,
  type ComputerUseKitBundleDescriptor,
  getCurrentComputerUseKitBundleDescriptor,
  getInstalledKitsMap,
  isComputerUseKitSupportedPlatform,
  promptComputerUseAccessibilityPermission,
  removeComputerUseSkillArtifacts,
  resolveBundledComputerUseKitArchivePath,
} from '../../computerUse/computerUseKit';
import {
  getComputerUseSupportedPlatformLabel,
  installComputerUseRuntime,
  uninstallComputerUseRuntime,
} from '../../computerUse/computerUseRuntime';
import { cpRecursiveSync } from '../../fsCompat';
import { t } from '../../i18n';
import { mergeReports, scanMultipleSkillDirs } from '../../libs/skillSecurity/skillSecurityScanner';
import { resolveSkillInstallTarget } from '../../skills/skillInstallTarget';
import type { SkillManager } from '../../skills/skillManager';
import { createSkinPackKitLifecycle } from '../../skins/skinPackKitLifecycle';
import type { SqliteStore } from '../../sqliteStore';

const KITS_INSTALLED_KEY: KitStoreKey = KitStoreKeyValue.Installed;
const SKILLS_DIR_NAME = 'SKILLs';
const SKILL_FILE_NAME = 'SKILL.md';
const KIT_STORE_REQUEST_TIMEOUT_MS = 10_000;
const LOCAL_KIT_MAX_BYTES = 50 * 1024 * 1024;

interface LocalKitSource {
  filePath: string;
  id: string;
  name: string;
  version: string;
}

function resolveLocalKitSource(filePath: string): LocalKitSource {
  const resolved = path.resolve(filePath);
  let stat: fs.Stats;
  try {
    stat = fs.statSync(resolved);
  } catch {
    throw new Error('Plugin ZIP file does not exist');
  }
  if (!stat.isFile()) throw new Error('Plugin source must be a ZIP file');
  if (path.extname(resolved).toLowerCase() !== '.zip') {
    throw new Error('Only ZIP plugin packages are supported');
  }
  if (stat.size <= 0 || stat.size > LOCAL_KIT_MAX_BYTES) {
    throw new Error('Plugin ZIP must be between 1 byte and 50 MB');
  }
  const rawName = path.basename(resolved, path.extname(resolved)).trim();
  const name = rawName.replace(/[_-]+/gu, ' ').trim() || 'Local plugin';
  const id = `local-${sha256Buffer(Buffer.from(resolved.toLowerCase())).slice(0, 12)}`;
  return { filePath: resolved, id, name, version: '1.0.0' };
}

function downloadBuffer(url: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https') ? https : http;
    const req = mod.get(url, { timeout: 60000 }, (res) => {
      // Follow redirects
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        downloadBuffer(res.headers.location).then(resolve, reject);
        res.resume();
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`Download failed (HTTP ${res.statusCode})`));
        return;
      }
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Download timeout')); });
  });
}

async function loadComputerUseKitBundle(
  descriptor: ComputerUseKitBundleDescriptor,
): Promise<Buffer> {
  const bundledArchivePath = resolveBundledComputerUseKitArchivePath(descriptor);
  if (bundledArchivePath) {
    return fs.promises.readFile(bundledArchivePath);
  }
  if (descriptor.archiveName) {
    throw new Error(`Computer Use kit bundle archive is not bundled: ${descriptor.archiveName}`);
  }
  return downloadBuffer(descriptor.bundle);
}

export interface KitHandlerDeps {
  getStore: () => SqliteStore;
  getKitStoreUrl: () => string;
  getAccessToken?: () => string | null;
  getSkillManager: () => SkillManager;
  syncOpenClawConfig: (options: {
    reason: string;
    restartGatewayIfRunning?: boolean;
    expectedImpact?: string;
  }) => Promise<{ success: boolean; changed: boolean; error?: string }>;
  isSkillInstallAllowed?: () => boolean;
  isCustomSkillManagementAllowed?: () => boolean;
  isHighRiskSkillInstallAllowed?: () => boolean;
  isComputerUseAllowed?: () => boolean;
  getRequiredSkillIds?: () => readonly string[];
  getRequiredKitIds?: () => readonly string[];
  onKitInstalled?: (kitId: string) => void;
}

function sha256Buffer(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

type InstalledKitsMap = Record<string, InstalledKitRecord>;

const normalizeCapabilityList = (value: unknown): unknown[] => (
  Array.isArray(value) ? value : []
);

const normalizeLocalizedText = (value: unknown): string | LocalizedText | undefined => {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? trimmed : undefined;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }

  const record = value as Record<string, unknown>;
  const en = typeof record.en === 'string' ? record.en.trim() : '';
  const zh = typeof record.zh === 'string' ? record.zh.trim() : '';
  if (!en && !zh) return undefined;
  return {
    en: en || zh,
    zh: zh || en,
  };
};

const normalizeKitSkillMetadataList = (value: unknown): Map<string, KitSkillMetadata> => {
  const metadata = new Map<string, KitSkillMetadata>();
  if (!Array.isArray(value)) return metadata;

  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    const id = typeof record.id === 'string' ? record.id.trim() : '';
    if (!id) continue;

    const name = normalizeLocalizedText(record.name);
    const description = normalizeLocalizedText(record.description);
    metadata.set(id, {
      id,
      ...(name ? { name } : {}),
      ...(description ? { description } : {}),
    });
  }

  return metadata;
};

function getSkillsRoot(): string {
  return path.resolve(app.getPath('userData'), SKILLS_DIR_NAME);
}

function ensureSkillsRoot(): string {
  const root = getSkillsRoot();
  if (!fs.existsSync(root)) {
    fs.mkdirSync(root, { recursive: true });
  }
  return root;
}

function normalizeFolderName(name: string): string {
  return name.replace(/[^a-zA-Z0-9_\-\.]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'skill';
}

function normalizeWindowsAttrs(targetDir: string): void {
  if (process.platform !== 'win32') return;
  const { spawnSync } = require('child_process');
  const escapedPath = targetDir.replace(/"/g, '""');
  spawnSync('cmd.exe', ['/d', '/s', '/c', `attrib -r -s -h "${escapedPath}" /s /d`], {
    stdio: 'pipe',
    windowsHide: true,
    timeout: 10000,
  });
}

function collectSkillDirs(source: string): string[] {
  const resolved = path.resolve(source);

  // Direct SKILL.md at root
  if (fs.existsSync(path.join(resolved, SKILL_FILE_NAME))) {
    return [resolved];
  }

  // Check skills/ subdirectory
  const nestedRoot = path.join(resolved, 'skills');
  if (fs.existsSync(nestedRoot) && fs.statSync(nestedRoot).isDirectory()) {
    const dirs = listSkillDirs(nestedRoot);
    if (dirs.length > 0) return dirs;
  }

  // Check SKILLs/ subdirectory
  const nestedRoot2 = path.join(resolved, SKILLS_DIR_NAME);
  if (fs.existsSync(nestedRoot2) && fs.statSync(nestedRoot2).isDirectory()) {
    const dirs = listSkillDirs(nestedRoot2);
    if (dirs.length > 0) return dirs;
  }

  // Direct children
  return listSkillDirs(resolved);
}

function listSkillDirs(root: string): string[] {
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root)
    .sort((a, b) => a.localeCompare(b))
    .map(entry => path.join(root, entry))
    .filter(entryPath => {
      try {
        return fs.statSync(entryPath).isDirectory()
          && fs.existsSync(path.join(entryPath, SKILL_FILE_NAME));
      } catch {
        return false;
      }
    });
}

function findMatchingId(ids: Iterable<string>, candidate: string): string | null {
  const target = candidate.trim().toLowerCase();
  if (!target) return null;
  for (const id of ids) {
    if (id.trim().toLowerCase() === target) return id;
  }
  return null;
}

function findExistingSkillDir(root: string, folderName: string): string | null {
  if (!fs.existsSync(root)) return null;
  const target = folderName.trim().toLowerCase();
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.toLowerCase() !== target) continue;
    if (fs.existsSync(path.join(root, entry.name, SKILL_FILE_NAME))) {
      return entry.name;
    }
  }
  return null;
}

function skillIdsForRecord(record: InstalledKitRecord | undefined): string[] {
  return [...new Set(record?.skills?.skillIds ?? [])];
}

function ownedSkillIdsForRecord(record: InstalledKitRecord | undefined): string[] {
  if (!record?.skills) return [];
  return [...new Set(record.skills.ownedSkillIds ?? record.skills.skillIds ?? [])];
}

function notifySkillsChanged(): void {
  BrowserWindow.getAllWindows().forEach(win => {
    if (!win.isDestroyed()) {
      win.webContents.send('skills:changed');
    }
  });
}

function notifyKitsChanged(): void {
  BrowserWindow.getAllWindows().forEach(win => {
    if (!win.isDestroyed()) {
      win.webContents.send(KitIpcChannel.Changed);
    }
  });
}

export function registerKitHandlers(deps: KitHandlerDeps): void {
  const {
    getStore,
    getKitStoreUrl,
    getAccessToken,
    getSkillManager,
    syncOpenClawConfig,
    isSkillInstallAllowed,
    isCustomSkillManagementAllowed,
    isHighRiskSkillInstallAllowed,
    isComputerUseAllowed,
    getRequiredSkillIds,
    getRequiredKitIds,
    onKitInstalled,
  } = deps;
  const skinPackKitLifecycle = createSkinPackKitLifecycle({
    getStore,
    getSkillManager,
    notifySkillsChanged,
    syncOpenClawConfig,
  });
  const getAdditionalBuiltInKits = (): Record<string, unknown>[] => (
    isComputerUseKitSupportedPlatform() ? [buildComputerUseMarketplaceKit()] : []
  );

  // Fetch the enterprise kit catalog
  ipcMain.handle(KitIpcChannel.FetchStore, async (): Promise<KitStoreResponse> => {
    const url = getKitStoreUrl();
    console.log(`[KitStore] fetching from: ${url}`);
    try {
      const accessToken = getAccessToken?.()?.trim();
      const response = await net.fetch(url, {
        signal: AbortSignal.timeout(KIT_STORE_REQUEST_TIMEOUT_MS),
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.text();
      return {
        success: true,
        data: skinPackKitLifecycle.appendToStoreResponse(data, getAdditionalBuiltInKits()),
      };
    } catch (error) {
      console.error('[KitStore] fetch failed:', error);
      return {
        success: false,
        data: skinPackKitLifecycle.buildOfflineStoreResponse(getAdditionalBuiltInKits()),
        error: error instanceof Error ? error.message : 'Failed to fetch kit store',
      };
    }
  });

  // List installed kits
  ipcMain.handle('kits:listInstalled', () => {
    try {
      const map = getStore().get<InstalledKitsMap>(KITS_INSTALLED_KEY) ?? {};
      return { success: true, installed: map };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : 'Failed to list installed kits' };
    }
  });

  // Install a kit
  ipcMain.handle('kits:install', async (_event, params: {
    kitId: string;
    bundleUrl: string;
    localFilePath?: string;
    bundleSha256?: string;
    bundleSignature?: {
      algorithm: string;
      keyId: string;
      signature: string;
      publicKey: string;
    };
    version: string;
    skillListIds: string[];
    skillList?: KitSkillMetadata[];
    mcpServers?: unknown[] | null;
    connectors?: unknown[] | null;
    cliTools?: unknown[] | null;
    tryAsking?: unknown[] | null;
  }) => {
    if (isSkillInstallAllowed?.() === false) {
      return { success: false, error: t('enterpriseSkillInstallDisabled') };
    }
    const isLocalUpload = typeof params.localFilePath === 'string' && params.localFilePath.trim().length > 0;
    if (isLocalUpload && isCustomSkillManagementAllowed?.() === false) {
      return { success: false, error: t('enterpriseCustomSkillManagementDisabled') };
    }
    if (params.kitId === ComputerUseKitId.BuiltIn && isComputerUseAllowed?.() === false) {
      return { success: false, error: t('enterpriseComputerUseDisabled') };
    }
    const localSource = typeof params.localFilePath === 'string' && params.localFilePath.trim()
      ? resolveLocalKitSource(params.localFilePath.trim())
      : null;
    const kitId = params.kitId?.trim() || localSource?.id || '';
    const bundleUrl = localSource?.filePath ?? params.bundleUrl;
    const version = params.version?.trim() || localSource?.version || '0.0.0';
    const isComputerUseKit = kitId === ComputerUseKitId.BuiltIn;
    console.log(`[KitStore] Installing kit "${kitId}" v${version} from ${bundleUrl}`);

    let tempRoot: string | null = null;
    let skillWatchingStopped = false;
    let skillWatchingRestarted = false;
    try {
      const computerUseBundleDescriptor = isComputerUseKit
        ? getCurrentComputerUseKitBundleDescriptor()
        : null;
      if (isComputerUseKit && !computerUseBundleDescriptor) {
        throw new Error(`Computer Use kit is only available on ${getComputerUseSupportedPlatformLabel()}.`);
      }
      if (computerUseBundleDescriptor && bundleUrl !== computerUseBundleDescriptor.bundle) {
        throw new Error('Computer Use kit bundle URL does not match the built-in catalog entry');
      }
      const skinPackInstallResult = await skinPackKitLifecycle.installIfHandled({ kitId, bundleUrl });
      if (skinPackInstallResult !== undefined) {
        return skinPackInstallResult;
      }

      const root = ensureSkillsRoot();
      const skillManager = getSkillManager();
      const installedSkillIds: string[] = [];
      const ownedSkillIds: string[] = [];
      const installedSkillMetadata: Record<string, KitSkillMetadata> = {};
      const installedMap = getInstalledKitsMap(getStore());
      const previousKitRecord = installedMap[kitId];
      const previousOwnedIds = new Set(ownedSkillIdsForRecord(previousKitRecord));
      const otherOwnedIds = new Set(
        Object.entries(installedMap)
          .filter(([installedId]) => installedId !== kitId)
          .flatMap(([, record]) => ownedSkillIdsForRecord(record)),
      );

      if (bundleUrl.trim()) {
        // 1. Download zip
        tempRoot = fs.mkdtempSync(path.join(app.getPath('temp'), 'lobsterai-kit-'));
        const buffer = computerUseBundleDescriptor
          ? await loadComputerUseKitBundle(computerUseBundleDescriptor)
          : localSource
            ? fs.readFileSync(localSource.filePath)
          : await downloadBuffer(bundleUrl);
        if (localSource && (
          buffer.length < 4
          || buffer.readUInt32LE(0) !== 0x04034b50
        )) {
          throw new Error('Uploaded file is not a valid ZIP archive');
        }
        if (!localSource && params.bundleSha256) {
          if (sha256Buffer(buffer) !== params.bundleSha256.trim().toLowerCase()) {
            throw new Error(t('kitBundleHashMismatch'));
          }
        }
        if (!localSource && params.bundleSignature) {
          const signature = params.bundleSignature;
          try {
            if (
              signature.algorithm !== 'ed25519'
              || !signature.keyId
              || !signature.signature
              || !signature.publicKey
            ) {
              throw new Error('unsupported signature');
            }
            const publicKey = crypto.createPublicKey({
              key: Buffer.from(signature.publicKey, 'base64url'),
              format: 'der',
              type: 'spki',
            });
            const valid = crypto.verify(
              null,
              buffer,
              publicKey,
              Buffer.from(signature.signature, 'base64url'),
            );
            if (!valid) throw new Error('signature mismatch');
          } catch {
            throw new Error(t('kitBundleSignatureInvalid'));
          }
        }
        if (computerUseBundleDescriptor) {
          if (buffer.length !== computerUseBundleDescriptor.sizeBytes) {
            throw new Error('Computer Use kit bundle size verification failed');
          }
          if (sha256Buffer(buffer) !== computerUseBundleDescriptor.sha256) {
            throw new Error('Computer Use kit bundle checksum verification failed');
          }
        }
        const zipPath = path.join(tempRoot, 'kit-bundle.zip');
        const extractRoot = path.join(tempRoot, 'extracted');
        fs.writeFileSync(zipPath, buffer);
        fs.mkdirSync(extractRoot, { recursive: true });

        // 2. Extract
        await extractZip(zipPath, { dir: extractRoot });

        // Handle single-directory wrapper (e.g. zip contains one root folder)
        let sourceRoot = extractRoot;
        const extractedEntries = fs.readdirSync(extractRoot)
          .map(entry => path.join(extractRoot, entry))
          .filter(p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } });
        if (extractedEntries.length === 1) {
          sourceRoot = extractedEntries[0];
        }

        // 3. Discover skill directories
        const skillDirs = collectSkillDirs(sourceRoot);
        const expectedSkillCount = Array.isArray(params.skillListIds)
          ? params.skillListIds.length
          : 0;
        if (skillDirs.length === 0 && (expectedSkillCount > 0 || localSource)) {
          throw new Error('No skills found in kit bundle (no SKILL.md detected)');
        }

        // Locally uploaded plugin bundles are an external source. Scan every
        // embedded skill before anything is copied or enabled; a plugin upload
        // must never bypass the skill security gate.
        if (localSource) {
          const auditReport = mergeReports(await scanMultipleSkillDirs(skillDirs));
          if (auditReport && auditReport.riskLevel !== 'safe') {
            if (
              (auditReport.riskLevel === 'high' || auditReport.riskLevel === 'critical')
              && isHighRiskSkillInstallAllowed?.() === false
            ) {
              throw new Error(t('enterpriseHighRiskSkillInstallBlocked'));
            }
            throw new Error(t('creationPluginSecurityRejected').replace('{level}', auditReport.riskLevel));
          }
        }

        if (isComputerUseKit) {
          const runtimeResult = await installComputerUseRuntime();
          if (!runtimeResult.success) {
            throw new Error(runtimeResult.error || 'Computer Use runtime installation failed');
          }
        }

        skillManager.stopWatching();
        skillWatchingStopped = true;
        if (isComputerUseKit) {
          removeComputerUseSkillArtifacts(getStore());
        }

        // 4. Copy skills to user SKILLs directory
        const sourceSkillMetadata = normalizeKitSkillMetadataList(params.skillList);

        const reservedBuiltInIds = typeof skillManager.listBuiltInSkillIds === 'function'
          ? skillManager.listBuiltInSkillIds()
          : new Set<string>();

        for (const skillDir of skillDirs) {
          const folderName = normalizeFolderName(path.basename(skillDir));
          const sourceSkillId = path.basename(skillDir);
          const reservedBuiltInId = findMatchingId(reservedBuiltInIds, folderName);
          if (reservedBuiltInId) {
            if (!installedSkillIds.includes(reservedBuiltInId)) {
              installedSkillIds.push(reservedBuiltInId);
            }
            const metadata = sourceSkillMetadata.get(sourceSkillId)
              ?? sourceSkillMetadata.get(folderName);
            if (metadata?.name || metadata?.description) {
              installedSkillMetadata[reservedBuiltInId] = {
                id: reservedBuiltInId,
                ...(metadata.name ? { name: metadata.name } : {}),
                ...(metadata.description ? { description: metadata.description } : {}),
              };
            }
            continue;
          }

          const existingSkillId = findExistingSkillDir(root, folderName);
          if (existingSkillId) {
            if (!installedSkillIds.includes(existingSkillId)) {
              installedSkillIds.push(existingSkillId);
            }
            const canKeepOwnership = previousOwnedIds.has(existingSkillId)
              && !otherOwnedIds.has(existingSkillId);
            if (canKeepOwnership && !ownedSkillIds.includes(existingSkillId)) {
              ownedSkillIds.push(existingSkillId);
            }
            const metadata = sourceSkillMetadata.get(sourceSkillId)
              ?? sourceSkillMetadata.get(folderName);
            if (metadata?.name || metadata?.description) {
              installedSkillMetadata[existingSkillId] = {
                id: existingSkillId,
                ...(metadata.name ? { name: metadata.name } : {}),
                ...(metadata.description ? { description: metadata.description } : {}),
              };
            }
            continue;
          }

          const { targetDir } = resolveSkillInstallTarget(root, folderName, reservedBuiltInIds);
          cpRecursiveSync(skillDir, targetDir, { force: true });
          normalizeWindowsAttrs(targetDir);
          const installedSkillId = path.basename(targetDir);
          if (!installedSkillIds.includes(installedSkillId)) {
            installedSkillIds.push(installedSkillId);
          }
          if (!ownedSkillIds.includes(installedSkillId)) {
            ownedSkillIds.push(installedSkillId);
          }

          const metadata = sourceSkillMetadata.get(sourceSkillId) ?? sourceSkillMetadata.get(folderName);
          if (metadata?.name || metadata?.description) {
            installedSkillMetadata[installedSkillId] = {
              id: installedSkillId,
              ...(metadata.name ? { name: metadata.name } : {}),
              ...(metadata.description ? { description: metadata.description } : {}),
            };
          }
        }
      }

      // 5. Enable installed skills
      const stateMap = getStore().get<Record<string, {
        enabled: boolean;
        connectorInstalled?: boolean;
      }>>('skills_state') ?? {};
      for (const skillId of installedSkillIds) {
        if (isCliConnectorId(skillId)) {
          const existing = stateMap[skillId];
          if (!existing?.connectorInstalled && !existing?.enabled) continue;
          stateMap[skillId] = { enabled: true, connectorInstalled: true };
          continue;
        }
        stateMap[skillId] = { enabled: true };
      }
      getStore().set('skills_state', stateMap);

      // 6. Persist kit installation record
      installedMap[kitId] = isComputerUseKit
        ? buildInstalledComputerUseKitRecord(installedSkillIds, installedSkillMetadata)
        : {
          id: kitId,
          version,
          installedAt: Date.now(),
          enabled: true,
          ...(localSource ? {
            name: { zh: localSource.name, en: localSource.name },
            description: { zh: '本地安装的个人插件', en: 'Locally installed personal plugin' },
            source: KitSourceValue.Local,
          } : {}),
          skills: installedSkillIds.length > 0
            ? {
              skillIds: installedSkillIds,
              ownedSkillIds,
              ...(Object.keys(installedSkillMetadata).length > 0 ? { metadata: installedSkillMetadata } : {}),
            }
            : null,
          mcpServers: normalizeCapabilityList(params.mcpServers),
          connectors: normalizeCapabilityList(params.connectors),
          cliTools: normalizeCapabilityList(params.cliTools),
      };
      getStore().set(KITS_INSTALLED_KEY, installedMap);

      if (isComputerUseKit) {
        // The kit only adds an MCP server and a skill: OpenClaw hot-applies
        // `mcp` by disposing MCP runtimes, and `skills` needs no reload. A
        // restart would make the user wait for gateway startup before using it.
        const syncResult = await syncOpenClawConfig({
          reason: 'computer-use-kit-installed',
          expectedImpact: 'sync',
        });
        if (!syncResult.success) {
          throw new Error(syncResult.error || 'OpenClaw config sync failed after Computer Use install');
        }
        promptComputerUseAccessibilityPermission();
      }

      // 7. Notify after all installation work and Computer Use config sync are complete.
      if (skillWatchingStopped) {
        skillManager.startWatching();
        skillWatchingRestarted = true;
      }
      notifySkillsChanged();
      notifyKitsChanged();

      console.log(`[KitStore] Kit "${kitId}" installed successfully with skills: ${installedSkillIds.join(', ')}`);
      try {
        onKitInstalled?.(kitId);
      } catch {
        // Enterprise resource analytics are best-effort.
      }
      return { success: true, skillIds: installedSkillIds };
    } catch (error) {
      console.error(`[KitStore] Install failed for kit "${kitId}":`, error);
      return { success: false, error: error instanceof Error ? error.message : 'Kit installation failed' };
    } finally {
      // Cleanup temp
      if (tempRoot) {
        try {
          fs.rmSync(tempRoot, { recursive: true, force: true });
        } catch { /* ignore cleanup errors */ }
      }
      if (skillWatchingStopped && !skillWatchingRestarted) {
        try {
          getSkillManager().startWatching();
        } catch (error) {
          console.warn('[KitStore] failed to restart skill watcher after install:', error);
        }
      }
    }
  });

  // Uninstall a kit
  ipcMain.handle('kits:uninstall', async (_event, kitId: string) => {
    console.log(`[KitStore] Uninstalling kit "${kitId}"`);
    let skillWatchingStopped = false;
    let skillWatchingRestarted = false;
    try {
      const skinPackUninstallResult = await skinPackKitLifecycle.uninstallIfHandled(kitId);
      if (skinPackUninstallResult !== undefined) {
        return skinPackUninstallResult;
      }

      const installedMap = getInstalledKitsMap(getStore());
      const kitRecord = installedMap[kitId];
      if (!kitRecord) {
        return { success: false, error: `Kit "${kitId}" is not installed` };
      }
      if (getRequiredKitIds?.().includes(kitId) === true) {
        return { success: false, error: t('enterpriseRequiredKitProtected') };
      }
      const requiredSkillIds = new Set(getRequiredSkillIds?.() ?? []);
      if ((kitRecord.skills?.skillIds ?? []).some(skillId => requiredSkillIds.has(skillId))) {
        return { success: false, error: t('enterpriseRequiredSkillKitUninstallBlocked') };
      }

      const skillManager = getSkillManager();
      skillManager.stopWatching();
      skillWatchingStopped = true;

      // Delete skill directories
      const root = getSkillsRoot();
      const stateMap = getStore().get<Record<string, {
        enabled: boolean;
        connectorInstalled?: boolean;
      }>>('skills_state') ?? {};
      const reservedBuiltInIds = typeof skillManager.listBuiltInSkillIds === 'function'
        ? skillManager.listBuiltInSkillIds()
        : new Set<string>();
      const sharedSkillIds = new Set(
        Object.entries(installedMap)
          .filter(([installedId]) => installedId !== kitId)
          .flatMap(([, record]) => skillIdsForRecord(record)),
      );
      const removableSkillIds = new Set(
        ownedSkillIdsForRecord(kitRecord).filter(skillId => (
          !requiredSkillIds.has(skillId)
          && !sharedSkillIds.has(skillId)
          && !findMatchingId(reservedBuiltInIds, skillId)
        )),
      );

      for (const skillId of removableSkillIds) {
        const skillDir = path.resolve(root, skillId);
        if (fs.existsSync(skillDir)) {
          try {
            fs.rmSync(skillDir, { recursive: true, force: true });
          } catch (err) {
            console.warn(`[KitStore] Failed to delete skill dir "${skillId}":`, err);
          }
        }
        delete stateMap[skillId];
      }

      // Update skills state
      getStore().set('skills_state', stateMap);

      // Remove kit record
      delete installedMap[kitId];
      getStore().set(KITS_INSTALLED_KEY, installedMap);

      if (kitId === ComputerUseKitId.BuiltIn) {
        removeComputerUseSkillArtifacts(getStore());
        // Without the kit record the MCP server is no longer resolved. Applying
        // that first lets OpenClaw dispose the running helper before its
        // runtime files are removed, without restarting the gateway.
        const syncResult = await syncOpenClawConfig({
          reason: 'computer-use-kit-uninstalled',
          expectedImpact: 'sync',
        });
        await uninstallComputerUseRuntime();
        if (!syncResult.success) {
          throw new Error(syncResult.error || 'OpenClaw config sync failed after Computer Use uninstall');
        }
      }
      // Notify
      skillManager.startWatching();
      skillWatchingRestarted = true;
      notifySkillsChanged();
      notifyKitsChanged();

      console.log(`[KitStore] Kit "${kitId}" uninstalled successfully`);
      return { success: true };
    } catch (error) {
      console.error(`[KitStore] Uninstall failed for kit "${kitId}":`, error);
      return { success: false, error: error instanceof Error ? error.message : 'Kit uninstallation failed' };
    } finally {
      if (skillWatchingStopped && !skillWatchingRestarted) {
        try {
          getSkillManager().startWatching();
        } catch (error) {
          console.warn('[KitStore] failed to restart skill watcher after uninstall:', error);
        }
      }
    }
  });

  ipcMain.handle(KitIpcChannel.SetEnabled, async (_event, params: { kitId: string; enabled: boolean }) => {
    try {
      const installedMap = getInstalledKitsMap(getStore());
      const kitRecord = installedMap[params.kitId];
      if (!kitRecord) {
        return { success: false, error: `Kit "${params.kitId}" is not installed` };
      }
      const skillIds = kitRecord.skills?.skillIds ?? [];
      const requiredSkillIds = new Set(getRequiredSkillIds?.() ?? []);
      if (!params.enabled && (
        getRequiredKitIds?.().includes(params.kitId) === true
        || skillIds.some(skillId => requiredSkillIds.has(skillId))
      )) {
        return { success: false, error: t('enterpriseRequiredKitCannotChange') };
      }

      const skillManager = getSkillManager();
      const availableSkills = new Map(skillManager.listSkills().map(skill => [skill.id, skill]));
      const activeSkillsByOtherKits = new Set(
        Object.entries(installedMap)
          .filter(([installedId, record]) => installedId !== params.kitId && record.enabled !== false)
          .flatMap(([, record]) => skillIdsForRecord(record)),
      );
      for (const skillId of skillIds) {
        const skill = availableSkills.get(skillId);
        if (!skill?.canDisable) continue;
        if (!params.enabled && (
          requiredSkillIds.has(skillId)
          || activeSkillsByOtherKits.has(skillId)
        )) {
          continue;
        }
        if (params.enabled && isCliConnectorId(skillId) && !skill.connectorInstalled) {
          // Enabling a plugin must never mark an unconnected CLI as installed.
          continue;
        }
        if (skill.enabled === params.enabled) continue;
        try {
          skillManager.setSkillEnabled(skillId, params.enabled);
        } catch (error) {
          console.warn(`[KitStore] Failed to update skill "${skillId}" state:`, error);
        }
      }
      kitRecord.enabled = params.enabled;
      installedMap[params.kitId] = kitRecord;
      getStore().set(KITS_INSTALLED_KEY, installedMap);
      notifySkillsChanged();
      notifyKitsChanged();
      await syncOpenClawConfig({ reason: params.enabled ? 'kit-enabled' : 'kit-disabled' });
      return { success: true, installed: installedMap };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to update kit state',
      };
    }
  });
}

import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { type Zippable,zipSync } from 'fflate';

import type {
  SkillSubmissionMode,
  SkillSubmissionRecord,
  SkillSubmissionRequest,
} from '../../shared/skills/constants';

const MAX_FILES = 1000;
const MAX_TOTAL_BYTES = 50 * 1024 * 1024;
const MAX_SINGLE_FILE_BYTES = 10 * 1024 * 1024;
const EXCLUDED_DIRECTORIES = new Set(['.git', 'node_modules', '__pycache__', '.cache', '.codex']);
const EXCLUDED_FILES = new Set([
  '.DS_Store',
  'Thumbs.db',
  '.env',
  'accounts.json',
  'credentials.json',
  'tokens.json',
]);
const EXCLUDED_FILE_PATTERNS = [
  /^\.env\./iu,
  /\.(?:key|pem|p12|pfx|log)$/iu,
];

const shouldExcludeFile = (name: string): boolean => (
  EXCLUDED_FILES.has(name)
  || name.startsWith('.env.')
  || EXCLUDED_FILE_PATTERNS.some(pattern => pattern.test(name))
);

export const buildSkillSubmissionArchive = (skillDir: string): Buffer => {
  const root = fs.realpathSync(skillDir);
  const files: Zippable = {};
  let totalFiles = 0;
  let totalBytes = 0;
  const visit = (dir: string, relativeDir: string): void => {
    const entries = fs.readdirSync(dir, { withFileTypes: true })
      .sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const absolute = path.join(dir, entry.name);
      const relative = relativeDir ? `${relativeDir}/${entry.name}` : entry.name;
      if (!path.resolve(absolute).startsWith(`${root}${path.sep}`)) continue;
      if (entry.isDirectory()) {
        if (EXCLUDED_DIRECTORIES.has(entry.name)) continue;
        visit(absolute, relative);
        continue;
      }
      if (!entry.isFile() || shouldExcludeFile(entry.name)) continue;
      const stat = fs.statSync(absolute);
      if (stat.size > MAX_SINGLE_FILE_BYTES) {
        throw new Error(`Skill file is too large to submit: ${relative}`);
      }
      totalFiles += 1;
      totalBytes += stat.size;
      if (totalFiles > MAX_FILES) throw new Error('Skill contains too many files to submit');
      if (totalBytes > MAX_TOTAL_BYTES) throw new Error('Skill is too large to submit');
      files[relative] = new Uint8Array(fs.readFileSync(absolute));
    }
  };
  visit(root, '');
  if (totalFiles === 0) throw new Error('Skill folder has no submittable files');
  return Buffer.from(zipSync(files, { level: 6 }));
};

interface Envelope<T> {
  code: number;
  message?: string;
  data: T;
}

const requestJson = async <T>(
  fetchWithAuth: (url: string, options?: RequestInit) => Promise<Response>,
  url: string,
  options?: RequestInit,
): Promise<T> => {
  const response = await fetchWithAuth(url, options);
  const payload = await response.json().catch((): null => null) as Envelope<T> | null;
  if (!response.ok || !payload || payload.code !== 0) {
    throw new Error(payload?.message || `Request failed (${response.status})`);
  }
  return payload.data;
};

export interface SubmitSkillToStoreDeps {
  fetchWithAuth: (url: string, options?: RequestInit) => Promise<Response>;
  getServerBaseUrl: () => string;
}

export interface SubmitSkillToStoreInput {
  skillDir: string;
  localVersion?: string;
  localRevision?: number;
  request: SkillSubmissionRequest;
  baseVersion?: string | null;
}

export const submitSkillToStore = async (
  deps: SubmitSkillToStoreDeps,
  input: SubmitSkillToStoreInput,
): Promise<SkillSubmissionRecord> => {
  const archive = buildSkillSubmissionArchive(input.skillDir);
  const mode: SkillSubmissionMode = input.request.mode;
  const baseUrl = deps.getServerBaseUrl().replace(/\/+$/u, '');
  const payload = {
    requestId: input.request.requestId || randomUUID(),
    mode,
    sourceSkillId: mode === 'update' ? input.request.skillId : undefined,
    requestedName: input.request.requestedName,
    requestedNameEn: input.request.requestedNameEn,
    description: input.request.description,
    descriptionEn: input.request.descriptionEn,
    submitterNote: input.request.submitterNote,
    baseVersion: mode === 'update' ? (input.baseVersion ?? undefined) : undefined,
    localVersion: input.localVersion,
    localRevision: input.localRevision,
    archiveBase64: archive.toString('base64'),
  };
  return requestJson<SkillSubmissionRecord>(deps.fetchWithAuth, `${baseUrl}/api/skill-submissions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
};

export const listSkillSubmissions = async (
  deps: SubmitSkillToStoreDeps,
): Promise<SkillSubmissionRecord[]> => {
  const baseUrl = deps.getServerBaseUrl().replace(/\/+$/u, '');
  const data = await requestJson<{ submissions: SkillSubmissionRecord[] }>(
    deps.fetchWithAuth,
    `${baseUrl}/api/skill-submissions`,
  );
  return data.submissions ?? [];
};

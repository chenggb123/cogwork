import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { unzipSync } from 'fflate';
import { afterEach, expect, test, vi } from 'vitest';

import {
  buildSkillSubmissionArchive,
  listSkillSubmissions,
  submitSkillToStore,
} from './skillSubmission';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

const createSkillDir = (): string => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-submit-'));
  dirs.push(root);
  fs.writeFileSync(path.join(root, 'SKILL.md'), '# Writer\n');
  fs.mkdirSync(path.join(root, 'scripts'));
  fs.writeFileSync(path.join(root, 'scripts', 'run.sh'), 'echo ok\n');
  fs.writeFileSync(path.join(root, '.env'), 'SECRET=1\n');
  fs.writeFileSync(path.join(root, '.env.local'), 'SECRET=2\n');
  fs.writeFileSync(path.join(root, 'accounts.json'), '{"token":"x"}\n');
  fs.writeFileSync(path.join(root, 'private.key'), 'key\n');
  fs.mkdirSync(path.join(root, 'node_modules', 'pkg'), { recursive: true });
  fs.writeFileSync(path.join(root, 'node_modules', 'pkg', 'index.js'), '');
  return root;
};

test('builds a deterministic archive without credentials, caches or dependency folders', () => {
  const skillDir = createSkillDir();
  const first = buildSkillSubmissionArchive(skillDir);
  const second = buildSkillSubmissionArchive(skillDir);
  expect(first.equals(second)).toBe(true);
  const entries = Object.keys(unzipSync(new Uint8Array(first))).sort();
  expect(entries).toEqual(['SKILL.md', 'scripts/run.sh']);
});

test('sends submission metadata and parses envelope responses', async () => {
  const skillDir = createSkillDir();
  const submission = {
    id: 'sub-1',
    requestId: 'req-1',
    mode: 'update',
    sourceSkillId: 'store-writer',
    requestedName: 'Writer',
    status: 'pending',
    scanStatus: 'passed',
  };
  const fetchWithAuth = vi.fn(async (_url: string, options?: RequestInit) => {
    if (options?.method === 'POST') {
      return new Response(JSON.stringify({ code: 0, message: 'ok', data: submission }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ code: 0, message: 'ok', data: { submissions: [submission] } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
  const deps = { fetchWithAuth, getServerBaseUrl: () => 'https://server.example/' };

  const result = await submitSkillToStore(deps, {
    skillDir,
    localVersion: '1.2.0+local.1',
    localRevision: 1,
    baseVersion: '1.2.0',
    request: {
      requestId: 'req-1',
      skillId: 'store-writer',
      mode: 'update',
      requestedName: 'Writer',
      submitterNote: 'Fixed instructions',
    },
  });
  expect(result).toMatchObject({ id: 'sub-1', status: 'pending' });
  const [url, options] = fetchWithAuth.mock.calls[0] as [string, RequestInit];
  expect(url).toBe('https://server.example/api/skill-submissions');
  const body = JSON.parse(String(options.body)) as Record<string, unknown>;
  expect(body).toMatchObject({
    requestId: 'req-1',
    mode: 'update',
    sourceSkillId: 'store-writer',
    requestedName: 'Writer',
    baseVersion: '1.2.0',
    localRevision: 1,
  });
  expect(typeof body.archiveBase64).toBe('string');

  const listed = await listSkillSubmissions(deps);
  expect(listed).toEqual([submission]);
  expect(fetchWithAuth.mock.calls[1]?.[0]).toBe('https://server.example/api/skill-submissions');
});

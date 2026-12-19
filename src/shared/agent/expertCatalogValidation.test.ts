import { describe, expect, test } from 'vitest';

import { DefaultAgentAvatarIcon } from './avatar';
import { createExpertCatalogFixture, ExpertFixtureId } from './expertCatalogFixture';
import { parseExpertCatalog, parseExpertStoreManifest } from './expertCatalogValidation';

describe('expert catalog protocol', () => {
  test('accepts bilingual remote content and ignores unexpected fields', () => {
    const fixture = createExpertCatalogFixture();
    expect(parseExpertCatalog({ ...fixture, ignored: true })).toEqual(fixture);
  });

  test.each([
    ['schema', (value: any) => { value.schemaVersion = 99; }],
    ['duplicate ID', (value: any) => { value.experts.push(value.experts[0]); }],
    ['reserved ID', (value: any) => { value.experts[0].id = 'main'; }],
    ['missing translation', (value: any) => { value.experts[0].nameEn = ''; }],
    ['missing starters', (value: any) => { value.experts[0].starterPrompts = []; }],
    ['unknown category', (value: any) => { value.experts[0].category = 'missing'; }],
    ['dangling featured ID', (value: any) => { value.scenarios[0].expertIds = ['missing']; }],
    ['duplicate featured ID', (value: any) => { value.scenarios[0].expertIds = [ExpertFixtureId.Data, ExpertFixtureId.Data]; }],
    ['arbitrary CSS', (value: any) => { value.scenarios[0].accent = 'url(https://example.com)'; }],
    ['path traversal', (value: any) => { value.experts[0].skillIds = ['../private']; }],
    ['oversized prompt', (value: any) => { value.experts[0].systemPrompt = 'x'.repeat(50001); }],
  ])('rejects %s', (_name, mutate) => {
    const fixture = createExpertCatalogFixture();
    mutate(fixture);
    expect(() => parseExpertCatalog(fixture)).toThrow();
  });

  test('invalid avatars fall back without losing usable expert content', () => {
    const fixture = createExpertCatalogFixture();
    fixture.experts[0].icon = 'file:///private/avatar.png';
    expect(parseExpertCatalog(fixture).experts[0].icon).toBe(DefaultAgentAvatarIcon);
  });

  test('accepts one optional child category level and rejects invalid hierarchy', () => {
    const catalog = createExpertCatalogFixture();
    catalog.categories.push({
      id: 'fixture-data-child',
      parentId: 'fixture-research',
      label: { zh: '数据分析', en: 'Data analysis' },
    });
    expect(parseExpertCatalog(catalog).categories).toContainEqual({
      id: 'fixture-data-child',
      parentId: 'fixture-research',
      label: { zh: '数据分析', en: 'Data analysis' },
    });
    for (const parentId of ['missing', 'fixture-data-child']) {
      catalog.categories[catalog.categories.length - 1]!.parentId = parentId;
      expect(() => parseExpertCatalog(catalog)).toThrow('Unknown expert parent category');
    }
    catalog.categories.push({
      id: 'fixture-grandchild',
      parentId: 'fixture-data-child',
      label: { zh: '三级', en: 'Third level' },
    });
    catalog.categories[catalog.categories.length - 2]!.parentId = 'fixture-research';
    expect(() => parseExpertCatalog(catalog)).toThrow('Only two expert category levels are supported');
  });

  test('round-trips optional per-expert revisions without changing the v1 catalog contract', () => {
    const catalog = createExpertCatalogFixture();
    expect(parseExpertCatalog(catalog).experts[0].revision).toBeUndefined();
    const expert = catalog.experts[0];
    expect(parseExpertCatalog({ ...catalog, experts: catalog.experts.map(item => ({ ...item, revision: 2 })) })
      .experts[0].revision).toBe(2);
    for (const revision of [0, -1, 1.5, '2', null]) {
      expect(() => parseExpertCatalog({ ...catalog, experts: [{ ...expert, revision }, ...catalog.experts.slice(1)] }))
        .toThrow('Invalid expert revision');
    }
  });

  test.each([
    [true, true],
    [false, false],
    ['true', undefined],
  ])('parses the optional NEW badge flag %s as %s', (configuredValue, expectedValue) => {
    const catalog = createExpertCatalogFixture();
    const [expert, ...otherExperts] = catalog.experts;
    const parsed = parseExpertCatalog({ ...catalog, experts: [{ ...expert, isNew: configuredValue }, ...otherExperts] });

    expect(parsed.experts[0].isNew).toBe(expectedValue);
    expect(parsed.experts.slice(1)).toEqual(otherExperts);
  });

  test('round-trips optional expert type, version and origin metadata', () => {
    const catalog = createExpertCatalogFixture();
    const [expert, ...otherExperts] = catalog.experts;
    const parsed = parseExpertCatalog({
      ...catalog,
      experts: [
        { ...expert, expertType: 'team', version: 'v2.1.0', origin: 'builtin' },
        ...otherExperts,
      ],
    });
    expect(parsed.experts[0]).toMatchObject({
      expertType: 'team',
      version: '2.1.0',
      origin: 'builtin',
    });
    for (const expertType of ['swarm', 1]) {
      expect(() => parseExpertCatalog({
        ...catalog,
        experts: [{ ...expert, expertType }, ...otherExperts],
      })).toThrow('Invalid expert type');
    }
    for (const version of ['', '1 0', 'v', 'x'.repeat(41), 2]) {
      expect(() => parseExpertCatalog({
        ...catalog,
        experts: [{ ...expert, version }, ...otherExperts],
      })).toThrow('Invalid expert version');
    }
    expect(() => parseExpertCatalog({
      ...catalog,
      experts: [{ ...expert, origin: 'community' }, ...otherExperts],
    })).toThrow('Invalid expert origin');
  });

  test('round-trips optional enterprise model and collaboration policy', () => {
    const catalog = createExpertCatalogFixture();
    const [expert, ...otherExperts] = catalog.experts;
    const parsed = parseExpertCatalog({
      ...catalog,
      experts: [{
        ...expert,
        modelSelectionMode: 'explicit',
        model: 'qwen4-35b-a3b-ud-q4_k_xl',
        thinkingLevel: 'high',
        subagentCollaborationMode: 'disabled',
        memoryEnabled: false,
      }, ...otherExperts],
    });
    expect(parsed.experts[0]).toMatchObject({
      modelSelectionMode: 'explicit',
      model: 'qwen4-35b-a3b-ud-q4_k_xl',
      thinkingLevel: 'high',
      subagentCollaborationMode: 'disabled',
      memoryEnabled: false,
    });
    expect(() => parseExpertCatalog({
      ...catalog,
      experts: [{ ...expert, modelSelectionMode: 'explicit' }, ...otherExperts],
    })).toThrow('Explicit expert model selection requires a model');
    expect(() => parseExpertCatalog({
      ...catalog,
      experts: [{ ...expert, thinkingLevel: 'extreme' }, ...otherExperts],
    })).toThrow('Invalid expert thinking level');
    expect(() => parseExpertCatalog({
      ...catalog,
      experts: [{ ...expert, subagentCollaborationMode: 'custom' }, ...otherExperts],
    })).toThrow('Invalid expert collaboration mode');
  });

  test('round-trips bounded expert team members and rejects malformed member data', () => {
    const catalog = createExpertCatalogFixture();
    const [expert, ...otherExperts] = catalog.experts;
    const parsed = parseExpertCatalog({
      ...catalog,
      experts: [
        {
          ...expert,
          expertType: 'team',
          teamMembers: [
            {
              name: { zh: '架构师', en: 'Architect' },
              role: { zh: '系统设计', en: 'System design' },
            },
            { name: { zh: '审查员', en: 'Reviewer' } },
          ],
        },
        ...otherExperts,
      ],
    });
    expect(parsed.experts[0].teamMembers).toEqual([
      {
        name: { zh: '架构师', en: 'Architect' },
        role: { zh: '系统设计', en: 'System design' },
      },
      { name: { zh: '审查员', en: 'Reviewer' } },
    ]);
    for (const teamMembers of [
      'invalid',
      [{ name: { zh: '', en: 'Architect' } }],
      Array.from({ length: 21 }, () => ({ name: { zh: '成员', en: 'Member' } })),
      [{ name: { zh: '成员', en: 'Member' }, role: { zh: '', en: 'Role' } }],
    ]) {
      expect(() => parseExpertCatalog({
        ...catalog,
        experts: [{ ...expert, expertType: 'team', teamMembers }, ...otherExperts],
      })).toThrow();
    }
  });

  test('manifest permits only supported HTTPS CDN assets and a SHA-256 digest', () => {
    const manifest = { schemaVersion: 1, version: 'v1', catalogUrl: 'https://ydhardwarecommon.nosdn.127.net/catalog.json', sha256: 'a'.repeat(64) };
    expect(parseExpertStoreManifest(manifest)).toEqual(manifest);
    for (const catalogUrl of ['http://ydhardwarecommon.nosdn.127.net/a.json', 'https://localhost/a.json', 'https://ydhardwarecommon.nosdn.127.net.evil.test/a.json', 'https://user:pass@ydhardwarecommon.nosdn.127.net/a.json']) {
      expect(() => parseExpertStoreManifest({ ...manifest, catalogUrl })).toThrow();
    }
    expect(() => parseExpertStoreManifest({ ...manifest, sha256: 'invalid' })).toThrow();
  });
});

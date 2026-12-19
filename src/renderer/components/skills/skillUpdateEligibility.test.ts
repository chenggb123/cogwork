import { describe, expect, test } from 'vitest';

import {
  type LocalResourceInstance,
  LocalResourceKind,
  LocalResourceOrigin,
  LocalResourceStatus,
} from '../../../shared/resources/localInstances';
import type { MarketplaceSkill, Skill } from '../../types/skill';
import {
  buildStoreSkillUpdateItems,
  canCheckSkillUpdates,
  resolveSkillCapabilityMenuKind,
  resolveSkillInstallOrigin,
  SkillCapabilityMenuKind,
  SkillInstallOrigin,
} from './skillUpdateEligibility';

const skill = (id: string, overrides: Partial<Skill> = {}): Skill => ({
  id,
  name: id,
  description: '',
  enabled: true,
  isOfficial: false,
  isBuiltIn: false,
  updatedAt: 1,
  prompt: '',
  skillPath: `/skills/${id}/SKILL.md`,
  version: '1.0.0',
  ...overrides,
});

const instance = (
  id: string,
  origin: LocalResourceInstance['origin'],
  overrides: Partial<LocalResourceInstance> = {},
): LocalResourceInstance => ({
  kind: LocalResourceKind.Skill,
  id,
  origin,
  forkedFromStoreId: '',
  baseStoreVersion: '1.0.0',
  templateId: id,
  templateVersion: '1.0.0',
  installedVersion: '1.0.0',
  availableVersion: '',
  localRevision: 1,
  contentHash: 'hash',
  installPath: `/skills/${id}`,
  localModified: false,
  enabled: true,
  securityStatus: 'safe',
  status: LocalResourceStatus.Installed,
  credentialOwner: 'member',
  authMode: '',
  credentialRef: '',
  gatewayConnectionId: '',
  minClientVersion: '',
  blockedVersions: [],
  allowLocalModify: true,
  lastCheckedAt: null,
  installedAt: 1,
  updatedAt: 1,
  ...overrides,
});

const marketplaceSkill = (id: string, version: string): MarketplaceSkill => ({
  id,
  name: id,
  description: '',
  url: `https://store.example/${id}.zip`,
  version,
  source: { from: 'Cogwork', url: '' },
});

describe('skill update eligibility', () => {
  test('only untouched store-owned skills can check for updates', () => {
    const storeSkill = skill('store-skill', { isOfficial: true });
    const personalSkill = skill('personal-skill');
    const forkedSkill = skill('forked-skill', { isOfficial: true });

    expect(resolveSkillInstallOrigin(storeSkill, instance('store-skill', LocalResourceOrigin.Store)))
      .toBe(SkillInstallOrigin.Store);
    expect(canCheckSkillUpdates(storeSkill, instance('store-skill', LocalResourceOrigin.Store)))
      .toBe(true);
    expect(canCheckSkillUpdates(personalSkill, instance('personal-skill', LocalResourceOrigin.Personal)))
      .toBe(false);
    expect(canCheckSkillUpdates(
      forkedSkill,
      instance('forked-skill', LocalResourceOrigin.Personal, {
        forkedFromStoreId: 'store-skill',
        localModified: true,
      }),
    )).toBe(false);
  });

  test('built-in skills follow the desktop release and never enter manual updates', () => {
    const builtIn = skill('bundled', { isBuiltIn: true, isOfficial: true });
    expect(resolveSkillInstallOrigin(builtIn)).toBe(SkillInstallOrigin.BuiltIn);
    expect(canCheckSkillUpdates(builtIn)).toBe(false);
    expect(resolveSkillCapabilityMenuKind(builtIn)).toBe(SkillCapabilityMenuKind.None);
  });

  test('maps personal skills to open-directory actions and store skills to the full store menu', () => {
    const personal = skill('personal');
    const storeSkill = skill('store', { isOfficial: true });

    expect(resolveSkillCapabilityMenuKind(
      personal,
      instance('personal', LocalResourceOrigin.Personal),
    )).toBe(SkillCapabilityMenuKind.Local);
    expect(resolveSkillCapabilityMenuKind(
      storeSkill,
      instance('store', LocalResourceOrigin.Store),
    )).toBe(SkillCapabilityMenuKind.Store);
  });

  test('builds update results only from store-owned skills', () => {
    const items = buildStoreSkillUpdateItems(
      [
        skill('store-a', { name: 'Store A', version: '1.0.0' }),
        skill('store-b', { name: 'Store B', version: '2.0.0' }),
        skill('personal', { name: 'Personal', version: '1.0.0' }),
        skill('bundled', { name: 'Bundled', isBuiltIn: true, version: '1.0.0' }),
      ],
      [marketplaceSkill('store-a', '1.2.0'), marketplaceSkill('store-b', '2.0.0'), marketplaceSkill('personal', '9.0.0')],
      {
        'store-a': instance('store-a', LocalResourceOrigin.Store),
        'store-b': instance('store-b', LocalResourceOrigin.Store, { installedVersion: '2.0.0' }),
        personal: instance('personal', LocalResourceOrigin.Personal),
      },
    );

    expect(items.map(item => item.skill.id)).toEqual(['store-a', 'store-b']);
    expect(items[0]).toMatchObject({
      installedVersion: '1.0.0',
      availableVersion: '1.2.0',
      hasUpdate: true,
    });
    expect(items[1]).toMatchObject({
      installedVersion: '2.0.0',
      availableVersion: '2.0.0',
      hasUpdate: false,
    });
  });

  test('prefers the persisted installed version over an empty skill version', () => {
    const items = buildStoreSkillUpdateItems(
      [skill('store-a', { version: '' })],
      [marketplaceSkill('store-a', '1.0.3b8')],
      { 'store-a': instance('store-a', LocalResourceOrigin.Store, { installedVersion: '1.0.0' }) },
    );

    expect(items[0]).toMatchObject({
      installedVersion: '1.0.0',
      availableVersion: '1.0.3b8',
      hasUpdate: true,
    });
  });
});

import { parseModelThinkingLevel } from '../providers/modelThinking';
import { DefaultAgentAvatarIcon, parseAgentAvatarIcon, parseAgentAvatarImageUrl } from './avatar';
import { AgentModelSelectionMode, SubagentCollaborationMode } from './constants';
import { isExpertAssetUrl } from './expertAssets';
import {
  type ExpertCatalog,
  ExpertCatalogSchemaVersion,
  ExpertOrigin,
  ExpertScenarioAccent,
  type ExpertStoreManifest,
  type ExpertTeamMember,
  ExpertType,
  type LocalizedExpertText,
} from './presets';

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected expert configuration object');
  return value as Record<string, unknown>;
}

function text(value: unknown, max = 1000): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error('Invalid expert text');
  return value.trim();
}

function id(value: unknown): string {
  const result = text(value, 100);
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(result) || result === 'main') throw new Error('Invalid expert identifier');
  return result;
}

function list(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max) throw new Error('Invalid expert list');
  return value;
}

function localized(value: unknown, max = 1000): LocalizedExpertText {
  const item = object(value);
  return { zh: text(item.zh, max), en: text(item.en, max) };
}

function unique(values: string[]): Set<string> {
  const result = new Set(values);
  if (result.size !== values.length) throw new Error('Duplicate expert identifier');
  return result;
}

export function parseExpertStoreManifest(value: unknown): ExpertStoreManifest {
  const item = object(value);
  if (item.schemaVersion !== ExpertCatalogSchemaVersion) throw new Error('Unsupported expert manifest schema');
  const catalogUrl = text(item.catalogUrl, 2048);
  const sha256 = text(item.sha256, 64);
  if (!isExpertAssetUrl(catalogUrl) || !/^[a-f0-9]{64}$/.test(sha256)) throw new Error('Invalid expert manifest asset');
  return { schemaVersion: ExpertCatalogSchemaVersion, version: text(item.version, 100), catalogUrl, sha256 };
}

export function parseExpertCatalog(value: unknown): ExpertCatalog {
  const item = object(value);
  if (item.schemaVersion !== ExpertCatalogSchemaVersion) throw new Error('Unsupported expert catalog schema');
  const categories = list(item.categories, 100).map(value => {
    const category = object(value);
    const categoryId = id(category.id);
    const parentId = category.parentId === undefined || category.parentId === null
      ? undefined
      : id(category.parentId);
    return {
      id: categoryId,
      ...(parentId ? { parentId } : {}),
      label: localized(category.label, 100),
    };
  });
  const categoryIds = unique(categories.map(category => category.id));
  const categoryById = new Map(categories.map(category => [category.id, category]));
  for (const category of categories) {
    if (!category.parentId) continue;
    if (category.parentId === category.id || !categoryIds.has(category.parentId)) {
      throw new Error('Unknown expert parent category');
    }
    if (categoryById.get(category.parentId)?.parentId) {
      throw new Error('Only two expert category levels are supported');
    }
  }
  const experts = list(item.experts, 1000).map(value => {
    const expert = object(value);
    const category = id(expert.category);
    if (!categoryIds.has(category)) throw new Error('Unknown expert category');
    const tags = list(expert.tags, 20).map(value => localized(value, 100));
    const starterPrompts = list(expert.starterPrompts, 12).map(value => localized(value, 4000));
    if (!tags.length || !starterPrompts.length) throw new Error('Missing expert discovery content');
    const icon = typeof expert.icon === 'string' ? expert.icon.trim() : '';
    // Missing/retired avatars should not make an otherwise usable catalog unavailable.
    const normalizedIcon = parseAgentAvatarIcon(icon) || parseAgentAvatarImageUrl(icon) ? icon : DefaultAgentAvatarIcon;
    const skillIds = list(expert.skillIds, 50).map(id);
    unique(skillIds);
    const revision = expert.revision;
    if (revision !== undefined && (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1)) {
      throw new Error('Invalid expert revision');
    }
    const rawExpertType = expert.expertType;
    let expertType: ExpertType | undefined;
    if (rawExpertType !== undefined) {
      if (rawExpertType !== ExpertType.Agent && rawExpertType !== ExpertType.Team) {
        throw new Error('Invalid expert type');
      }
      expertType = rawExpertType as ExpertType;
    }
    const rawOrigin = expert.origin;
    let origin: ExpertOrigin | undefined;
    if (rawOrigin !== undefined) {
      if (rawOrigin !== ExpertOrigin.Enterprise && rawOrigin !== ExpertOrigin.Builtin) {
        throw new Error('Invalid expert origin');
      }
      origin = rawOrigin as ExpertOrigin;
    }
    let version: string | undefined;
    if (expert.version !== undefined) {
      if (typeof expert.version !== 'string' || expert.version.length > 40) {
        throw new Error('Invalid expert version');
      }
      version = expert.version.trim().replace(/^v/iu, '');
      if (!version || !/^[0-9A-Za-z][0-9A-Za-z._-]*$/u.test(version)) {
        throw new Error('Invalid expert version');
      }
    }
    let teamMembers: ExpertTeamMember[] | undefined;
    if (expert.teamMembers !== undefined) {
      teamMembers = list(expert.teamMembers, 20).map(value => {
        const member = object(value);
        const name = localized(member.name, 80);
        const role = member.role === undefined ? undefined : localized(member.role, 80);
        return { name, ...(role ? { role } : {}) };
      });
      if (teamMembers.length === 0) teamMembers = undefined;
    }
    let modelSelectionMode: AgentModelSelectionMode | undefined;
    if (expert.modelSelectionMode !== undefined) {
      if (expert.modelSelectionMode !== AgentModelSelectionMode.Inherit
        && expert.modelSelectionMode !== AgentModelSelectionMode.Explicit) {
        throw new Error('Invalid expert model selection mode');
      }
      modelSelectionMode = expert.modelSelectionMode;
    }
    let model: string | undefined;
    if (expert.model !== undefined) {
      if (typeof expert.model !== 'string' || expert.model.length > 200) {
        throw new Error('Invalid expert model');
      }
      model = expert.model.trim() || undefined;
    }
    if (modelSelectionMode === AgentModelSelectionMode.Explicit && !model) {
      throw new Error('Explicit expert model selection requires a model');
    }
    let thinkingLevel: ReturnType<typeof parseModelThinkingLevel>;
    if (expert.thinkingLevel !== undefined && expert.thinkingLevel !== '') {
      thinkingLevel = parseModelThinkingLevel(expert.thinkingLevel);
      if (!thinkingLevel) throw new Error('Invalid expert thinking level');
    }
    let subagentCollaborationMode: SubagentCollaborationMode | undefined;
    if (expert.subagentCollaborationMode !== undefined) {
      if (expert.subagentCollaborationMode !== SubagentCollaborationMode.All
        && expert.subagentCollaborationMode !== SubagentCollaborationMode.Disabled) {
        throw new Error('Invalid expert collaboration mode');
      }
      subagentCollaborationMode = expert.subagentCollaborationMode;
    }
    let memoryEnabled: boolean | undefined;
    if (expert.memoryEnabled !== undefined) {
      if (typeof expert.memoryEnabled !== 'boolean') {
        throw new Error('Invalid expert memory policy');
      }
      memoryEnabled = expert.memoryEnabled;
    }
    let minClientVersion: string | null | undefined;
    if (expert.minClientVersion !== undefined) {
      if (expert.minClientVersion === null || expert.minClientVersion === '') {
        minClientVersion = null;
      } else if (typeof expert.minClientVersion === 'string'
        && expert.minClientVersion.length <= 40) {
        minClientVersion = expert.minClientVersion.trim() || null;
      } else {
        throw new Error('Invalid expert minimum client version');
      }
    }
    let blockedVersions: string[] | undefined;
    if (expert.blockedVersions !== undefined) {
      if (!Array.isArray(expert.blockedVersions) || expert.blockedVersions.length > 50) {
        throw new Error('Invalid expert blocked versions');
      }
      blockedVersions = expert.blockedVersions.map(value => {
        if (typeof value !== 'string' || !value.trim() || value.trim().length > 40) {
          throw new Error('Invalid expert blocked version');
        }
        return value.trim();
      });
    }
    let allowLocalModify: boolean | undefined;
    if (expert.allowLocalModify !== undefined) {
      if (typeof expert.allowLocalModify !== 'boolean') {
        throw new Error('Invalid expert local modification policy');
      }
      allowLocalModify = expert.allowLocalModify;
    }
    return {
      id: id(expert.id), category, tags, starterPrompts, icon: normalizedIcon, skillIds,
      ...(typeof expert.isNew === 'boolean' ? { isNew: expert.isNew } : {}),
      ...(typeof revision === 'number' ? { revision } : {}),
      ...(expertType ? { expertType } : {}),
      ...(teamMembers ? { teamMembers } : {}),
      ...(modelSelectionMode ? { modelSelectionMode } : {}),
      ...(model ? { model } : {}),
      ...(thinkingLevel ? { thinkingLevel } : {}),
      ...(subagentCollaborationMode ? { subagentCollaborationMode } : {}),
      ...(memoryEnabled !== undefined ? { memoryEnabled } : {}),
      ...(minClientVersion !== undefined ? { minClientVersion } : {}),
      ...(blockedVersions !== undefined ? { blockedVersions } : {}),
      ...(allowLocalModify !== undefined ? { allowLocalModify } : {}),
      ...(version ? { version } : {}),
      ...(origin ? { origin } : {}),
      name: text(expert.name, 100), nameEn: text(expert.nameEn, 100),
      description: text(expert.description), descriptionEn: text(expert.descriptionEn),
      identity: text(expert.identity, 4000), identityEn: text(expert.identityEn, 4000),
      systemPrompt: text(expert.systemPrompt, 50000), systemPromptEn: text(expert.systemPromptEn, 50000),
    };
  });
  const expertIds = unique(experts.map(expert => expert.id));
  const accents = new Set<string>(Object.values(ExpertScenarioAccent));
  const scenarios = list(item.scenarios, 100).map(value => {
    const scenario = object(value);
    const ids = list(scenario.expertIds, 12).map(id);
    if (!ids.length || ids.some(id => !expertIds.has(id))) throw new Error('Unknown featured expert');
    unique(ids);
    const accent = text(scenario.accent, 30);
    if (!accents.has(accent)) throw new Error('Unknown expert scenario accent');
    return { id: id(scenario.id), title: localized(scenario.title, 100), description: localized(scenario.description),
      accent: accent as ExpertScenarioAccent, expertIds: ids };
  });
  unique(scenarios.map(scenario => scenario.id));
  return { schemaVersion: ExpertCatalogSchemaVersion, version: text(item.version, 100), categories, scenarios, experts };
}

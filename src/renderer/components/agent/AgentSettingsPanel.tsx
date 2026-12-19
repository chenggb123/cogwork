import {
  ArrowTopRightOnSquareIcon,
  ChatBubbleLeftRightIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import {
  AgentDraftErrorCode,
  AgentDraftLanguage,
  AgentDraftMode,
  AgentLegacyIdentityCleanupStatus,
  AgentModelSelectionMode,
  AgentRulePolishDirective,
  AgentSource,
  AgentUiEvent,
  normalizeSubagentCollaborationMode,
  SubagentCollaborationMode,
} from '@shared/agent';
import { ProviderName } from '@shared/providers';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';

import { agentService } from '../../services/agent';
import { applyImBindingChanges, getAgentImPlatforms, getBoundImKeys } from '../../services/agentImBindings';
import { saveAgentOnboardingMeta } from '../../services/agentOnboarding';
import { coworkService } from '../../services/cowork';
import { i18nService } from '../../services/i18n';
import { imService } from '../../services/im';
import { LogReporterAction, reportYdAnalyzer } from '../../services/logReporter';
import { resolveThinkingLevelForModel } from '../../services/modelThinkingLevelMemory';
import { captureExpertModelSelection } from '../../services/newTaskModelSelection';
import { type RootState, store } from '../../store';
import type { Model } from '../../store/slices/modelSlice';
import type { Agent } from '../../types/agent';
import type { InstalledKit } from '../../types/kit';
import type { IMGatewayConfig } from '../../types/im';
import type { Skill } from '../../types/skill';
import { getAgentDisplayName, isDefaultAgentId, usesManagedPresetAvatar } from '../../utils/agentDisplay';
import { resolveOpenClawModelRef, toOpenClawModelRef } from '../../utils/openclawModelRef';
import { emitErrorToast } from '../../utils/toast';
import Modal from '../common/Modal';
import ComposeIcon from '../icons/ComposeIcon';
import SidebarToggleIcon from '../icons/SidebarToggleIcon';
import TrashIcon from '../icons/TrashIcon';
import ModelSelector from '../ModelSelector';
import {
  SETTINGS_DESCRIPTION_TEXT,
  SETTINGS_ITEM_TITLE_TEXT,
} from '../settings/settingsTypography';
import { MODAL_OVERLAY_CLASS, MODAL_SURFACE_CLASS } from '../ui/overlayStyles';
import { MAC_TRAFFIC_LIGHT_INSET_CLASS } from '../window/windowZoom';
import AgentAvatarPicker from './AgentAvatarPicker';
import {
  AgentCapabilitiesSummaryKind,
  hasAgentSkillIdsChanged,
  resolveAgentCapabilitiesSummary,
  resolveEffectiveAgentSkillIds,
  resolveInitialAgentSkillIds,
} from './agentCapabilitiesHelpers';
import {
  countSelectedCollaborators,
  getDisplayedCollaboratorIds,
  hasCollaborationChanged,
  isRestrictedCollaborationMode,
  pruneUnavailableCollaboratorIds,
  resolveCollaborationPayloadOnSave,
  selectCollaborationScope,
  toggleCollaboratorAgent,
} from './agentCollaborationHelpers';
import AgentCollaborationSettings from './AgentCollaborationSettings';
import AgentConfirmDialog from './AgentConfirmDialog';
import { formatAgentDraftError } from './agentDraftErrors';
import {
  AGENT_DESCRIPTION_INPUT_CLASS,
  AGENT_HEADER_FIELDS_CLASS,
  AGENT_HEADER_IDENTITY_CLASS,
  AGENT_NAME_INPUT_CLASS,
} from './agentHeaderStyles';
import AgentImBindingList from './AgentImBindingList';
import {
  type AgentRuleTemplateOption,
  deriveUnifiedInstructions,
  resolveDescriptionOnAutoFill,
  resolvePersonaFilesOnSave,
  RulesUndoSource,
  UnifiedInstructionSource,
} from './agentPersonaHelpers';
import AgentRulesToolbar from './AgentRulesToolbar';
import AgentSkillSelector from './AgentSkillSelector';
import AgentWorkingDirectoryField from './AgentWorkingDirectoryField';
import {
  AgentConfirmDialogVariant,
  AgentPersonaFileTab,
  AgentSettingsDiscardTarget,
} from './constants';

type AgentSettingsActionType =
  | 'open'
  | 'close'
  | 'ai_polish'
  | 'save_submit'
  | 'save_success'
  | 'save_failed'
  | 'discard_confirm_open'
  | 'discard_confirm_submit'
  | 'discard_confirm_cancel';

const AGENT_SETTINGS_ANALYTICS_SOURCE = 'agent_settings_panel';

const serializeAnalyticsList = (values: string[]): string | undefined => {
  const normalizedValues = values.map(value => value.trim()).filter(Boolean);
  return normalizedValues.length > 0 ? normalizedValues.join(',') : undefined;
};

const getModelAnalyticsSource = (model: Model | null): 'package' | 'custom' | undefined => {
  if (!model) return undefined;
  if (model.isServerModel || model.providerKey === ProviderName.LobsteraiServer) {
    return 'package';
  }
  return 'custom';
};

const getModelSelectorGroup = (model: Model | null): 'server' | 'user' | undefined => {
  if (!model) return undefined;
  return model.isServerModel || model.providerKey === ProviderName.LobsteraiServer ? 'server' : 'user';
};

interface AgentSettingsPanelProps {
  agentId: string | null;
  onClose: () => void;
  presentation?: 'modal' | 'page';
  onStartChat?: (agent: Agent) => void;
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
  onNewChat?: () => void;
  updateBadge?: React.ReactNode;
}

const AgentSettingsPanel: React.FC<AgentSettingsPanelProps> = ({
  agentId,
  onClose,
  presentation = 'modal',
  onStartChat,
  isSidebarCollapsed,
  onToggleSidebar,
  onNewChat,
  updateBadge,
}) => {
  const isPage = presentation === 'page';
  const isMac = window.electron.platform === 'darwin';
  const isWindows = window.electron.platform === 'win32';
  const agents = useSelector((state: RootState) => state.agent.agents);
  const availableModels = useSelector((state: RootState) => state.model.availableModels);
  const defaultSelectedModel = useSelector((state: RootState) => state.model.defaultSelectedModel);
  const skills = useSelector((state: RootState) => state.skill.skills);
  const mcpServers = useSelector((state: RootState) => state.mcp.servers);
  const installedKits = useSelector((state: RootState) => state.kit.installedKits);

  const [agent, setAgent] = useState<Agent | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [identity, setIdentity] = useState('');
  const [userInfo, setUserInfo] = useState('');
  const [unifiedText, setUnifiedText] = useState('');
  const [unifiedSource, setUnifiedSource] = useState<UnifiedInstructionSource>(UnifiedInstructionSource.Soul);
  const [unifiedEdited, setUnifiedEdited] = useState(false);
  const [rawFilesEdited, setRawFilesEdited] = useState(false);

  const [icon, setIcon] = useState('');
  const [modelOverride, setModelOverride] = useState<Model | null | undefined>(undefined);
  const [modelSelectionMode, setModelSelectionMode] = useState<AgentModelSelectionMode>(AgentModelSelectionMode.Explicit);
  const [workingDirectory, setWorkingDirectory] = useState('');
  const [restrictSkills, setRestrictSkills] = useState(false);
  const [skillIds, setSkillIds] = useState<string[]>([]);
  const [pluginIds, setPluginIds] = useState<string[]>([]);
  const [skillPickerOpen, setSkillPickerOpen] = useState(false);
  const [pluginPickerOpen, setPluginPickerOpen] = useState(false);
  const [draftSkillIds, setDraftSkillIds] = useState<string[]>([]);
  const [draftPluginIds, setDraftPluginIds] = useState<string[]>([]);
  const [subagentCollaborationMode, setSubagentCollaborationMode] = useState<SubagentCollaborationMode>(
    SubagentCollaborationMode.All,
  );
  const [subagentAllowAgentIds, setSubagentAllowAgentIds] = useState<string[]>([]);
  const [nameTouched, setNameTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const committedFieldsRef = useRef(new Set<string>());
  const [polishing, setPolishing] = useState(false);
  const [polishStreaming, setPolishStreaming] = useState(false);
  const [activePolishDirective, setActivePolishDirective] = useState<AgentRulePolishDirective | null>(null);
  const [polishError, setPolishError] = useState<string | null>(null);
  const [undoRulesSnapshot, setUndoRulesSnapshot] = useState<{
    text: string;
    edited: boolean;
    rawEdited: boolean;
    source: RulesUndoSource;
    previousDescription?: string;
  } | null>(null);
  const [rulesMenuOpen, setRulesMenuOpen] = useState(false);
  const [pendingStarterPrompts, setPendingStarterPrompts] = useState<string[] | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showUnsavedConfirm, setShowUnsavedConfirm] = useState(false);
  const [pendingDiscardTarget, setPendingDiscardTarget] = useState<AgentSettingsDiscardTarget>(
    AgentSettingsDiscardTarget.Close,
  );
  const [memoryCount, setMemoryCount] = useState<number | null>(null);

  // Collapsible advanced sections
  const [showImSection, setShowImSection] = useState(false);
  const [showPersonaFilesSection, setShowPersonaFilesSection] = useState(false);
  const [activePersonaFileTab, setActivePersonaFileTab] = useState<AgentPersonaFileTab>(AgentPersonaFileTab.Soul);

  const openedAgentIdRef = useRef<string | null>(null);
  const polishSeqRef = useRef(0);
  const activePolishRequestIdRef = useRef<string | null>(null);
  const polishSnapshotRef = useRef<{
    text: string;
    edited: boolean;
    rawEdited: boolean;
    description: string;
    shouldAutoFillDescription: boolean;
  } | null>(null);
  const rulesTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // IM binding state
  const [imConfig, setImConfig] = useState<IMGatewayConfig | null>(null);
  const [draftBoundKeys, setDraftBoundKeys] = useState<Set<string> | null>(null);
  const language = i18nService.getLanguage();
  const imPlatforms = useMemo(() => getAgentImPlatforms(imConfig, language), [imConfig, language]);
  const initialBoundKeys = useMemo(
    () => agentId ? getBoundImKeys(imPlatforms, agentId) : new Set<string>(),
    [imPlatforms, agentId],
  );
  const boundKeys = draftBoundKeys ?? initialBoundKeys;

  const isMainAgent = isDefaultAgentId(agentId);
  const enabledSkills = useMemo(() => skills.filter(skill => skill.enabled), [skills]);
  const enabledMcpServers = useMemo(() => mcpServers.filter(server => server.enabled), [mcpServers]);
  const assignedPlugins = useMemo(() => Object.values(installedKits).filter(kit => kit.enabled !== false), [installedKits]);
  const allowedPluginIds = useMemo(
    () => pluginIds.filter(id => assignedPlugins.some(kit => kit.id === id)),
    [assignedPlugins, pluginIds],
  );
  const togglePlugin = (pluginId: string) => {
    const next = allowedPluginIds.includes(pluginId)
      ? allowedPluginIds.filter(id => id !== pluginId)
      : [...allowedPluginIds, pluginId];
    setPluginIds(next);
  };
  const pluginLabel = (plugin: InstalledKit) => (
    typeof plugin.name === 'string' ? plugin.name : (plugin.name?.zh || plugin.id)
  );
  const selectedSkills = useMemo(
    () => skillIds.map(id => skills.find(skill => skill.id === id)).filter((skill): skill is Skill => Boolean(skill)),
    [skillIds, skills],
  );
  const selectedPlugins = useMemo(
    () => assignedPlugins.filter(plugin => allowedPluginIds.includes(plugin.id)),
    [allowedPluginIds, assignedPlugins],
  );
  const toggleDraftPlugin = (pluginId: string) => {
    setDraftPluginIds(current => (
      current.includes(pluginId) ? current.filter(id => id !== pluginId) : [...current, pluginId]
    ));
  };
  const effectiveSkillIds = useMemo(
    () => resolveEffectiveAgentSkillIds({ isMainAgent, restrictSkills, skillIds }),
    [isMainAgent, restrictSkills, skillIds],
  );

  const storedModel = useMemo(
    () => (agent ? resolveOpenClawModelRef(agent.model, availableModels) ?? defaultSelectedModel ?? null : null),
    [agent, availableModels, defaultSelectedModel],
  );
  const storedModelRef = storedModel ? toOpenClawModelRef(storedModel) : '';
  const model = modelOverride === undefined ? storedModel : modelOverride;

  const initialValuesRef = useRef({
    name: '',
    description: '',
    systemPrompt: '',
    identity: '',
    userInfo: '',
    icon: '',
    workingDirectory: '',
    skillIds: [] as string[],
    pluginIds: [] as string[],
    subagentCollaborationMode: SubagentCollaborationMode.All as SubagentCollaborationMode,
    subagentAllowAgentIds: [] as string[],
  });

  const resolvedPersona = useMemo(() => resolvePersonaFilesOnSave({
    initialIdentity: initialValuesRef.current.identity,
    initialSystemPrompt: initialValuesRef.current.systemPrompt,
    rawIdentity: identity,
    rawSystemPrompt: systemPrompt,
    unifiedText,
    unifiedSource,
    unifiedEdited,
    rawFilesEdited,
  }), [identity, rawFilesEdited, systemPrompt, unifiedEdited, unifiedSource, unifiedText]);

  const getChangedFields = useCallback((): string[] => {
    const init = initialValuesRef.current;
    const changedFields: string[] = [];
    if (name !== init.name) changedFields.push('name');
    if (description !== init.description) changedFields.push('description');
    if (resolvedPersona.systemPrompt !== init.systemPrompt) changedFields.push('systemPrompt');
    if (resolvedPersona.identity !== init.identity) changedFields.push('identity');
    if (userInfo !== init.userInfo) changedFields.push('userInfo');
    if (icon !== init.icon) changedFields.push('icon');
    if ((model ? toOpenClawModelRef(model) : '') !== storedModelRef) changedFields.push('model');
    if (modelSelectionMode !== (agent?.modelSelectionMode ?? AgentModelSelectionMode.Explicit)) {
      changedFields.push('modelSelectionMode');
    }
    if (workingDirectory !== init.workingDirectory) changedFields.push('workingDirectory');
    if (
      hasAgentSkillIdsChanged({
        isMainAgent,
        initialSkillIds: init.skillIds,
        effectiveSkillIds,
      })
    ) {
      changedFields.push('skillIds');
    }
    if (JSON.stringify(pluginIds) !== JSON.stringify(init.pluginIds)) {
      changedFields.push('pluginIds');
    }
    const collaborationDiff = hasCollaborationChanged(
      {
        mode: init.subagentCollaborationMode,
        allowAgentIds: init.subagentAllowAgentIds,
      },
      resolveCollaborationPayloadOnSave({
        mode: subagentCollaborationMode,
        allowAgentIds: subagentAllowAgentIds,
        initialAllowAgentIds: init.subagentAllowAgentIds,
      }),
    );
    if (collaborationDiff.modeChanged) {
      changedFields.push('subagentCollaborationMode');
    }
    if (collaborationDiff.allowAgentIdsChanged) {
      changedFields.push('subagentAllowAgentIds');
    }
    if (boundKeys.size !== initialBoundKeys.size || [...boundKeys].some(k => !initialBoundKeys.has(k))) {
      changedFields.push('imBindings');
    }
    // A previous attempt may have committed the database or some workspace files.
    // Retry those fields even if the user has since restored the original value.
    return [...new Set([...changedFields, ...committedFieldsRef.current])];
  }, [
    agent?.modelSelectionMode,
    boundKeys,
    description,
    effectiveSkillIds,
    pluginIds,
    icon,
    initialBoundKeys,
    isMainAgent,
    model,
    modelSelectionMode,
    name,
    resolvedPersona.identity,
    resolvedPersona.systemPrompt,
    storedModelRef,
    subagentAllowAgentIds,
    subagentCollaborationMode,
    userInfo,
    workingDirectory,
  ]);

  const getSelectedSkills = useCallback((): Skill[] => (
    effectiveSkillIds
      .map(skillId => skills.find(skill => skill.id === skillId))
      .filter((skill): skill is Skill => Boolean(skill))
  ), [effectiveSkillIds, skills]);

  const getImPlatformsForAnalytics = useCallback((): string[] => {
    const platforms = new Set<string>();
    boundKeys.forEach((key) => {
      const platform = key.split(':')[0]?.trim();
      if (platform) platforms.add(platform);
    });
    return Array.from(platforms).sort();
  }, [boundKeys]);

  const reportAgentSettingsAction = useCallback((
    actionType: AgentSettingsActionType,
    options: {
      changedFields?: string[];
      includeConfigDetails?: boolean;
      isDirty?: boolean;
      result?: 'success' | 'failed';
    } = {},
  ): void => {
    const changedFields = options.changedFields ?? [];
    const selectedSkills = options.includeConfigDetails ? getSelectedSkills() : [];
    const imPlatforms = options.includeConfigDetails ? getImPlatformsForAnalytics() : [];
    void reportYdAnalyzer({
      action: LogReporterAction.AgentSettingsAction,
      source: AGENT_SETTINGS_ANALYTICS_SOURCE,
      actionType,
      agentType: isDefaultAgentId(agentId) ? 'main' : 'custom',
      isDirty: options.isDirty,
      changedFieldCount: changedFields.length,
      changedFields: changedFields.length > 0 ? changedFields.join(',') : undefined,
      skillCount: effectiveSkillIds.length,
      imBindingCount: boundKeys.size,
      hasModel: Boolean(model),
      hasWorkingDirectory: workingDirectory.trim().length > 0,
      result: options.result,
      modelId: options.includeConfigDetails ? model?.id : undefined,
      modelName: options.includeConfigDetails ? model?.name : undefined,
      modelSource: options.includeConfigDetails ? getModelAnalyticsSource(model) : undefined,
      providerKey: options.includeConfigDetails ? model?.providerKey : undefined,
      provider: options.includeConfigDetails ? model?.provider : undefined,
      selectorGroup: options.includeConfigDetails ? getModelSelectorGroup(model) : undefined,
      skillIds: options.includeConfigDetails ? serializeAnalyticsList(selectedSkills.map(skill => skill.id)) : undefined,
      skillNames: options.includeConfigDetails ? serializeAnalyticsList(selectedSkills.map(skill => skill.name)) : undefined,
      builtInSkillCount: options.includeConfigDetails
        ? selectedSkills.filter(skill => skill.isBuiltIn).length
        : undefined,
      customSkillCount: options.includeConfigDetails
        ? selectedSkills.filter(skill => !skill.isBuiltIn).length
        : undefined,
      imPlatforms: options.includeConfigDetails ? serializeAnalyticsList(imPlatforms) : undefined,
    });
  }, [
    agentId,
    boundKeys.size,
    effectiveSkillIds.length,
    getImPlatformsForAnalytics,
    getSelectedSkills,
    model,
    workingDirectory,
  ]);

  useEffect(() => {
    if (!agentId) return;
    let cancelled = false;
    committedFieldsRef.current = new Set();
    polishSeqRef.current += 1;
    if (activePolishRequestIdRef.current) {
      void agentService.cancelGenerateDraft(activePolishRequestIdRef.current);
      activePolishRequestIdRef.current = null;
    }
    polishSnapshotRef.current = null;
    setShowDeleteConfirm(false);
    setShowUnsavedConfirm(false);
    setPendingDiscardTarget(AgentSettingsDiscardTarget.Close);
    setMemoryCount(null);
    setNameTouched(false);
    setPolishing(false);
    setPolishStreaming(false);
    setActivePolishDirective(null);
    setPolishError(null);
    setUndoRulesSnapshot(null);
    setRulesMenuOpen(false);
    setPendingStarterPrompts(null);
    setShowImSection(false);
    setShowPersonaFilesSection(false);
    setActivePersonaFileTab(AgentPersonaFileTab.Soul);

    void (async () => {
      const a = await window.electron?.agents?.get(agentId);
      if (!a || cancelled) return;

      const [nextIdentity, nextSystemPrompt, nextUserInfo, memoryStats] = await Promise.all([
        coworkService.readBootstrapFile('IDENTITY.md', { agentId }),
        coworkService.readBootstrapFile('SOUL.md', { agentId }),
        coworkService.readBootstrapFile('USER.md', { agentId }),
        coworkService.getMemoryStats({ agentId }).catch(() => null),
      ]);
      if (cancelled) return;
      setMemoryCount(memoryStats?.created ?? 0);

      const unified = deriveUnifiedInstructions({
        identity: nextIdentity,
        systemPrompt: nextSystemPrompt,
      });

      const loadedSkillIds = a.skillIds ?? [];
      const isMain = isDefaultAgentId(agentId);
      const initialSkillIds = resolveInitialAgentSkillIds({
        isMainAgent: isMain,
        loadedSkillIds,
      });
      const nextCollaborationMode = normalizeSubagentCollaborationMode(a.subagentCollaborationMode);

      setAgent(a);
      setName(a.name);
      setDescription(a.description);
      setSystemPrompt(nextSystemPrompt);
      setIdentity(nextIdentity);
      setUserInfo(nextUserInfo);
      setUnifiedText(unified.text);
      setUnifiedSource(unified.source);
      setUnifiedEdited(false);
      setRawFilesEdited(false);
      setIcon(a.icon);
      setModelOverride(undefined);
      setModelSelectionMode(a.modelSelectionMode ?? AgentModelSelectionMode.Explicit);
      setWorkingDirectory(a.workingDirectory ?? '');
      setSkillIds(initialSkillIds);
      setPluginIds(a.pluginIds ?? []);
      setRestrictSkills(!isMain);
      setSubagentCollaborationMode(nextCollaborationMode);
      setSubagentAllowAgentIds(a.subagentAllowAgentIds ?? []);
      initialValuesRef.current = {
        name: a.name,
        description: a.description,
        systemPrompt: nextSystemPrompt,
        identity: nextIdentity,
        userInfo: nextUserInfo,
        icon: a.icon,
        workingDirectory: a.workingDirectory ?? '',
        skillIds: initialSkillIds,
        pluginIds: a.pluginIds ?? [],
        subagentCollaborationMode: nextCollaborationMode,
        subagentAllowAgentIds: a.subagentAllowAgentIds ?? [],
      };
    })();

    setImConfig(null);
    setDraftBoundKeys(null);
    void imService.loadConfig().then(cfg => {
      if (!cancelled) setImConfig(cfg);
    });

    return () => {
      cancelled = true;
      if (activePolishRequestIdRef.current) {
        void agentService.cancelGenerateDraft(activePolishRequestIdRef.current);
        activePolishRequestIdRef.current = null;
      }
      polishSnapshotRef.current = null;
    };
  }, [agentId]);

  useEffect(() => {
    if (!agentId) {
      openedAgentIdRef.current = null;
      return;
    }
    if (openedAgentIdRef.current === agentId) return;
    openedAgentIdRef.current = agentId;
    reportAgentSettingsAction('open', { isDirty: false });
  }, [agentId, reportAgentSettingsAction]);

  if (!agentId) return null;

  const openAgentMemorySettings = () => {
    onClose();
    window.dispatchEvent(
      new CustomEvent(AgentUiEvent.OpenMemorySettings, { detail: { agentId } }),
    );
  };

  const openGlobalSkills = () => {
    onClose();
    window.dispatchEvent(new Event(AgentUiEvent.OpenGlobalSkills));
  };

  const handleOpenMemorySettings = () => {
    const changedFields = getChangedFields();
    if (changedFields.length > 0) {
      setPendingDiscardTarget(AgentSettingsDiscardTarget.Memory);
      reportAgentSettingsAction('discard_confirm_open', { changedFields, isDirty: true });
      setShowUnsavedConfirm(true);
      return;
    }
    reportAgentSettingsAction('close', { isDirty: false });
    openAgentMemorySettings();
  };

  const handleOpenGlobalSkills = () => {
    const changedFields = getChangedFields();
    if (changedFields.length > 0) {
      setPendingDiscardTarget(AgentSettingsDiscardTarget.Skills);
      reportAgentSettingsAction('discard_confirm_open', { changedFields, isDirty: true });
      setShowUnsavedConfirm(true);
      return;
    }
    reportAgentSettingsAction('close', { isDirty: false });
    openGlobalSkills();
  };

  const handleClose = () => {
    const changedFields = getChangedFields();
    if (changedFields.length > 0) {
      setPendingDiscardTarget(AgentSettingsDiscardTarget.Close);
      reportAgentSettingsAction('discard_confirm_open', { changedFields, isDirty: true });
      setShowUnsavedConfirm(true);
    } else {
      reportAgentSettingsAction('close', { isDirty: false });
      onClose();
    }
  };

  const handleConfirmDiscard = () => {
    reportAgentSettingsAction('discard_confirm_submit', {
      changedFields: getChangedFields(),
      isDirty: true,
    });
    const target = pendingDiscardTarget;
    setPendingDiscardTarget(AgentSettingsDiscardTarget.Close);
    setShowUnsavedConfirm(false);
    if (target === AgentSettingsDiscardTarget.Memory) {
      openAgentMemorySettings();
    } else if (target === AgentSettingsDiscardTarget.Skills) {
      openGlobalSkills();
    } else {
      onClose();
    }
  };

  const handleCancelDiscard = () => {
    reportAgentSettingsAction('discard_confirm_cancel', {
      changedFields: getChangedFields(),
      isDirty: true,
    });
    setPendingDiscardTarget(AgentSettingsDiscardTarget.Close);
    setShowUnsavedConfirm(false);
  };

  const handleUnifiedTextChange = (nextText: string) => {
    setUnifiedText(nextText);
    setUnifiedEdited(true);
    setRawFilesEdited(false);
    if (polishError) setPolishError(null);
    if (undoRulesSnapshot) setUndoRulesSnapshot(null);
  };

  const handleUndoRules = () => {
    if (!undoRulesSnapshot || polishing) return;
    setUnifiedText(undoRulesSnapshot.text);
    setUnifiedEdited(undoRulesSnapshot.edited);
    setRawFilesEdited(undoRulesSnapshot.rawEdited);
    if (undoRulesSnapshot.previousDescription !== undefined) {
      setDescription(undoRulesSnapshot.previousDescription);
    }
    setUndoRulesSnapshot(null);
    setPolishError(null);
  };

  const cancelActivePolish = () => {
    polishSeqRef.current += 1;
    const activeId = activePolishRequestIdRef.current;
    activePolishRequestIdRef.current = null;
    if (activeId) {
      void agentService.cancelGenerateDraft(activeId);
    }
    const snapshot = polishSnapshotRef.current;
    polishSnapshotRef.current = null;
    setPolishing(false);
    setPolishStreaming(false);
    setActivePolishDirective(null);
    if (snapshot) {
      setUnifiedText(snapshot.text);
      setUnifiedEdited(snapshot.edited);
      setRawFilesEdited(snapshot.rawEdited);
      if (snapshot.shouldAutoFillDescription) {
        setDescription(snapshot.description);
      }
    }
  };

  const handleRawPersonaChange = (file: AgentPersonaFileTab, value: string) => {
    if (file === AgentPersonaFileTab.User) {
      setUserInfo(value);
      return;
    }
    const nextIdentity = file === AgentPersonaFileTab.Identity ? value : identity;
    const nextSystemPrompt = file === AgentPersonaFileTab.Soul ? value : systemPrompt;
    setIdentity(nextIdentity);
    setSystemPrompt(nextSystemPrompt);
    setRawFilesEdited(true);
    setUnifiedEdited(false);
    const derived = deriveUnifiedInstructions({
      identity: nextIdentity,
      systemPrompt: nextSystemPrompt,
    });
    setUnifiedText(derived.text);
    setUnifiedSource(derived.source);
  };

  const handleApplyRuleTemplate = (template: AgentRuleTemplateOption) => {
    if (polishing) return;
    const content = i18nService.t(template.contentKey);
    const autoFill = resolveDescriptionOnAutoFill(
      description,
      i18nService.t(template.descriptionKey),
    );
    const snapshot = {
      text: unifiedText,
      edited: unifiedEdited,
      rawEdited: rawFilesEdited,
      source: RulesUndoSource.Template,
      ...(autoFill.didFill ? { previousDescription: description } : {}),
    };
    setUnifiedText(content);
    setUnifiedEdited(true);
    setRawFilesEdited(false);
    if (autoFill.didFill) {
      setDescription(autoFill.nextDescription);
    }
    setPolishError(null);
    setUndoRulesSnapshot(snapshot);
    requestAnimationFrame(() => {
      rulesTextareaRef.current?.focus();
    });
  };

  const handleAiPolish = async (
    directive: AgentRulePolishDirective = AgentRulePolishDirective.Polish,
  ) => {
    if (polishing) {
      cancelActivePolish();
      return;
    }
    const reqSeq = ++polishSeqRef.current;
    const requestId = `agent-polish-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const shouldAutoFillDescription = !description.trim();
    const snapshot = {
      text: unifiedText,
      edited: unifiedEdited,
      rawEdited: rawFilesEdited,
      description,
      shouldAutoFillDescription,
    };
    polishSnapshotRef.current = snapshot;
    activePolishRequestIdRef.current = requestId;
    setPolishing(true);
    setPolishStreaming(false);
    setActivePolishDirective(directive);
    setPolishError(null);
    setUndoRulesSnapshot(null);
    reportAgentSettingsAction('ai_polish', { isDirty: getChangedFields().length > 0 });

    const language = i18nService.getLanguage() === 'en'
      ? AgentDraftLanguage.En
      : AgentDraftLanguage.Zh;
    const displayName = isMainAgent && !nameTouched
      ? getAgentDisplayName({ id: agentId, name })
      : name;

    const result = await agentService.generateDraft(
      {
        requestId,
        mode: AgentDraftMode.Polish,
        name: displayName.trim() || undefined,
        goal: description.trim() || displayName.trim(),
        existingInstructions: snapshot.text.trim() || undefined,
        ...(directive !== AgentRulePolishDirective.Polish ? { polishDirective: directive } : {}),
        ...(shouldAutoFillDescription ? { includeDescription: true } : {}),
        workingDirectory: workingDirectory.trim() || undefined,
        language,
      },
      {
        onProgress: (preview) => {
          if (reqSeq !== polishSeqRef.current) return;
          if (shouldAutoFillDescription && preview.description !== undefined) {
            setPolishStreaming(true);
            setDescription(preview.description);
          }
          if (preview.instructions) {
            setPolishStreaming(true);
            setUnifiedText(preview.instructions);
            setUnifiedEdited(true);
            setRawFilesEdited(false);
            requestAnimationFrame(() => {
              const el = rulesTextareaRef.current;
              if (el) {
                el.scrollTop = el.scrollHeight;
              }
            });
          }
        },
      },
    );

    if (reqSeq !== polishSeqRef.current) return;
    activePolishRequestIdRef.current = null;
    polishSnapshotRef.current = null;
    setPolishing(false);
    setPolishStreaming(false);
    setActivePolishDirective(null);

    if (!result.success) {
      setUnifiedText(snapshot.text);
      setUnifiedEdited(snapshot.edited);
      setRawFilesEdited(snapshot.rawEdited);
      if (snapshot.shouldAutoFillDescription) {
        setDescription(snapshot.description);
      }
      if (result.errorCode !== AgentDraftErrorCode.Cancelled) {
        setPolishError(formatAgentDraftError(result.errorCode));
      }
      return;
    }

    setUnifiedText(result.draft.instructions);
    setUnifiedEdited(true);
    setRawFilesEdited(false);
    const autoFill = snapshot.shouldAutoFillDescription
      ? resolveDescriptionOnAutoFill(snapshot.description, result.draft.description)
      : { nextDescription: description, didFill: false };
    if (autoFill.didFill) {
      setDescription(autoFill.nextDescription);
    } else if (snapshot.shouldAutoFillDescription) {
      setDescription(snapshot.description);
    }
    if (snapshot.text.trim() !== result.draft.instructions.trim() || autoFill.didFill) {
      setUndoRulesSnapshot({
        text: snapshot.text,
        edited: snapshot.edited,
        rawEdited: snapshot.rawEdited,
        source: RulesUndoSource.Ai,
        ...(autoFill.didFill ? { previousDescription: snapshot.description } : {}),
      });
    }
    if (result.draft.starterPrompts.length > 0) {
      setPendingStarterPrompts(result.draft.starterPrompts);
    }
  };

  const handleSave = async (onSaved?: () => void) => {
    if (!name.trim() || saving) return;
    const changedFields = getChangedFields();
    const committedFields = committedFieldsRef.current;
    reportAgentSettingsAction('save_submit', {
      changedFields,
      includeConfigDetails: true,
      isDirty: changedFields.length > 0,
    });
    setSaving(true);
    try {
      const modelRef = model ? toOpenClawModelRef(model) : '';
      const finalIdentity = resolvedPersona.identity;
      const finalSystemPrompt = resolvedPersona.systemPrompt;

      const existingAgentIds = new Set(agents.map(candidate => candidate.id));
      const rawCollaboration = resolveCollaborationPayloadOnSave({
        mode: subagentCollaborationMode,
        allowAgentIds: subagentAllowAgentIds,
        initialAllowAgentIds: initialValuesRef.current.subagentAllowAgentIds,
      });
      const resolvedCollaboration = {
        ...rawCollaboration,
        subagentAllowAgentIds: pruneUnavailableCollaboratorIds(
          rawCollaboration.subagentAllowAgentIds,
          existingAgentIds,
        ),
      };

      const updateResult = await agentService.updateAgentWithResult(agentId, {
        ...(changedFields.includes('name') ? { name: name.trim() } : {}),
        ...(changedFields.includes('description') ? { description: description.trim() } : {}),
        ...(changedFields.includes('systemPrompt') ? { systemPrompt: finalSystemPrompt.trim() } : {}),
        ...(changedFields.includes('identity') ? { identity: finalIdentity.trim() } : {}),
        ...(!isMainAgent && agent?.source === AgentSource.Preset
          && (changedFields.includes('modelSelectionMode') || modelOverride !== undefined)
          ? { modelSelectionMode }
          : {}),
        ...(modelOverride !== undefined ? { model: modelRef } : {}),
        ...(modelOverride !== undefined && modelRef !== storedModelRef
          ? { thinkingLevel: resolveThinkingLevelForModel(model) }
          : {}),
        ...(changedFields.includes('workingDirectory') ? { workingDirectory: workingDirectory.trim() } : {}),
        ...(icon.trim() !== initialValuesRef.current.icon ? { icon: icon.trim() } : {}),
        ...(changedFields.includes('skillIds') ? { skillIds: effectiveSkillIds } : {}),
        ...(changedFields.includes('pluginIds') ? { pluginIds } : {}),
        ...(changedFields.includes('subagentCollaborationMode') || changedFields.includes('subagentAllowAgentIds')
          ? resolvedCollaboration : {}),
      });
      if (!updateResult.success) {
        reportAgentSettingsAction('save_failed', {
          changedFields,
          includeConfigDetails: true,
          isDirty: changedFields.length > 0,
          result: 'failed',
        });
        window.dispatchEvent(new CustomEvent('app:showToast', {
          detail: updateResult.error || i18nService.t('agentSaveFailed'),
        }));
        return;
      }

      changedFields.forEach(field => committedFields.add(field));
      const bootstrapSaved = await Promise.all([
        !changedFields.includes('identity') || coworkService.writeBootstrapFile('IDENTITY.md', finalIdentity, { agentId }),
        !changedFields.includes('systemPrompt') || coworkService.writeBootstrapFile('SOUL.md', finalSystemPrompt, { agentId }),
        !changedFields.includes('userInfo') || coworkService.writeBootstrapFile('USER.md', userInfo, { agentId }),
      ]);
      if (bootstrapSaved.some(saved => !saved)) {
        reportAgentSettingsAction('save_failed', {
          changedFields,
          includeConfigDetails: true,
          isDirty: changedFields.length > 0,
          result: 'failed',
        });
        emitErrorToast(i18nService.t('agentSaveFailed'));
        return;
      }

      if (changedFields.includes('identity')) {
        const cleanupResult = await agentService.cleanupLegacyIdentityBlock(agentId);
        if (cleanupResult.status === AgentLegacyIdentityCleanupStatus.Failed) {
          console.warn('[AgentSettingsPanel] failed to clean legacy AGENTS.md identity block:', cleanupResult.error);
        }
      }

      if (pendingStarterPrompts && pendingStarterPrompts.length > 0) {
        saveAgentOnboardingMeta(agentId, { starterPrompts: pendingStarterPrompts });
      }

      if (changedFields.includes('imBindings')) {
        const latest = await imService.loadConfig();
        if (!latest) throw new Error('Failed to load IM bindings');
        const platformAgentBindings = applyImBindingChanges(
          latest.settings?.platformAgentBindings, agentId, initialBoundKeys, boundKeys,
        );
        if (!await imService.persistConfig({ settings: { platformAgentBindings } })
          || !await imService.saveAndSyncConfig()) {
          throw new Error('Failed to save IM bindings');
        }
      }

      reportAgentSettingsAction('save_success', {
        changedFields,
        includeConfigDetails: true,
        isDirty: false,
        result: 'success',
      });
      if (onSaved) onSaved();
      else onClose();
    } catch {
      reportAgentSettingsAction('save_failed', {
        changedFields,
        includeConfigDetails: true,
        isDirty: changedFields.length > 0,
        result: 'failed',
      });
      emitErrorToast(i18nService.t('agentSaveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleStartChat = async () => {
    if (!agent || !onStartChat || saving) return;
    if (getChangedFields().length > 0) {
      const updatedAgent: Agent = {
        ...agent,
        name: name.trim(),
        description: description.trim(),
        icon,
        workingDirectory: workingDirectory.trim(),
        skillIds: effectiveSkillIds,
        pluginIds,
      };
      await handleSave(() => onStartChat(updatedAgent));
      return;
    }
    onStartChat(agent);
  };

  const handleDelete = async () => {
    const success = await agentService.deleteAgent(agentId);
    if (success) {
      setShowDeleteConfirm(false);
      onClose();
    }
  };

  const handleToggleIMBinding = (key: string) => {
    setDraftBoundKeys((prev) => {
      const next = new Set(prev ?? initialBoundKeys);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSelectCollaborationScope = (restricted: boolean) => {
    const next = selectCollaborationScope({
      currentMode: subagentCollaborationMode,
      allowAgentIds: subagentAllowAgentIds,
      restricted,
    });
    setSubagentCollaborationMode(next.mode);
    setSubagentAllowAgentIds(next.allowAgentIds);
  };

  const handleToggleSubagentAllowAgent = (targetAgentId: string) => {
    const next = toggleCollaboratorAgent({
      mode: subagentCollaborationMode,
      allowAgentIds: subagentAllowAgentIds,
      targetAgentId,
    });
    setSubagentCollaborationMode(next.mode);
    setSubagentAllowAgentIds(next.allowAgentIds);
  };

  const availableSubagentAgents = agents
    .filter(candidate => candidate.enabled && candidate.id !== agentId)
    .sort((left, right) => getAgentDisplayName(left).localeCompare(getAgentDisplayName(right)));

  const nameInputValue = isMainAgent && !nameTouched
    ? getAgentDisplayName({ id: agentId, name })
    : name;

  const isRestrictedCollab = isRestrictedCollaborationMode(subagentCollaborationMode);
  const displayedAllowAgentIds = getDisplayedCollaboratorIds(subagentCollaborationMode, subagentAllowAgentIds);
  const availableCandidateIds = new Set(availableSubagentAgents.map(candidate => candidate.id));
  const selectedCollaboratorCount = countSelectedCollaborators(displayedAllowAgentIds, availableCandidateIds);

  const collabDescription = !isRestrictedCollab
    ? availableSubagentAgents.length > 0
      ? i18nService.t('agentSubagentsScopeAllHint').replace('{count}', String(availableSubagentAgents.length))
      : i18nService.t('agentSubagentsScopeAllEmptyHint')
    : selectedCollaboratorCount > 0
      ? i18nService.t('agentSubagentsScopeCustomCount').replace('{count}', String(selectedCollaboratorCount))
      : i18nService.t('agentSubagentsAllowlistEmptyHint');

  const imSummaryLabel = boundKeys.size > 0
    ? i18nService.t('agentSettingsImSummaryCount').replace('{count}', String(boundKeys.size))
    : i18nService.t('agentSettingsImSummaryNone');

  const rawFileValue = activePersonaFileTab === AgentPersonaFileTab.Identity
    ? resolvedPersona.identity
    : activePersonaFileTab === AgentPersonaFileTab.Soul
      ? resolvedPersona.systemPrompt
      : userInfo;

  const capabilitiesSummary = resolveAgentCapabilitiesSummary({
    isMainAgent,
    restrictSkills,
    selectedSkillCount: skillIds.length,
    enabledSkillCount: enabledSkills.length,
    enabledMcpCount: enabledMcpServers.length,
  });

  const capabilitiesDescription = (() => {
    switch (capabilitiesSummary.kind) {
      case AgentCapabilitiesSummaryKind.CustomSelectedCount:
        return i18nService.t('agentSettingsSkillScopeCustomCount')
          .replace('{count}', String(capabilitiesSummary.selectedSkillCount));
      case AgentCapabilitiesSummaryKind.MainGlobalStats:
        return i18nService.t('agentSettingsCapabilitiesMainGlobalStats')
          .replace('{skills}', String(capabilitiesSummary.enabledSkillCount))
          .replace('{mcps}', String(capabilitiesSummary.enabledMcpCount));
      case AgentCapabilitiesSummaryKind.MainGlobalSkillsOnly:
        return i18nService.t('agentSettingsCapabilitiesMainGlobalSkillsOnly')
          .replace('{skills}', String(capabilitiesSummary.enabledSkillCount));
      case AgentCapabilitiesSummaryKind.MainGlobalEmpty:
        return i18nService.t('agentSettingsSkillScopeMainHint');
      case AgentCapabilitiesSummaryKind.GlobalStats:
        return i18nService.t('agentSettingsCapabilitiesGlobalStats')
          .replace('{skills}', String(capabilitiesSummary.enabledSkillCount))
          .replace('{mcps}', String(capabilitiesSummary.enabledMcpCount));
      case AgentCapabilitiesSummaryKind.GlobalSkillsOnly:
        return i18nService.t('agentSettingsCapabilitiesGlobalSkillsOnly')
          .replace('{skills}', String(capabilitiesSummary.enabledSkillCount));
      case AgentCapabilitiesSummaryKind.GlobalEmpty:
        return i18nService.t('agentSettingsCapabilitiesGlobalSummary');
    }
  })();

  const memoryDescription = memoryCount === null
    ? i18nService.t('loading')
    : isMainAgent
      ? memoryCount > 0
        ? i18nService.t('agentSettingsMemoryMainCount').replace('{count}', String(memoryCount))
        : i18nService.t('agentSettingsMemoryMainEmpty')
      : memoryCount > 0
        ? i18nService.t('agentSettingsMemoryExpertCount').replace('{count}', String(memoryCount))
        : i18nService.t('agentSettingsMemoryExpertEmpty');

  const hasRules = unifiedText.trim().length > 0;

  const panelContent = (
    <>
        {/* Header */}
        <div className={`flex shrink-0 items-start justify-between gap-4 ${
          isPage
            ? 'px-0 pb-5 pt-0'
            : 'border-b border-border px-6 pb-4 pt-5'
        }`}>
          <div className={AGENT_HEADER_IDENTITY_CLASS}>
            <AgentAvatarPicker
              value={icon}
              onChange={setIcon}
              expertFallback={usesManagedPresetAvatar(agent) && icon === agent?.icon}
            />
            <div className={AGENT_HEADER_FIELDS_CLASS}>
              <div className="flex max-w-full items-center gap-2">
                <input
                  type="text"
                  value={nameInputValue}
                  onChange={(e) => {
                    setNameTouched(true);
                    setName(e.target.value);
                  }}
                  placeholder={i18nService.t('agentNamePlaceholder')}
                  aria-label={i18nService.t('agentName')}
                  className={AGENT_NAME_INPUT_CLASS}
                />
                {!isMainAgent && agent?.source === AgentSource.Preset && (
                  <span className="shrink-0 rounded bg-surface-raised px-1.5 py-0.5 text-[11px] font-normal text-secondary">
                    {i18nService.t('agentSettingsSourcePresetBadge')}
                  </span>
                )}
              </div>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                readOnly={polishing}
                placeholder={i18nService.t('agentSettingsDescriptionPlaceholder')}
                title={i18nService.t('agentDescriptionHint')}
                aria-label={i18nService.t('agentDescription')}
                className={AGENT_DESCRIPTION_INPUT_CLASS}
              />
            </div>
          </div>
          {!isPage && (
            <button
              type="button"
              onClick={handleClose}
              aria-label={i18nService.t('close')}
              className="-mr-1 -mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-surface-raised hover:text-foreground"
            >
              <XMarkIcon className="h-[18px] w-[18px]" />
            </button>
          )}
        </div>

        {/* Scrollable Body */}
        <div className={`grid min-h-0 flex-1 content-start gap-4 ${
          isPage
            ? 'grid-cols-1 overflow-visible px-0 py-0 xl:grid-cols-[minmax(0,1fr)_326px]'
            : 'grid-cols-1 overflow-y-auto px-6 py-5 [scrollbar-gutter:stable] lg:grid-cols-[minmax(0,1fr)_300px]'
        }`}>
          {/* 1. Role & Rules */}
          <section className="col-start-1 row-start-1 space-y-2.5 rounded-[14px] border border-border bg-surface p-4 shadow-subtle">
            <div className="px-0.5">
              <h3 className={`${SETTINGS_ITEM_TITLE_TEXT} font-medium text-foreground`}>
                {i18nService.t('agentRulesTitle')}
              </h3>
              <p className={`mt-0.5 ${SETTINGS_DESCRIPTION_TEXT} text-secondary`}>
                {i18nService.t('agentRulesHint')}
              </p>
            </div>

            <div
              className={`overflow-hidden rounded-xl border bg-surface transition-colors ${
                polishing
                  ? 'border-foreground/25 ring-2 ring-foreground/[0.06]'
                  : 'border-border-input focus-within:border-foreground/25'
              }`}
            >
              <textarea
                ref={rulesTextareaRef}
                value={unifiedText}
                onChange={(e) => handleUnifiedTextChange(e.target.value)}
                readOnly={polishing}
                placeholder={i18nService.t('agentRulesPlaceholder')}
                aria-label={i18nService.t('agentRulesTitle')}
                rows={6}
                className={`block min-h-[168px] w-full resize-y bg-transparent px-3.5 pt-3 pb-2.5 ${SETTINGS_ITEM_TITLE_TEXT} leading-[1.65] text-foreground placeholder:text-secondary/45 focus:outline-none`}
              />
              <AgentRulesToolbar
                hasRules={hasRules}
                polishing={polishing}
                polishStreaming={polishStreaming}
                activePolishDirective={activePolishDirective}
                undoSource={undoRulesSnapshot?.source ?? null}
                undoRestoresPreviousText={Boolean(undoRulesSnapshot?.text.trim())}
                onApplyTemplate={handleApplyRuleTemplate}
                onAiPolish={(directive) => void handleAiPolish(directive)}
                onCancelPolish={cancelActivePolish}
                onUndo={handleUndoRules}
                onMenuOpenChange={setRulesMenuOpen}
              />
            </div>

            {polishError && (
              <p className="px-0.5 text-xs text-amber-600 dark:text-amber-400">
                {polishError}
              </p>
            )}
          </section>

          {/* 2. Core Configuration Group */}
          <section className="col-start-1 row-start-2 space-y-2 rounded-[14px] border border-border bg-surface p-4 shadow-subtle">
            <h3 className="px-0.5 text-xs font-medium text-secondary">
              {i18nService.t('agentSettingsBasicsGroup')}
            </h3>
            <div className="divide-y divide-border-subtle overflow-hidden rounded-[10px] border border-border-subtle bg-surface">
              {/* Working Folder */}
              <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className={`${SETTINGS_ITEM_TITLE_TEXT} font-medium text-foreground`}>
                    {i18nService.t('agentSettingsFolderSection')}
                  </div>
                  <p className={`mt-0.5 ${SETTINGS_DESCRIPTION_TEXT} text-secondary`}>
                    {i18nService.t('agentSettingsFolderSectionHint')}
                  </p>
                </div>
                <div className="shrink-0">
                  <AgentWorkingDirectoryField
                    value={workingDirectory}
                    onChange={setWorkingDirectory}
                    compact
                    bordered
                    placement="bottom"
                  />
                </div>
              </div>

              {/* Default Model */}
              <div className="px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className={`${SETTINGS_ITEM_TITLE_TEXT} font-medium text-foreground`}>
                      {i18nService.t('agentSettingsModelSection')}
                    </div>
                    <p className={`mt-0.5 ${SETTINGS_DESCRIPTION_TEXT} text-secondary`}>
                      {i18nService.t('agentSettingsModelSectionHint')}
                    </p>
                  </div>
                  <div className="inline-flex h-8 shrink-0 items-center rounded-lg border border-border bg-surface px-0.5">
                    <ModelSelector
                      compact
                      hideCustomProviderName
                      triggerMaxWidthClassName="max-w-[232px]"
                      alignDropdownToTriggerEnd
                      dropdownDirection="auto"
                      value={model}
                      onChange={(nextModel) => {
                        setModelOverride(nextModel);
                        setModelSelectionMode(AgentModelSelectionMode.Explicit);
                      }}
                      portal
                    />
                  </div>
                </div>
                {!isMainAgent && agent?.source === AgentSource.Preset && (
                  <label
                    className="mt-2.5 inline-flex cursor-pointer items-center gap-2 text-xs text-secondary transition-colors hover:text-foreground"
                    title={i18nService.t('expertInheritModelHint')}
                  >
                    <input
                      type="checkbox"
                      checked={modelSelectionMode === AgentModelSelectionMode.Inherit}
                      onChange={(event) => {
                        setModelSelectionMode(
                          event.target.checked ? AgentModelSelectionMode.Inherit : AgentModelSelectionMode.Explicit,
                        );
                        if (event.target.checked) {
                          setModelOverride(
                            resolveOpenClawModelRef(
                              captureExpertModelSelection(store.getState(), agentId).model,
                              availableModels,
                            ),
                          );
                        }
                      }}
                      className="h-3.5 w-3.5 rounded border-border accent-foreground"
                    />
                    <span>{i18nService.t('expertInheritModel')}</span>
                  </label>
                )}
              </div>

            </div>
          </section>

          {/* 3. Capabilities, memory and advanced settings */}
          <section className={`col-start-1 row-start-3 space-y-3 ${
            isPage
              ? 'xl:col-start-2 xl:row-span-2 xl:row-start-1'
              : 'lg:col-start-2 lg:row-span-2 lg:row-start-1'
          }`}>
            <div className="rounded-[14px] border border-border bg-surface p-4 shadow-subtle">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h3 className={`${SETTINGS_ITEM_TITLE_TEXT} font-medium text-foreground`}>
                    {i18nService.t('agentSettingsCapabilitiesSection')}
                  </h3>
                  <p className={`mt-0.5 ${SETTINGS_DESCRIPTION_TEXT} text-secondary`}>
                    {capabilitiesDescription}
                  </p>
                </div>
                {isMainAgent ? (
                  <button
                    type="button"
                    onClick={handleOpenGlobalSkills}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
                  >
                    <span>{i18nService.t('agentSettingsCapabilitiesManageSkillsButton')}</span>
                    <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5 text-secondary" />
                  </button>
                ) : (
                  <span className="shrink-0 rounded-full bg-primary-muted px-2.5 py-1 text-[11px] font-semibold text-primary">
                    已选 {skillIds.length}
                  </span>
                )}
              </div>

              {!isMainAgent && (
                <div className="mt-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-foreground">已添加技能</span>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftSkillIds(skillIds);
                        setSkillPickerOpen(true);
                      }}
                      className="rounded-md border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-surface-raised"
                    >
                      ＋ 添加技能
                    </button>
                  </div>
                  {selectedSkills.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {selectedSkills.map(skill => (
                        <span
                          key={skill.id}
                          className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary-muted px-2 py-1 text-[11px] font-medium text-primary"
                        >
                          {skill.name}
                          <button
                            type="button"
                            aria-label={`移除 ${skill.name}`}
                            onClick={() => setSkillIds(current => current.filter(id => id !== skill.id))}
                            className="text-primary/70 hover:text-primary"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2 rounded-md border border-dashed border-border-subtle px-3 py-2 text-[11px] text-muted">
                      暂未添加技能，点击右上角“添加技能”选择。
                    </p>
                  )}
                </div>
              )}

              <div className="mt-4 border-t border-border-subtle pt-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-foreground">已添加插件</span>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftPluginIds(allowedPluginIds);
                      setPluginPickerOpen(true);
                    }}
                    className="rounded-md border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-surface-raised"
                  >
                    ＋ 添加插件
                  </button>
                </div>
                {selectedPlugins.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {selectedPlugins.map(plugin => (
                      <span
                        key={plugin.id}
                        className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary-muted px-2 py-1 text-[11px] font-medium text-primary"
                      >
                        {pluginLabel(plugin)}
                        <button
                          type="button"
                          aria-label={`移除 ${pluginLabel(plugin)}`}
                          onClick={() => togglePlugin(plugin.id)}
                          className="text-primary/70 hover:text-primary"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 rounded-md border border-dashed border-border-subtle px-3 py-2 text-[11px] text-muted">
                    暂未添加插件，点击右上角“添加插件”选择。
                  </p>
                )}
                <div className="mt-1.5 text-[10px] text-muted">
                  当前全局已启用连接器：{enabledMcpServers.length} 个
                </div>
              </div>
            </div>

            {skillPickerOpen && (
              <Modal
                onClose={() => setSkillPickerOpen(false)}
                ariaLabelledby="agent-skill-picker-title"
                className="flex max-h-[min(680px,calc(100vh-48px))] w-[min(560px,calc(100vw-32px))] flex-col overflow-hidden rounded-[18px] bg-surface p-0 shadow-xl"
              >
                <div className="flex items-center justify-between border-b border-border px-4 py-3">
                  <div>
                    <h3 id="agent-skill-picker-title" className="text-sm font-semibold text-foreground">添加技能</h3>
                    <p className="mt-0.5 text-[11px] text-muted">勾选该智能体可使用的个人与商店技能</p>
                  </div>
                  <span className="rounded-full bg-primary-muted px-2.5 py-1 text-[11px] font-semibold text-primary">
                    已选 {draftSkillIds.length}
                  </span>
                </div>
                <div className="min-h-0 flex-1 p-4">
                  <AgentSkillSelector selectedSkillIds={draftSkillIds} onChange={setDraftSkillIds} />
                </div>
                <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setSkillPickerOpen(false)}
                    className="h-8 rounded-lg px-3 text-xs font-medium text-secondary hover:bg-surface-raised"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSkillIds(draftSkillIds);
                      setSkillPickerOpen(false);
                    }}
                    className="h-8 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
                  >
                    确认添加
                  </button>
                </div>
              </Modal>
            )}
            {pluginPickerOpen && (
              <Modal
                onClose={() => setPluginPickerOpen(false)}
                ariaLabelledby="agent-plugin-picker-title"
                className="flex max-h-[min(680px,calc(100vh-48px))] w-[min(560px,calc(100vw-32px))] flex-col overflow-hidden rounded-[18px] bg-surface p-0 shadow-xl"
              >
                <div className="flex items-center justify-between border-b border-border px-4 py-3">
                  <div>
                    <h3 id="agent-plugin-picker-title" className="text-sm font-semibold text-foreground">添加插件</h3>
                    <p className="mt-0.5 text-[11px] text-muted">勾选后确认，插件内的连接器与技能将授权给该智能体</p>
                  </div>
                  <span className="rounded-full bg-primary-muted px-2.5 py-1 text-[11px] font-semibold text-primary">
                    已选 {draftPluginIds.length}
                  </span>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-4">
                  {assignedPlugins.length > 0 ? (
                    <div className="grid grid-cols-1 gap-1.5">
                      {assignedPlugins.map(plugin => {
                        const checked = draftPluginIds.includes(plugin.id);
                        const hasConnector = Array.isArray(plugin.connectors) && plugin.connectors.length > 0;
                        return (
                          <label
                            key={plugin.id}
                            className={`flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-2 text-xs transition-colors ${
                              checked
                                ? 'border-primary/60 bg-primary-muted text-primary ring-1 ring-primary/20'
                                : 'border-border-subtle text-secondary hover:border-foreground/20'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleDraftPlugin(plugin.id)}
                              className="h-4 w-4 rounded border-border accent-primary"
                            />
                            <span className={`min-w-0 flex-1 truncate ${checked ? 'font-semibold text-primary' : 'text-foreground'}`}>
                              {pluginLabel(plugin)}
                            </span>
                            <span className="shrink-0 text-[10px] text-muted">
                              {hasConnector ? '连接器+技能' : '技能'}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-muted">暂无已启用的插件</p>
                  )}
                </div>
                <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setPluginPickerOpen(false)}
                    className="h-8 rounded-lg px-3 text-xs font-medium text-secondary hover:bg-surface-raised"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPluginIds(draftPluginIds);
                      setPluginPickerOpen(false);
                    }}
                    className="h-8 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
                  >
                    确认添加
                  </button>
                </div>
              </Modal>
            )}
            <div className="rounded-[14px] border border-border bg-surface p-4 shadow-subtle">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h3 className={`${SETTINGS_ITEM_TITLE_TEXT} font-medium text-foreground`}>
                    {i18nService.t('agentSettingsMemorySection')}
                  </h3>
                  <p className={`mt-0.5 ${SETTINGS_DESCRIPTION_TEXT} text-secondary`}>
                    {memoryDescription}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleOpenMemorySettings}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
                >
                  <span>{i18nService.t('agentSettingsMemoryManageButton')}</span>
                  <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5 text-secondary" />
                </button>
              </div>
            </div>

            <div className="rounded-[14px] border border-border bg-surface p-4 shadow-subtle">
              <h3 className="px-0.5 pb-2 text-xs font-medium text-secondary">
                {i18nService.t('agentSettingsAdvancedDivider')}
              </h3>
              <div className="divide-y divide-border-subtle overflow-hidden rounded-[10px] border border-border-subtle">
              {/* IM Channels */}
              <div>
                <button
                  type="button"
                  aria-expanded={showImSection}
                  onClick={() => setShowImSection(prev => !prev)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-raised/50"
                >
                  <span className={`${SETTINGS_ITEM_TITLE_TEXT} font-medium text-foreground`}>
                    {i18nService.t('agentTabIM')}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 text-xs text-secondary">
                    <span>{imConfig && imSummaryLabel}</span>
                    {showImSection ? (
                      <ChevronDownIcon className="h-4 w-4 text-secondary/70" />
                    ) : (
                      <ChevronRightIcon className="h-4 w-4 text-secondary/70" />
                    )}
                  </span>
                </button>
                {showImSection && (
                  <div className="border-t border-border-subtle bg-surface-raised/20 px-4 py-3.5">
                    <AgentImBindingList
                      platforms={imPlatforms}
                      boundKeys={boundKeys}
                      agents={agents}
                      agentId={agentId}
                      onToggleBinding={handleToggleIMBinding}
                      onBeforeOpenImSettings={onClose}
                    />
                  </div>
                )}
              </div>

              {/* Multi-Agent Collaboration */}
              <div className="px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className={`${SETTINGS_ITEM_TITLE_TEXT} font-medium text-foreground`}>
                      {i18nService.t('agentSubagentsTitle')}
                    </div>
                    <p className={`mt-0.5 ${SETTINGS_DESCRIPTION_TEXT} text-secondary`}>
                      {collabDescription}
                    </p>
                  </div>

                  <div
                    className="inline-flex shrink-0 rounded-lg bg-surface-raised p-0.5"
                    role="group"
                    aria-label={i18nService.t('agentSubagentsTitle')}
                  >
                    <button
                      type="button"
                      aria-pressed={!isRestrictedCollab}
                      onClick={() => handleSelectCollaborationScope(false)}
                      className={`rounded-md px-2.5 py-1 text-xs transition-colors ${
                        !isRestrictedCollab
                          ? 'bg-surface font-medium text-foreground shadow-subtle'
                          : 'text-secondary hover:text-foreground'
                      }`}
                    >
                      {i18nService.t('agentSubagentsScopeAllShort')}
                    </button>
                    <button
                      type="button"
                      aria-pressed={isRestrictedCollab}
                      onClick={() => handleSelectCollaborationScope(true)}
                      className={`rounded-md px-2.5 py-1 text-xs transition-colors ${
                        isRestrictedCollab
                          ? 'bg-surface font-medium text-foreground shadow-subtle'
                          : 'text-secondary hover:text-foreground'
                      }`}
                    >
                      {i18nService.t('agentSubagentsScopeCustomShort')}
                    </button>
                  </div>
                </div>

                {isRestrictedCollab && (
                  <div className="mt-3 max-h-[240px] overflow-y-auto rounded-lg border border-border bg-surface-raised/25 p-2">
                    <AgentCollaborationSettings
                      allowAgentIds={displayedAllowAgentIds}
                      candidates={availableSubagentAgents}
                      onToggleAllowAgent={handleToggleSubagentAllowAgent}
                    />
                  </div>
                )}
              </div>

              {/* Raw Persona Markdown Files */}
              <div>
                <button
                  type="button"
                  aria-expanded={showPersonaFilesSection}
                  onClick={() => setShowPersonaFilesSection(prev => !prev)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-raised/50"
                >
                  <span className={`${SETTINGS_ITEM_TITLE_TEXT} font-medium text-foreground`}>
                    {i18nService.t('agentSettingsPersonaFilesTitle')}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 text-xs text-secondary">
                    <span>{i18nService.t('agentSettingsPersonaFilesBadge')}</span>
                    {showPersonaFilesSection ? (
                      <ChevronDownIcon className="h-4 w-4 text-secondary/70" />
                    ) : (
                      <ChevronRightIcon className="h-4 w-4 text-secondary/70" />
                    )}
                  </span>
                </button>
                {showPersonaFilesSection && (
                  <div className="space-y-3 border-t border-border-subtle bg-surface-raised/20 px-4 py-3.5">
                    <p className="text-xs leading-5 text-secondary">
                      {i18nService.t('agentSettingsPersonaFilesHint')}
                    </p>
                    <div className="inline-flex rounded-lg bg-surface-raised p-0.5">
                      {[
                        AgentPersonaFileTab.Soul,
                        AgentPersonaFileTab.Identity,
                        AgentPersonaFileTab.User,
                      ].map(fileTab => (
                        <button
                          key={fileTab}
                          type="button"
                          onClick={() => setActivePersonaFileTab(fileTab)}
                          className={`rounded-md px-2.5 py-1 font-mono text-xs transition-colors ${
                            activePersonaFileTab === fileTab
                              ? 'bg-surface font-medium text-foreground shadow-subtle'
                              : 'text-secondary hover:text-foreground'
                          }`}
                        >
                          {fileTab}
                        </button>
                      ))}
                    </div>
                    <textarea
                      rows={6}
                      value={rawFileValue}
                      onChange={(e) => handleRawPersonaChange(activePersonaFileTab, e.target.value)}
                      placeholder={i18nService.t('coworkBootstrapPlaceholder')}
                      aria-label={activePersonaFileTab}
                      className="w-full resize-y rounded-lg border border-border-input bg-surface px-3 py-2 font-mono text-xs leading-5 text-foreground placeholder:text-secondary/45 focus:border-foreground/25 focus:outline-none"
                    />
                  </div>
                )}
              </div>
            </div>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className={
          isPage
            ? 'mt-4 flex shrink-0 items-center justify-between gap-3 rounded-[14px] border border-border bg-surface px-4 py-3 shadow-subtle'
            : 'flex shrink-0 items-center justify-between gap-3 border-t border-border bg-surface px-6 py-3.5'
        }>
          <div className="flex items-center gap-2">
            {!isMainAgent && (
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                title={i18nService.t('agentSettingsDeleteDescription')}
                className={`-ml-2 inline-flex h-9 items-center gap-1.5 rounded-xl px-3 ${SETTINGS_ITEM_TITLE_TEXT} font-medium text-secondary transition-colors hover:bg-destructive/10 hover:text-destructive`}
              >
                <TrashIcon className="h-4 w-4" />
                <span>{i18nService.t('delete')}</span>
              </button>
            )}
          </div>
          {isPage ? (
            <span className="text-xs text-secondary">
              {i18nService.t('agentSettingsFooterHint')}
            </span>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClose}
                className={`h-9 rounded-xl border border-border bg-surface px-4 ${SETTINGS_ITEM_TITLE_TEXT} font-medium text-foreground transition-colors hover:bg-surface-raised active:scale-[0.98]`}
              >
                {i18nService.t('cancel')}
              </button>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={!name.trim() || saving}
                className={`h-9 rounded-xl bg-action px-5 ${SETTINGS_ITEM_TITLE_TEXT} font-medium text-action-foreground transition-colors hover:bg-action-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40`}
              >
                {saving ? i18nService.t('saving') : i18nService.t('save')}
              </button>
            </div>
          )}
        </div>
    </>
  );

  const displayName = name.trim() || agent?.name || i18nService.t('myAgents');
  const sourceLabel = isMainAgent
    ? i18nService.t('agentSettingsSourceMainBadge')
    : agent?.source === AgentSource.Preset
      ? i18nService.t('agentSettingsSourcePresetBadge')
      : i18nService.t('agentSourceCustom');

  return (
    <>
      {isPage ? (
        <div
          data-agent-settings-page="true"
          className="relative z-10 flex h-full min-w-0 flex-1 flex-col bg-background"
        >
          <div className="draggable flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border px-6">
            <div className="non-draggable flex min-w-0 items-center gap-2">
              {isSidebarCollapsed && !isWindows && (
                <div className={`flex items-center gap-1 ${
                  isMac ? MAC_TRAFFIC_LIGHT_INSET_CLASS : ''
                }`}>
                  <button
                    type="button"
                    onClick={onToggleSidebar}
                    aria-label={i18nService.t('expertExpandSidebar')}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
                  >
                    <SidebarToggleIcon className="h-4 w-4" isCollapsed />
                  </button>
                  <button
                    type="button"
                    onClick={onNewChat}
                    aria-label={i18nService.t('newChat')}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
                  >
                    <ComposeIcon className="h-4 w-4" />
                  </button>
                  {updateBadge}
                </div>
              )}
              <button
                type="button"
                onClick={handleClose}
                className="inline-flex h-8 min-w-0 items-center gap-1 rounded-lg px-2 text-xs font-medium text-secondary transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
              >
                <ChevronLeftIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{i18nService.t('agentBackToList')}</span>
              </button>
              <span className="text-secondary/35" aria-hidden="true">/</span>
              <strong className="truncate text-xs font-semibold text-foreground">
                {displayName}
              </strong>
            </div>
            <div className="non-draggable flex shrink-0 items-center gap-2">
              <span className="hidden items-center gap-1 rounded-lg bg-surface-raised px-2.5 py-1.5 text-[11px] font-medium text-secondary lg:inline-flex">
                <CheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {sourceLabel}
              </span>
              {!isMainAgent && agent && onStartChat && (
                <button
                  type="button"
                  onClick={() => void handleStartChat()}
                  disabled={saving}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-medium text-foreground shadow-subtle transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChatBubbleLeftRightIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  {i18nService.t('agentStartChat')}
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={!name.trim() || saving}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-action px-3.5 text-xs font-semibold text-action-foreground shadow-subtle transition-colors hover:bg-action-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <CheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {saving ? i18nService.t('saving') : i18nService.t('agentSaveChanges')}
              </button>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
            <div className="mx-auto w-full max-w-[1110px] px-7 py-6">
              {panelContent}
            </div>
          </div>
        </div>
      ) : (
        <Modal
          onClose={handleClose}
          onEscape={handleClose}
          escapeDisabled={showDeleteConfirm || showUnsavedConfirm || rulesMenuOpen}
          overlayClassName={MODAL_OVERLAY_CLASS}
          className={`modal-content flex h-[min(88vh,780px)] w-full max-w-[1040px] flex-col overflow-hidden ${MODAL_SURFACE_CLASS}`}
        >
          {panelContent}
        </Modal>
      )}

      {showDeleteConfirm && (
        <AgentConfirmDialog
          variant={AgentConfirmDialogVariant.Delete}
          title={i18nService.t('agentDeleteConfirmTitle')}
          message={i18nService.t('agentDeleteConfirmMessage').replace('{name}', name)}
          cancelLabel={i18nService.t('cancel')}
          confirmLabel={i18nService.t('delete')}
          onCancel={() => setShowDeleteConfirm(false)}
          onConfirm={handleDelete}
        />
      )}

      {showUnsavedConfirm && (
        <AgentConfirmDialog
          variant={AgentConfirmDialogVariant.Unsaved}
          title={i18nService.t('agentUnsavedTitle')}
          message={i18nService.t('agentUnsavedMessage')}
          cancelLabel={i18nService.t('agentUnsavedStay')}
          confirmLabel={i18nService.t('agentUnsavedDiscard')}
          onCancel={handleCancelDiscard}
          onConfirm={handleConfirmDiscard}
        />
      )}
    </>
  );
};

export default AgentSettingsPanel;

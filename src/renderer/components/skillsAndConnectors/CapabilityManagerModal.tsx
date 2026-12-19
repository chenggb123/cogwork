import { ArrowPathIcon } from '@heroicons/react/20/solid';
import {
  ArrowLeftIcon,
  ArrowUpTrayIcon,
  ChatBubbleLeftIcon,
  ClipboardDocumentIcon,
  FolderOpenIcon,
  LinkIcon,
  PuzzlePieceIcon,
  TrashIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch } from 'react-redux';

import { ComputerUseKitId } from '../../../shared/computerUse/constants';
import { KitSource } from '../../../shared/kit/constants';
import { McpOAuthState } from '../../../shared/mcp/auth';
import { i18nService } from '../../services/i18n';
import { installedLocalKits, kitService } from '../../services/kit';
import { mcpService } from '../../services/mcp';
import {
  getPluginComponentState,
  loadPluginRuntimeSnapshot,
  pluginCliComponents,
  PluginComponentState,
  pluginConnectorComponents,
  type PluginRuntimeSnapshot,
} from '../../services/pluginRuntime';
import { compareVersions, resolveLocalizedText, skillService } from '../../services/skill';
import { setInstalledKits } from '../../store/slices/kitSlice';
import { setSkills } from '../../store/slices/skillSlice';
import type { InstalledKit, MarketplaceKit } from '../../types/kit';
import type { MarketplaceSkill, Skill } from '../../types/skill';
import { emitToast } from '../../utils/toast';
import CardOverflowMenu from '../common/CardOverflowMenu';
import LocalResourceBadges from '../common/LocalResourceBadges';
import Modal from '../common/Modal';
import SearchIcon from '../icons/SearchIcon';
import KitIcon from '../kits/KitIcon';
import SkillIconTile from '../skills/SkillIconTile';
import SkillSecurityReport, { type SkillSecurityReport as SkillSecurityReportData } from '../skills/SkillSecurityReport';
import SkillSubmissionModal from '../skills/SkillSubmissionModal';
import {
  buildStoreSkillUpdateItems,
  resolveSkillCapabilityMenuKind,
  resolveSkillInstallOrigin,
  SkillCapabilityMenuKind,
  SkillInstallOrigin,
} from '../skills/skillUpdateEligibility';
import { useLocalSkillInstances } from '../skills/useLocalSkillInstances';
import { ToastTone } from '../Toast';
import { MODAL_OVERLAY_CONFIRM_CLASS, MODAL_SURFACE_CLASS } from '../ui/overlayStyles';

const ManagerTab = {
  Plugins: 'plugins',
  Skills: 'skills',
  Connectors: 'connectors',
} as const;
type ManagerTab = typeof ManagerTab[keyof typeof ManagerTab];

const CapabilityGroup = {
  Personal: 'personal',
  Store: 'store',
  Builtin: 'builtin',
} as const;
type CapabilityGroup = typeof CapabilityGroup[keyof typeof CapabilityGroup];

const CAPABILITY_GROUP_ORDER: readonly CapabilityGroup[] = [
  CapabilityGroup.Personal,
  CapabilityGroup.Store,
  CapabilityGroup.Builtin,
];

const CAPABILITY_GROUP_LABEL_KEYS: Record<CapabilityGroup, string> = {
  [CapabilityGroup.Personal]: 'capabilityGroupPersonal',
  [CapabilityGroup.Store]: 'capabilityGroupStore',
  [CapabilityGroup.Builtin]: 'capabilityGroupBuiltin',
};

const HOVER_OVERFLOW_MENU_CLASS =
  'pointer-events-none opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100';

const groupCapabilityItems = <T,>(
  items: readonly T[],
  resolveGroup: (item: T) => CapabilityGroup,
): Array<{ id: CapabilityGroup; items: T[] }> => (
  CAPABILITY_GROUP_ORDER
    .map(id => ({
      id,
      items: items.filter(item => resolveGroup(item) === id),
    }))
    .filter(group => group.items.length > 0)
);

interface CapabilityManagerModalProps {
  initialTab?: ManagerTab;
  onClose: () => void;
  onUseSkill?: (skillId: string) => void;
  onUseKit?: (kitId: string) => void;
  canSubmitPersonalSkill?: boolean;
}

const EMPTY_RUNTIME: PluginRuntimeSnapshot = {
  servers: [],
  oauthStates: {},
  skills: [],
};

const CapabilityManagerModal: React.FC<CapabilityManagerModalProps> = ({
  initialTab = ManagerTab.Plugins,
  onClose,
  onUseSkill,
  onUseKit,
  canSubmitPersonalSkill = false,
}) => {
  const dispatch = useDispatch();
  const [activeTab, setActiveTab] = useState<ManagerTab>(initialTab);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [operatingId, setOperatingId] = useState<string | null>(null);
  const [plugins, setPlugins] = useState<MarketplaceKit[]>([]);
  const [installedKits, setInstalledKitsState] = useState<Record<string, InstalledKit>>({});
  const [runtime, setRuntime] = useState<PluginRuntimeSnapshot>(EMPTY_RUNTIME);
  const [pendingUninstallKit, setPendingUninstallKit] = useState<MarketplaceKit | null>(null);
  const [pendingDeleteSkill, setPendingDeleteSkill] = useState<Skill | null>(null);
  const [submittingSkill, setSubmittingSkill] = useState<Skill | null>(null);
  const [showSkillUpdateCenter, setShowSkillUpdateCenter] = useState(false);
  const [marketplaceSkills, setMarketplaceSkills] = useState<MarketplaceSkill[]>([]);
  const [skillUpdatesLoading, setSkillUpdatesLoading] = useState(false);
  const [skillUpdatesError, setSkillUpdatesError] = useState('');
  const [updatingSkillId, setUpdatingSkillId] = useState<string | null>(null);
  const [updateSecurityReport, setUpdateSecurityReport] = useState<SkillSecurityReportData | null>(null);
  const [updateBlockedByPolicy, setUpdateBlockedByPolicy] = useState(false);
  const [pendingUpdateInstallId, setPendingUpdateInstallId] = useState<string | null>(null);
  const [pendingUpdateSkillName, setPendingUpdateSkillName] = useState('');
  const [confirmingUpdateInstall, setConfirmingUpdateInstall] = useState(false);
  const { instances: localSkillInstances, refresh: refreshLocalSkillInstances } = useLocalSkillInstances();

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [catalog, installed, snapshot] = await Promise.all([
        kitService.fetchMarketplaceKits(),
        kitService.getInstalledKits(),
        loadPluginRuntimeSnapshot(),
      ]);
      setPlugins([...catalog, ...installedLocalKits(installed)]);
      setInstalledKitsState(installed);
      setRuntime(snapshot);
      dispatch(setInstalledKits(installed));
      dispatch(setSkills(snapshot.skills));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : i18nService.t('pluginManagerLoadFailed'));
    } finally {
      setLoading(false);
    }
  }, [dispatch]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const checkStoreSkillUpdates = useCallback(async () => {
    setSkillUpdatesLoading(true);
    setSkillUpdatesError('');
    try {
      const [marketplace, skills] = await Promise.all([
        skillService.fetchMarketplaceSkills(),
        skillService.loadSkills(),
        refreshLocalSkillInstances(),
      ]);
      setMarketplaceSkills(marketplace.skills);
      setRuntime(current => ({ ...current, skills }));
      dispatch(setSkills(skills));
    } catch (caught) {
      setSkillUpdatesError(
        caught instanceof Error
          ? caught.message
          : i18nService.t('skillUpdateCenterFailed'),
      );
    } finally {
      setSkillUpdatesLoading(false);
    }
  }, [dispatch, refreshLocalSkillInstances]);

  const handleOpenLocalSkillDirectory = async (skill: Skill) => {
    const directory = skill.skillPath.replace(/[\\/][^\\/]+$/, '');
    if (!directory) {
      emitToast(i18nService.t('skillOpenDirectoryFailed'), ToastTone.Error);
      return;
    }
    const result = await window.electron.shell.openPath(directory);
    if (!result.success) {
      emitToast(
        result.error || i18nService.t('skillOpenDirectoryFailed'),
        ToastTone.Error,
      );
    }
  };

  const handleCopyStoreSkillShareLink = async (skill: Skill) => {
    let marketplaceSkill = marketplaceSkills.find(item => item.id === skill.id);
    if (!marketplaceSkill) {
      try {
        const marketplace = await skillService.fetchMarketplaceSkills();
        setMarketplaceSkills(marketplace.skills);
        marketplaceSkill = marketplace.skills.find(item => item.id === skill.id);
      } catch {
        emitToast(i18nService.t('skillShareLinkUnavailable'), ToastTone.Error);
        return;
      }
    }
    const shareUrl = marketplaceSkill?.url || marketplaceSkill?.source?.url;
    if (!shareUrl) {
      emitToast(i18nService.t('skillShareLinkUnavailable'), ToastTone.Error);
      return;
    }
    const result = await window.electron.clipboard.writeText(shareUrl);
    emitToast(
      i18nService.t(result.success ? 'skillShareLinkCopied' : 'skillShareLinkCopyFailed'),
      result.success ? ToastTone.Success : ToastTone.Error,
    );
  };

  const openSkillUpdateCenter = useCallback(() => {
    setActiveTab(ManagerTab.Skills);
    setShowSkillUpdateCenter(true);
    void checkStoreSkillUpdates();
  }, [checkStoreSkillUpdates]);

  const storeSkillUpdateItems = useMemo(
    () => buildStoreSkillUpdateItems(runtime.skills, marketplaceSkills, localSkillInstances),
    [localSkillInstances, marketplaceSkills, runtime.skills],
  );

  const updatableStoreSkills = storeSkillUpdateItems.filter(item => item.hasUpdate);

  const handleUpdateStoreSkill = async (item: (typeof storeSkillUpdateItems)[number]) => {
    if (
      updatingSkillId
      || !item.marketplaceSkill?.url
      || !item.hasUpdate
    ) return;

    setUpdatingSkillId(item.skill.id);
    setSkillUpdatesError('');
    try {
      const result = await skillService.upgradeSkill(
        item.skill.id,
        item.marketplaceSkill.url,
        false,
      );
      if (!result.success) {
        setSkillUpdatesError(result.error || i18nService.t('skillUpgradeFailed'));
        return;
      }
      if (result.auditReport && result.pendingInstallId) {
        setUpdateSecurityReport(result.auditReport as SkillSecurityReportData);
        setUpdateBlockedByPolicy(Boolean(result.highRiskInstallBlockedByPolicy));
        setPendingUpdateInstallId(result.pendingInstallId);
        setPendingUpdateSkillName(item.skill.name);
        return;
      }
      if (result.skills) {
        dispatch(setSkills(result.skills));
        setRuntime(current => ({ ...current, skills: result.skills! }));
      }
      await refreshLocalSkillInstances();
      emitToast(
        i18nService.t('pluginUpdatedToast').replace('{name}', item.skill.name),
        ToastTone.Success,
      );
      await checkStoreSkillUpdates();
    } catch (caught) {
      setSkillUpdatesError(
        caught instanceof Error ? caught.message : i18nService.t('skillUpgradeFailed'),
      );
    } finally {
      setUpdatingSkillId(null);
    }
  };

  const handleUpdateSecurityAction = async (action: 'install' | 'installDisabled' | 'cancel') => {
    if (!pendingUpdateInstallId || (updateBlockedByPolicy && action !== 'cancel')) return;
    setConfirmingUpdateInstall(true);
    try {
      const result = await skillService.confirmInstall(pendingUpdateInstallId, action);
      if (!result.success && result.error) {
        setSkillUpdatesError(result.error);
      }
      if (result.success && result.skills) {
        dispatch(setSkills(result.skills));
        setRuntime(current => ({ ...current, skills: result.skills! }));
        if (action !== 'cancel') {
          emitToast(
            i18nService.t('pluginUpdatedToast').replace('{name}', pendingUpdateSkillName),
            ToastTone.Success,
          );
        }
      }
      await refreshLocalSkillInstances();
      await checkStoreSkillUpdates();
    } catch (caught) {
      setSkillUpdatesError(
        caught instanceof Error ? caught.message : i18nService.t('skillUpgradeFailed'),
      );
    } finally {
      setUpdateSecurityReport(null);
      setUpdateBlockedByPolicy(false);
      setPendingUpdateInstallId(null);
      setPendingUpdateSkillName('');
      setConfirmingUpdateInstall(false);
    }
  };

  const pluginNeedsConnection = (kit: MarketplaceKit): boolean => {
    const components = [
      ...pluginConnectorComponents(kit).map(item => getPluginComponentState(item, 'connector', runtime)),
      ...pluginCliComponents(kit).map(item => getPluginComponentState(item, 'cli', runtime)),
    ];
    return components.some(state => (
      state !== PluginComponentState.Connected && state !== PluginComponentState.Ready
    ));
  };

  const handleInstallPlugin = async (kit: MarketplaceKit): Promise<boolean> => {
    setOperatingId(kit.id);
    setError('');
    try {
      const result = await kitService.installKit(kit);
      if (!result.success) {
        setError(result.error || i18nService.t('pluginManagerInstallFailed')
          .replace('{name}', resolveLocalizedText(kit.name)));
        return false;
      }
      await reload();
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : i18nService.t('pluginManagerInstallFailed')
        .replace('{name}', resolveLocalizedText(kit.name)));
      return false;
    } finally {
      setOperatingId(null);
    }
  };

  const handleCheckPluginUpdate = async (kit: MarketplaceKit) => {
    const installed = installedKits[kit.id];
    if (!installed || !kit.version || compareVersions(kit.version, installed.version) <= 0) {
      emitToast(i18nService.t('pluginUpToDate'), ToastTone.Success);
      return;
    }
    const updated = await handleInstallPlugin(kit);
    if (updated) {
      emitToast(
        i18nService.t('pluginUpdatedToast').replace('{name}', resolveLocalizedText(kit.name)),
        ToastTone.Success,
      );
    }
  };

  const handleUninstallPlugin = async (kit: MarketplaceKit) => {
    setOperatingId(kit.id);
    setError('');
    try {
      const result = await kitService.uninstallKit(kit.id);
      if (!result.success) {
        setError(result.error || i18nService.t('pluginManagerUpdatePluginFailed'));
        return;
      }
      emitToast(i18nService.t('pluginUninstalledToast'), ToastTone.Success);
      setPendingUninstallKit(null);
      await reload();
    } finally {
      setOperatingId(null);
    }
  };

  const handleTogglePlugin = async (kitId: string, enabled: boolean) => {
    setOperatingId(kitId);
    setError('');
    try {
      const result = await kitService.setEnabled(kitId, enabled);
      if (!result.success) {
        setError(result.error || i18nService.t('pluginManagerUpdatePluginFailed'));
        return;
      }
      if (result.installed) {
        setInstalledKitsState(result.installed);
        dispatch(setInstalledKits(result.installed));
      }
    } finally {
      setOperatingId(null);
    }
  };

  const handleToggleSkill = async (skillId: string, enabled: boolean) => {
    setOperatingId(skillId);
    setError('');
    try {
      await skillService.setSkillEnabled(skillId, enabled);
      await reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : i18nService.t('pluginManagerUpdateSkillFailed'));
    } finally {
      setOperatingId(null);
    }
  };

  const handleDeleteSkill = async (skill: Skill) => {
    if (skill.isBuiltIn || skill.canDisable === false) return;
    setOperatingId(skill.id);
    setError('');
    try {
      const result = await skillService.deleteSkill(skill.id);
      if (!result.success) {
        setError(result.error || i18nService.t('skillDeleteFailed'));
        return;
      }
      if (result.skills) dispatch(setSkills(result.skills));
      setPendingDeleteSkill(null);
      emitToast(i18nService.t('pluginUninstalledToast'), ToastTone.Success);
      await reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : i18nService.t('skillDeleteFailed'));
    } finally {
      setOperatingId(null);
    }
  };

  const handleToggleConnector = async (serverId: string, enabled: boolean) => {
    setOperatingId(serverId);
    setError('');
    try {
      await mcpService.setServerEnabled(serverId, enabled);
      await reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : i18nService.t('pluginManagerUpdateConnectorFailed'));
    } finally {
      setOperatingId(null);
    }
  };

  const handleConnectOAuth = async (serverId: string) => {
    setOperatingId(serverId);
    setError('');
    try {
      const server = runtime.servers.find(item => item.id === serverId);
      if (server && !server.enabled) await mcpService.setServerEnabled(serverId, true);
      const result = await mcpService.oauthLogin(serverId);
      if (!result.success) setError(result.error || i18nService.t('pluginManagerConnectFailed'));
      await reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : i18nService.t('pluginManagerConnectFailed'));
    } finally {
      setOperatingId(null);
    }
  };

  const normalizedQuery = query.trim().toLowerCase();
  const visiblePlugins = useMemo(() => plugins.filter(kit => (
    Boolean(installedKits[kit.id])
    && (
      !normalizedQuery
      || `${resolveLocalizedText(kit.name)} ${resolveLocalizedText(kit.description)}`
        .toLowerCase()
        .includes(normalizedQuery)
    )
  )), [installedKits, normalizedQuery, plugins]);
  const visibleSkills = useMemo(() => runtime.skills.filter(skill => (
    !skill.id.startsWith('agent-profile-')
    && (
      !normalizedQuery
      || `${skill.name} ${skill.description}`.toLowerCase().includes(normalizedQuery)
    )
  )), [normalizedQuery, runtime.skills]);
  const kitOwnedSkillIds = useMemo(
    () => new Set(
      Object.values(installedKits).flatMap(record => record.skills?.skillIds ?? []),
    ),
    [installedKits],
  );
  const visibleConnectors = useMemo(() => runtime.servers.filter(server => (
    !normalizedQuery
    || `${server.name} ${server.description}`.toLowerCase().includes(normalizedQuery)
  )), [normalizedQuery, runtime.servers]);

  const renderSwitch = (
    checked: boolean,
    disabled: boolean,
    label: string,
    onToggle: () => void,
  ) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={`relative h-6 w-[42px] shrink-0 rounded-full transition-colors disabled:opacity-50 ${
        checked ? 'bg-primary' : 'bg-gray-300 dark:bg-gray-600'
      }`}
    >
      <span
        className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
          checked ? 'translate-x-[18px]' : 'translate-x-0'
        }`}
      />
    </button>
  );

  const renderIcon = (icon?: string, seed?: string) => (
    <KitIcon
      icon={icon}
      seed={seed}
      className="h-9 w-9 shrink-0 rounded-[10px]"
      fallbackIconClassName="h-[18px] w-[18px]"
    />
  );

  const renderPlugins = () => {
    if (visiblePlugins.length === 0) {
      return (
        <div className="flex min-h-[220px] flex-col items-center justify-center text-center">
          <PuzzlePieceIcon className="mb-2 h-8 w-8 text-secondary" />
          <strong className="text-sm text-foreground">{i18nService.t('pluginManagerNoPluginsTitle')}</strong>
          <span className="mt-1 text-xs text-secondary">{i18nService.t('pluginManagerNoPluginsHint')}</span>
        </div>
      );
    }
    const groupedPlugins = groupCapabilityItems(visiblePlugins, kit => (
      kit.source === KitSource.Local
        ? CapabilityGroup.Personal
        : kit.installationPolicy === 'required'
          || kit.source === KitSource.Builtin
          || kit.id === ComputerUseKitId.BuiltIn
        ? CapabilityGroup.Builtin
        : CapabilityGroup.Store
    ));
    return (
      <div className="space-y-4">
        {groupedPlugins.map(group => (
          <section key={group.id}>
            <h3 className="mb-2 px-1 text-[12px] font-semibold text-secondary">
              {i18nService.t(CAPABILITY_GROUP_LABEL_KEYS[group.id])}
            </h3>
            <div className="overflow-hidden rounded-[14px] border border-border bg-surface">
        {group.items.map((kit, index) => {
          const installed = installedKits[kit.id];
          const needsConnection = pluginNeedsConnection(kit);
          const enabled = installed?.enabled !== false;
          const operating = operatingId === kit.id;
          const locked = kit.installationPolicy === 'required'
            || kit.source === KitSource.Builtin
            || kit.id === ComputerUseKitId.BuiltIn;
          return (
            <div
              key={kit.id}
              className={`group grid min-h-[66px] grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 px-3.5 py-2.5 ${
                index < group.items.length - 1 ? 'border-b border-border' : ''
              }`}
            >
              {renderIcon(kit.icon, kit.id)}
              <div className="min-w-0">
                <div className="mb-0.5 flex min-w-0 items-center gap-1.5">
                  <strong className="truncate text-[13.5px] font-semibold text-foreground">
                    {resolveLocalizedText(kit.name)}
                  </strong>
                  {needsConnection && installed && (
                    <span className="rounded-md bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                      {i18nService.t('pluginNeedsAuth')}
                    </span>
                  )}
                </div>
                <p className="truncate text-xs leading-5 text-secondary">
                  {resolveLocalizedText(kit.description)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {locked ? (
                  <span className="rounded-md bg-surface-raised px-2 py-1 text-[11px] font-semibold text-secondary">
                    {i18nService.t('pluginSkillLocked')}
                  </span>
                ) : (
                  <>
                    <CardOverflowMenu
                      className={HOVER_OVERFLOW_MENU_CLASS}
                      menuWidthPx={184}
                      items={[
                        {
                          key: 'use',
                          label: i18nService.t('pluginActionUseInChat'),
                          icon: <ChatBubbleLeftIcon className="h-4 w-4 text-secondary" />,
                          disabled: !onUseKit,
                          onSelect: () => {
                            onUseKit?.(kit.id);
                            onClose();
                          },
                        },
                        {
                          key: 'update',
                          label: i18nService.t('pluginActionCheckUpdate'),
                          icon: <ArrowPathIcon className="h-4 w-4 text-secondary" />,
                          trailing: (
                            <span className="text-[11px] text-secondary">
                              v{installed.version}
                            </span>
                          ),
                          onSelect: () => { void handleCheckPluginUpdate(kit); },
                        },
                        {
                          key: 'delete',
                          label: i18nService.t('pluginActionUninstall'),
                          icon: <TrashIcon className="h-4 w-4" />,
                          destructive: true,
                          separatorBefore: true,
                          disabled: operating,
                          onSelect: () => setPendingUninstallKit(kit),
                        },
                      ]}
                    />
                    {renderSwitch(
                      enabled,
                      operating,
                      `${i18nService.t(enabled ? 'disable' : 'enable')} ${resolveLocalizedText(kit.name)}`,
                      () => { void handleTogglePlugin(kit.id, !enabled); },
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
            </div>
          </section>
        ))}
      </div>
    );
  };

  const renderSkillUpdateCenter = () => {
    const hasUpdates = updatableStoreSkills.length > 0;
    return (
      <div data-skill-update-center="true" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <button
              type="button"
              onClick={() => {
                setShowSkillUpdateCenter(false);
                setSkillUpdatesError('');
              }}
              className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-secondary transition-colors hover:bg-surface-raised hover:text-foreground"
              aria-label={i18nService.t('skillUpdateCenterBack')}
              title={i18nService.t('skillUpdateCenterBack')}
            >
              <ArrowLeftIcon className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h3 className="text-[15px] font-semibold text-foreground">
                {i18nService.t('skillUpdateCenterTitle')}
              </h3>
              <p className="mt-1 text-xs leading-5 text-secondary">
                {i18nService.t('skillUpdateCenterDescription')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => { void checkStoreSkillUpdates(); }}
            disabled={skillUpdatesLoading}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-foreground transition-colors hover:bg-surface-raised disabled:cursor-wait disabled:opacity-60"
          >
            <ArrowPathIcon className={`h-3.5 w-3.5 ${skillUpdatesLoading ? 'animate-spin' : ''}`} />
            {i18nService.t(skillUpdatesLoading ? 'pluginChecking' : 'skillUpdateCenterRetry')}
          </button>
        </div>

        {skillUpdatesError && (
          <div className="rounded-xl border border-red-500/25 bg-red-500/10 px-3.5 py-3 text-xs leading-5 text-red-700 dark:text-red-300" role="alert">
            {skillUpdatesError}
          </div>
        )}

        {skillUpdatesLoading ? (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs text-secondary" role="status">
              <ArrowPathIcon className="h-3.5 w-3.5 animate-spin" />
              {i18nService.t('skillUpdateCenterChecking')}
            </div>
            <div className="overflow-hidden rounded-[14px] border border-border bg-surface">
              {[0, 1, 2].map(index => (
                <div
                  key={index}
                  className={`flex h-[68px] items-center gap-3 px-3.5 ${
                    index < 2 ? 'border-b border-border' : ''
                  }`}
                >
                  <div className="h-9 w-9 animate-pulse rounded-[10px] bg-surface-raised" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-1/3 animate-pulse rounded bg-surface-raised" />
                    <div className="h-3 w-2/3 animate-pulse rounded bg-surface-raised" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : storeSkillUpdateItems.length === 0 ? (
          <div className="flex min-h-[230px] flex-col items-center justify-center rounded-[14px] border border-dashed border-border px-6 text-center">
            <PuzzlePieceIcon className="mb-2 h-8 w-8 text-secondary" />
            <strong className="text-sm text-foreground">
              {i18nService.t('skillUpdateCenterNoStoreSkillsTitle')}
            </strong>
            <span className="mt-1 max-w-[360px] text-xs leading-5 text-secondary">
              {i18nService.t('skillUpdateCenterNoStoreSkillsDescription')}
            </span>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-medium text-secondary">
                {i18nService.t('skillUpdateCenterScope')
                  .replace('{count}', String(storeSkillUpdateItems.length))}
              </div>
              <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                hasUpdates
                  ? 'bg-primary-muted text-primary'
                  : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              }`}>
                {i18nService.t(
                  hasUpdates
                    ? 'skillUpdateCenterFound'
                    : 'skillUpdateCenterAllLatest',
                ).replace('{count}', String(updatableStoreSkills.length))}
              </span>
            </div>

            <div className="overflow-hidden rounded-[14px] border border-border bg-surface">
              {storeSkillUpdateItems.map((item, index) => {
                const updating = updatingSkillId === item.skill.id;
                return (
                  <div
                    key={item.skill.id}
                    data-store-skill-update-row="true"
                    className={`grid min-h-[72px] grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 px-3.5 py-2.5 ${
                      index < storeSkillUpdateItems.length - 1 ? 'border-b border-border' : ''
                    }`}
                  >
                    <SkillIconTile
                      icon={skillService.getSkillIcon(item.skill.id)}
                      seed={item.skill.id}
                      className="h-9 w-9 rounded-[10px]"
                      iconClassName="h-5 w-5"
                    />
                    <div className="min-w-0">
                      <strong className="block truncate text-[13.5px] font-semibold text-foreground">
                        {item.skill.name}
                      </strong>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-secondary">
                        <span>{i18nService.t('skillUpdateCenterCurrentVersion')
                          .replace('{version}', item.installedVersion)}</span>
                        {item.hasUpdate && item.availableVersion && (
                          <span className="font-medium text-primary">
                            {i18nService.t('skillUpdateCenterAvailableVersion')
                              .replace('{version}', item.availableVersion)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {item.hasUpdate ? (
                        <button
                          type="button"
                          disabled={Boolean(updatingSkillId)}
                          onClick={() => { void handleUpdateStoreSkill(item); }}
                          className="inline-flex h-8 min-w-[64px] items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-55"
                        >
                          {updating && <ArrowPathIcon className="h-3.5 w-3.5 animate-spin" />}
                          {i18nService.t(updating ? 'skillUpdateCenterUpdating' : 'skillUpdateCenterAction')}
                        </button>
                      ) : (
                        <span className="text-[11.5px] font-medium text-secondary">
                          {i18nService.t(
                            item.marketplaceSkill
                              ? 'pluginUpToDate'
                              : 'skillUpdateCenterUnlisted',
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        <div className="rounded-xl bg-surface-raised px-3.5 py-3 text-[11.5px] leading-5 text-secondary">
          {i18nService.t('skillUpdateCenterPolicyNote')}
        </div>

        {updateSecurityReport && (
          <SkillSecurityReport
            report={updateSecurityReport}
            blockedByPolicy={updateBlockedByPolicy}
            isLoading={confirmingUpdateInstall}
            onAction={action => { void handleUpdateSecurityAction(action); }}
          />
        )}
      </div>
    );
  };

  const renderSkills = () => {
    if (visibleSkills.length === 0) {
      return (
        <div className="flex min-h-[220px] flex-col items-center justify-center text-center">
          <strong className="text-sm text-foreground">{i18nService.t('pluginManagerNoSkillsTitle')}</strong>
          <span className="mt-1 text-xs text-secondary">{i18nService.t('pluginManagerNoSkillsHint')}</span>
        </div>
      );
    }
    const groupedSkills = groupCapabilityItems(visibleSkills, skill => {
      const origin = resolveSkillInstallOrigin(skill, localSkillInstances[skill.id]);
      if (origin === SkillInstallOrigin.BuiltIn) return CapabilityGroup.Builtin;
      if (origin === SkillInstallOrigin.Store) return CapabilityGroup.Store;
      return CapabilityGroup.Personal;
    });
    return (
      <div className="space-y-4">
        {groupedSkills.map(group => (
          <section key={group.id}>
            <h3 className="mb-2 px-1 text-[12px] font-semibold text-secondary">
              {i18nService.t(CAPABILITY_GROUP_LABEL_KEYS[group.id])}
            </h3>
            <div className="overflow-hidden rounded-[14px] border border-border bg-surface">
        {group.items.map((skill, index) => {
          const locked = skill.isBuiltIn || skill.canDisable === false;
          const operating = operatingId === skill.id;
          const menuKind = resolveSkillCapabilityMenuKind(skill, localSkillInstances[skill.id]);
          const menuItems = menuKind === SkillCapabilityMenuKind.Store
            ? [
              {
                key: 'use',
                label: i18nService.t('pluginActionUseInChat'),
                icon: <ChatBubbleLeftIcon className="h-4 w-4 text-secondary" />,
                disabled: !onUseSkill,
                onSelect: () => {
                  onUseSkill?.(skill.id);
                  onClose();
                },
              },
              {
                key: 'share',
                label: i18nService.t('skillShareLink'),
                icon: <ClipboardDocumentIcon className="h-4 w-4 text-secondary" />,
                onSelect: () => { void handleCopyStoreSkillShareLink(skill); },
              },
              {
                key: 'update',
                label: i18nService.t('pluginActionCheckUpdate'),
                icon: <ArrowPathIcon className="h-4 w-4 text-secondary" />,
                trailing: (
                  <span className="text-[11px] text-secondary">
                    v{skill.version || '1.0.0'}
                  </span>
                ),
                onSelect: openSkillUpdateCenter,
              },
              {
                key: 'delete',
                label: i18nService.t('pluginActionUninstall'),
                icon: <TrashIcon className="h-4 w-4" />,
                destructive: true,
                separatorBefore: true,
                onSelect: () => setPendingDeleteSkill(skill),
              },
            ]
            : menuKind === SkillCapabilityMenuKind.Local
              ? [
                {
                  key: 'open-local-directory',
                  label: i18nService.t('skillOpenLocalDirectory'),
                  icon: <FolderOpenIcon className="h-4 w-4 text-secondary" />,
                  onSelect: () => { void handleOpenLocalSkillDirectory(skill); },
                },
                ...(canSubmitPersonalSkill && !kitOwnedSkillIds.has(skill.id)
                  ? [{
                    key: 'submit',
                    label: i18nService.t('skillSubmitToStore'),
                    icon: <ArrowUpTrayIcon className="h-4 w-4 text-secondary" />,
                    onSelect: () => setSubmittingSkill(skill),
                  }]
                  : []),
                {
                  key: 'delete',
                  label: i18nService.t('deleteSkill'),
                  icon: <TrashIcon className="h-4 w-4" />,
                  destructive: true,
                  separatorBefore: true,
                  onSelect: () => setPendingDeleteSkill(skill),
                },
              ]
              : [];
          return (
            <div
              key={skill.id}
              className={`group grid min-h-[62px] grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 px-3.5 py-2.5 ${
                index < group.items.length - 1 ? 'border-b border-border' : ''
              }`}
            >
              <SkillIconTile
                icon={skillService.getSkillIcon(skill.id)}
                seed={skill.id}
                className="h-9 w-9 rounded-[10px]"
                iconClassName="h-[18px] w-[18px]"
              />
              <div className="min-w-0">
                <strong className="block truncate text-[13.5px] font-semibold text-foreground">
                  {skill.name}
                </strong>
                <p className="truncate text-xs leading-5 text-secondary">{skill.description}</p>
                <LocalResourceBadges
                  instance={localSkillInstances[skill.id]}
                  isBuiltIn={skill.isBuiltIn}
                  showRoute={false}
                  className="mt-1"
                />
              </div>
              <div className="flex items-center gap-2">
                {locked ? (
                  <span className="rounded-md bg-surface-raised px-2 py-1 text-[11px] font-semibold text-secondary">
                    {i18nService.t('pluginSkillLocked')}
                  </span>
                ) : (
                  <>
                    {!operating && (
                      <CardOverflowMenu
                        className={HOVER_OVERFLOW_MENU_CLASS}
                        menuWidthPx={184}
                        items={menuItems}
                      />
                    )}
                    {operating ? (
                      <ArrowPathIcon className="h-4 w-4 animate-spin text-secondary" />
                    ) : renderSwitch(
                      skill.enabled,
                      false,
                      `${i18nService.t(skill.enabled ? 'disable' : 'enable')} ${skill.name}`,
                      () => { void handleToggleSkill(skill.id, !skill.enabled); },
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
            </div>
          </section>
        ))}
      </div>
    );
  };

  const renderConnectors = () => {
    if (visibleConnectors.length === 0) {
      return (
        <div className="flex min-h-[220px] flex-col items-center justify-center text-center">
          <LinkIcon className="mb-2 h-8 w-8 text-secondary" />
          <strong className="text-sm text-foreground">{i18nService.t('pluginManagerNoConnectorsTitle')}</strong>
          <span className="mt-1 max-w-[340px] text-xs leading-5 text-secondary">
            {i18nService.t('pluginManagerNoConnectorsHint')}
          </span>
        </div>
      );
    }
    return (
      <div className="overflow-hidden rounded-[14px] border border-border bg-surface">
        {visibleConnectors.map((server, index) => {
          const state = runtime.oauthStates[server.id] ?? McpOAuthState.Unknown;
          const needsAuth = server.auth === 'oauth' && state !== McpOAuthState.Authorized;
          const operating = operatingId === server.id;
          return (
            <div
              key={server.id}
              className={`grid min-h-[62px] grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 px-3.5 py-2.5 ${
                index < visibleConnectors.length - 1 ? 'border-b border-border' : ''
              }`}
            >
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] bg-surface-raised text-secondary">
                <LinkIcon className="h-[18px] w-[18px]" />
              </span>
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-1.5">
                  <strong className="truncate text-[13.5px] font-semibold text-foreground">
                    {server.name}
                  </strong>
                  {needsAuth && (
                    <span className="rounded-md bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                      {i18nService.t('pluginNeedsAuth')}
                    </span>
                  )}
                </div>
                <p className="truncate text-xs leading-5 text-secondary">{server.description}</p>
              </div>
              <div className="flex items-center gap-2">
                {needsAuth ? (
                  <button
                    type="button"
                    disabled={operating}
                    onClick={() => { void handleConnectOAuth(server.id); }}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-3 text-[12.5px] font-semibold text-foreground hover:bg-surface-raised disabled:opacity-50"
                  >
                    {operating ? <ArrowPathIcon className="h-3.5 w-3.5 animate-spin" /> : <LinkIcon className="h-3.5 w-3.5" />}
                    {i18nService.t('pluginActionConnect')}
                  </button>
                ) : operating ? (
                  <ArrowPathIcon className="h-4 w-4 animate-spin text-secondary" />
                ) : (
                  renderSwitch(server.enabled, false, i18nService.t('pluginSwitchAria').replace('{name}', server.name), () => {
                    void handleToggleConnector(server.id, !server.enabled);
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const tabs: Array<{ id: ManagerTab; label: string; count: number }> = [
    {
      id: ManagerTab.Plugins,
      label: i18nService.t('plugins'),
      count: plugins.filter(kit => Boolean(installedKits[kit.id])).length,
    },
    { id: ManagerTab.Skills, label: i18nService.t('skills'), count: runtime.skills.length },
    { id: ManagerTab.Connectors, label: i18nService.t('connectors'), count: runtime.servers.length },
  ];

  return (
    <>
    <Modal
      onClose={onClose}
      ariaLabelledby="capability-manager-title"
      overlayClassName={MODAL_OVERLAY_CONFIRM_CLASS}
      className={`flex max-h-[min(760px,calc(100vh-48px))] min-h-[360px] w-[min(900px,calc(100vw-32px))] flex-col overflow-hidden rounded-[20px] p-0 ${MODAL_SURFACE_CLASS}`}
    >
      <div className="relative flex h-14 shrink-0 items-center justify-center px-14">
        <h2 id="capability-manager-title" className="m-0 text-base font-semibold text-foreground">
          {i18nService.t('pluginManagerTitle')}
        </h2>
        <button
          type="button"
          aria-label={i18nService.t('pluginManagerClose')}
          onClick={onClose}
          className="absolute right-3.5 top-3 inline-flex h-8 w-8 items-center justify-center rounded-lg text-secondary hover:bg-surface-raised hover:text-foreground"
        >
          <XMarkIcon className="h-4 w-4" />
        </button>
      </div>

      {!showSkillUpdateCenter && (
        <div className="flex shrink-0 items-center gap-2.5 px-5 pb-3">
          <label className="relative min-w-0 flex-1">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-secondary" />
            <input
              type="search"
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder={i18nService.t('pluginManagerSearch')}
              aria-label={i18nService.t('pluginManagerSearch')}
              className="h-9 w-full rounded-[10px] border border-border bg-surface pl-9 pr-3 text-[13px] text-foreground placeholder:text-secondary focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15"
            />
          </label>
        </div>
      )}

      {!showSkillUpdateCenter && (
        <div className="flex shrink-0 items-center gap-5 border-b border-border px-5" role="tablist">
          {tabs.map(tab => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => { setActiveTab(tab.id); setQuery(''); setError(''); }}
              className={`relative inline-flex h-10 items-center gap-1.5 text-[13.5px] font-semibold transition-colors ${
                activeTab === tab.id ? 'text-foreground' : 'text-secondary hover:text-foreground'
              }`}
            >
              {tab.label}
              <span className="text-[11.5px] font-medium text-secondary">{tab.count}</span>
              {activeTab === tab.id && (
                <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-primary" aria-hidden="true" />
              )}
            </button>
          ))}
        </div>
      )}

      <div className={`min-h-0 overflow-y-auto bg-surface px-5 pb-5 ${showSkillUpdateCenter ? 'pt-4' : 'pt-3.5'}`}>
        {error && (
          <div className="mb-3 rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs leading-5 text-red-700 dark:text-red-300" role="alert">
            {error}
          </div>
        )}
        {showSkillUpdateCenter ? (
          renderSkillUpdateCenter()
        ) : loading ? (
          <div className="grid gap-2.5">
            {[0, 1, 2, 3].map(index => (
              <div key={index} className="h-[62px] animate-pulse rounded-[14px] bg-surface-raised" />
            ))}
          </div>
        ) : activeTab === ManagerTab.Plugins ? renderPlugins()
          : activeTab === ManagerTab.Skills ? renderSkills()
            : renderConnectors()}
      </div>
    </Modal>
    {pendingUninstallKit && (
      <Modal
        onClose={() => {
          if (operatingId !== pendingUninstallKit.id) setPendingUninstallKit(null);
        }}
        ariaLabelledby="plugin-manager-uninstall-title"
        overlayClassName={MODAL_OVERLAY_CONFIRM_CLASS}
        className={`w-full max-w-sm overflow-hidden ${MODAL_SURFACE_CLASS}`}
      >
        <div className="px-5 py-4">
          <h2
            id="plugin-manager-uninstall-title"
            className="text-base font-semibold text-foreground"
          >
            {i18nService.t('pluginUninstallTitle')}
          </h2>
          <p className="mt-1.5 text-sm leading-5 text-secondary">
            {i18nService.t('pluginUninstallConfirm').replace(
              '{name}',
              resolveLocalizedText(pendingUninstallKit.name),
            )}
          </p>
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-4">
          <button
            type="button"
            disabled={operatingId === pendingUninstallKit.id}
            onClick={() => setPendingUninstallKit(null)}
            className="h-8 rounded-lg px-3 text-sm font-medium text-secondary transition-colors hover:bg-surface-raised"
          >
            {i18nService.t('pluginActionCancel')}
          </button>
          <button
            type="button"
            disabled={operatingId === pendingUninstallKit.id}
            onClick={() => { void handleUninstallPlugin(pendingUninstallKit); }}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-red-600 px-3.5 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
          >
            {operatingId === pendingUninstallKit.id && (
              <ArrowPathIcon className="h-3.5 w-3.5 animate-spin" />
            )}
            {i18nService.t('pluginUninstallButton')}
          </button>
        </div>
      </Modal>
    )}
    {pendingDeleteSkill && (
      <Modal
        onClose={() => {
          if (operatingId !== pendingDeleteSkill.id) setPendingDeleteSkill(null);
        }}
        ariaLabelledby="skill-manager-delete-title"
        overlayClassName={MODAL_OVERLAY_CONFIRM_CLASS}
        className={`w-full max-w-sm overflow-hidden ${MODAL_SURFACE_CLASS}`}
      >
        <div className="px-5 py-4">
          <h2
            id="skill-manager-delete-title"
            className="text-base font-semibold text-foreground"
          >
            {i18nService.t('deleteSkill')}
          </h2>
          <p className="mt-1.5 text-sm leading-5 text-secondary">
            {i18nService.t('skillDeleteConfirm').replace('{name}', pendingDeleteSkill.name)}
          </p>
          <p className="mt-1.5 text-xs leading-5 text-secondary">
            {i18nService.t('skillDeleteDetail')}
          </p>
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-4">
          <button
            type="button"
            disabled={operatingId === pendingDeleteSkill.id}
            onClick={() => setPendingDeleteSkill(null)}
            className="h-8 rounded-lg px-3 text-sm font-medium text-secondary transition-colors hover:bg-surface-raised"
          >
            {i18nService.t('cancel')}
          </button>
          <button
            type="button"
            disabled={operatingId === pendingDeleteSkill.id}
            onClick={() => { void handleDeleteSkill(pendingDeleteSkill); }}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-red-600 px-3.5 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
          >
            {operatingId === pendingDeleteSkill.id && (
              <ArrowPathIcon className="h-3.5 w-3.5 animate-spin" />
            )}
            {i18nService.t('deleteSkill')}
          </button>
        </div>
      </Modal>
    )}
    {submittingSkill && (
      <SkillSubmissionModal
        skill={submittingSkill}
        instance={localSkillInstances[submittingSkill.id] ?? null}
        onClose={() => setSubmittingSkill(null)}
        onSubmitted={() => {
          void refreshLocalSkillInstances();
        }}
      />
    )}
    </>
  );
};

export default CapabilityManagerModal;

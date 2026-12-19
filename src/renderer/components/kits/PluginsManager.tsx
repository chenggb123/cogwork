import { ArrowPathIcon, CheckIcon } from '@heroicons/react/20/solid';
import {
  ChatBubbleOvalLeftEllipsisIcon,
  ChevronRightIcon,
  LinkIcon,
  PuzzlePieceIcon,
  ShieldCheckIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import type { LocalResourceInstance } from '../../../shared/resources/localInstances';
import { selectEnterpriseAccountContext } from '../../features/enterpriseAccount/selectors';
import { i18nService } from '../../services/i18n';
import { installedLocalKits, kitService } from '../../services/kit';
import { listLocalResources, onLocalResourcesChanged } from '../../services/localResources';
import { mcpService } from '../../services/mcp';
import {
  connectPluginComponents,
  getPluginComponentState,
  loadPluginRuntimeSnapshot,
  pluginCliComponents,
  PluginComponentState,
  pluginConnectorComponents,
  type PluginRuntimeSnapshot,
} from '../../services/pluginRuntime';
import {
  REQUIRED_KITS_UPDATED_EVENT,
  synchronizeRequiredEnterpriseKits,
} from '../../services/requiredEnterpriseKitsSynchronizer';
import { compareVersions, resolveLocalizedText } from '../../services/skill';
import { setInstalledKits as setInstalledKitsAction, setMarketplaceKits } from '../../store/slices/kitSlice';
import type { InstalledKit, MarketplaceKit } from '../../types/kit';
import { emitToast } from '../../utils/toast';
import Modal from '../common/Modal';
import ErrorMessage from '../ErrorMessage';
import SearchIcon from '../icons/SearchIcon';
import { ToastTone } from '../Toast';
import { MODAL_OVERLAY_CONFIRM_CLASS, MODAL_SURFACE_CLASS } from '../ui/overlayStyles';
import { collectKitCategories, filterKitsByCategory } from './kitCategoryFilter';
import KitIcon from './KitIcon';

interface PluginsManagerProps {
  onTryAsking?: (text: string, kitId: string) => void;
  onUseKit?: (kitId: string) => void;
  installDisabled?: boolean;
  hideDescription?: boolean;
  searchQuery?: string;
  onSearchQueryChange?: (value: string) => void;
}

type PluginOperation = 'install' | 'connect';

const EMPTY_RUNTIME: PluginRuntimeSnapshot = {
  servers: [],
  oauthStates: {},
  skills: [],
};

const asRecord = (value: unknown): Record<string, unknown> => (
  value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
);

const text = (value: unknown): string => (
  typeof value === 'string' ? value.trim() : ''
);

const connectorLabel = (connector: unknown, index: number): string => (
  text(asRecord(connector).name)
  || i18nService.t('pluginFallbackConnector').replace('{index}', String(index + 1))
);

const cliLabel = (tool: unknown, index: number): string => (
  text(asRecord(tool).name)
  || i18nService.t('pluginFallbackCli').replace('{index}', String(index + 1))
);

const pluginKindLabel = (kit: MarketplaceKit): string => {
  const skillCount = kit.skills?.list.length ?? 0;
  const connectionCount = pluginConnectorComponents(kit).length
    + pluginCliComponents(kit).length;
  if (connectionCount > 0) {
    return i18nService.t(skillCount > 0 ? 'pluginKindConnectorSkill' : 'pluginKindConnector');
  }
  return i18nService.t('pluginKindSkills');
};

const pluginCategoryLabel = (kit: MarketplaceKit): string => (
  kit.categoryLabel ? resolveLocalizedText(kit.categoryLabel) : ''
);

const pluginMetaLabel = (kit: MarketplaceKit): string => {
  const parts = [pluginKindLabel(kit)];
  const skillCount = kit.skills?.list.length ?? 0;
  if (skillCount > 0) {
    parts.push(i18nService.t('pluginMetaSkillCount').replace('{count}', String(skillCount)));
  }
  const connectionCount = pluginConnectorComponents(kit).length
    + pluginCliComponents(kit).length;
  if (connectionCount > 0) {
    parts.push(i18nService.t('pluginMetaConnectionCount').replace('{count}', String(connectionCount)));
  }
  return parts.join(' · ');
};

const pluginSearchText = (kit: MarketplaceKit): string => [
  resolveLocalizedText(kit.name),
  resolveLocalizedText(kit.description),
  pluginKindLabel(kit),
  pluginCategoryLabel(kit),
  ...(kit.skills?.list ?? []).flatMap(skill => [
    skill.id,
    resolveLocalizedText(skill.name),
  ]),
  ...pluginConnectorComponents(kit).flatMap(item => [text(item.id), text(item.name)]),
  ...pluginCliComponents(kit).flatMap(item => [text(item.id), text(item.name)]),
].filter(Boolean).join(' ').toLowerCase();

const componentStateLabel = (state: PluginComponentState): {
  label: string;
  className: string;
} => {
  switch (state) {
    case PluginComponentState.Connected:
      return { label: i18nService.t('pluginStateConnected'), className: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' };
    case PluginComponentState.Ready:
      return { label: i18nService.t('pluginStateReady'), className: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' };
    case PluginComponentState.NeedsAuth:
      return { label: i18nService.t('pluginStateNeedsAuth'), className: 'bg-amber-500/10 text-amber-700 dark:text-amber-300' };
    case PluginComponentState.NeedsConfig:
      return { label: i18nService.t('pluginStateNeedsConfig'), className: 'bg-amber-500/10 text-amber-700 dark:text-amber-300' };
    case PluginComponentState.Disabled:
      return { label: i18nService.t('pluginStateDisabled'), className: 'bg-surface-raised text-secondary' };
    default:
      return { label: i18nService.t('pluginStateNotInstalled'), className: 'bg-surface-raised text-secondary' };
  }
};

const PluginsManager: React.FC<PluginsManagerProps> = ({
  onTryAsking,
  onUseKit,
  installDisabled = false,
  searchQuery,
  onSearchQueryChange,
}) => {
  const dispatch = useDispatch();
  const enterpriseAccountContext = useSelector(selectEnterpriseAccountContext);
  const [kits, setKits] = useState<MarketplaceKit[]>([]);
  const [installedKits, setInstalledKits] = useState<Record<string, InstalledKit>>({});
  const [runtimeSnapshot, setRuntimeSnapshot] = useState<PluginRuntimeSnapshot>(EMPTY_RUNTIME);
  const [loading, setLoading] = useState(true);
  const [catalogWarning, setCatalogWarning] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [selectedKitId, setSelectedKitId] = useState<string | null>(null);
  const [operatingKitId, setOperatingKitId] = useState<string | null>(null);
  const [operation, setOperation] = useState<PluginOperation | null>(null);
  const [actionError, setActionError] = useState('');
  const [localSkillInstances, setLocalSkillInstances] = useState<Record<string, LocalResourceInstance>>({});
  const loadRequestId = useRef(0);

  const effectiveSearchQuery = searchQuery ?? searchInput;
  const setEffectiveSearchQuery = onSearchQueryChange ?? setSearchInput;

  const refreshRuntime = useCallback(async () => {
    try {
      setRuntimeSnapshot(await loadPluginRuntimeSnapshot());
    } catch (error) {
      console.warn('[PluginsManager] Failed to load local plugin runtime:', error);
    }
  }, []);

  const refreshLocalSkillInstances = useCallback(async () => {
    try {
      const items = await listLocalResources('skill');
      setLocalSkillInstances(Object.fromEntries(items.map(item => [item.id, item])));
    } catch {
      // Keep the last known local state.
    }
  }, []);

  useEffect(() => {
    void refreshLocalSkillInstances();
    return onLocalResourcesChanged(() => {
      void refreshLocalSkillInstances();
    });
  }, [refreshLocalSkillInstances]);

  const loadData = useCallback(async (forceRefresh = false) => {
    const requestId = ++loadRequestId.current;
    setLoading(true);
    try {
      const [catalog, installed, runtime] = await Promise.all([
        kitService.fetchMarketplaceCatalog({ forceRefresh }),
        kitService.getInstalledKits(),
        loadPluginRuntimeSnapshot(),
      ]);
      if (requestId !== loadRequestId.current) return;
      setKits([...catalog.kits, ...installedLocalKits(installed)]);
      setCatalogWarning(Boolean(catalog.error));
      setInstalledKits(installed);
      setRuntimeSnapshot(runtime);
      dispatch(setMarketplaceKits(catalog.kits));
      dispatch(setInstalledKitsAction(installed));
    } catch (error) {
      console.error('[PluginsManager] Failed to load plugin data:', error);
      if (requestId === loadRequestId.current) setCatalogWarning(true);
    } finally {
      if (requestId === loadRequestId.current) setLoading(false);
    }
  }, [dispatch]);

  useEffect(() => {
    void loadData();
    const handleOnline = () => { void loadData(true); };
    const unsubscribeKits = kitService.onChanged(() => { void loadData(); });
    const unsubscribeMcp = mcpService.onChanged(() => { void refreshRuntime(); });
    const unsubscribeSkills = window.electron.skills.onChanged(() => { void refreshRuntime(); });
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
      unsubscribeKits();
      unsubscribeMcp();
      unsubscribeSkills();
      loadRequestId.current += 1;
    };
  }, [loadData, refreshRuntime]);

  const requiredKitScopeKey = enterpriseAccountContext
    ? `${enterpriseAccountContext.enterpriseId}:${enterpriseAccountContext.memberId}`
    : '';

  useEffect(() => {
    let active = true;
    const applyInstalledKits = (installed: Record<string, InstalledKit>) => {
      if (!active) return;
      setInstalledKits(installed);
      dispatch(setInstalledKitsAction(installed));
    };
    const refreshInstalled = () => {
      void kitService.getInstalledKits().then(applyInstalledKits);
    };
    window.addEventListener(REQUIRED_KITS_UPDATED_EVENT, refreshInstalled);
    void synchronizeRequiredEnterpriseKits(requiredKitScopeKey, { installDisabled })
      .then(result => {
        if (result.installedKits) applyInstalledKits(result.installedKits);
      })
      .catch(error => {
        console.warn('[PluginsManager] Required plugin synchronization failed:', error);
      });
    return () => {
      active = false;
      window.removeEventListener(REQUIRED_KITS_UPDATED_EVENT, refreshInstalled);
    };
  }, [dispatch, installDisabled, requiredKitScopeKey]);

  const language = i18nService.getLanguage() === 'en' ? 'en' : 'zh';
  const categoryOptions = useMemo(
    () => collectKitCategories(kits, language),
    [kits, language],
  );

  useEffect(() => {
    if (selectedCategoryId && !categoryOptions.some(item => item.id === selectedCategoryId)) {
      setSelectedCategoryId(null);
    }
  }, [categoryOptions, selectedCategoryId]);

  const filteredKits = useMemo(() => {
    let result = filterKitsByCategory(kits, selectedCategoryId);
    const query = effectiveSearchQuery.trim().toLowerCase();
    if (query) {
      result = result.filter(kit => pluginSearchText(kit).includes(query));
    }
    return [...result].sort((left, right) => (
      Number(Boolean(installedKits[right.id])) - Number(Boolean(installedKits[left.id]))
    ));
  }, [effectiveSearchQuery, installedKits, kits, selectedCategoryId]);

  const selectedKit = selectedKitId
    ? kits.find(kit => kit.id === selectedKitId) ?? null
    : null;

  const kitIsEnabled = (kitId: string): boolean => installedKits[kitId]?.enabled !== false;

  const kitRuntimeState = (kit: MarketplaceKit) => {
    const connectors = pluginConnectorComponents(kit);
    const cliTools = pluginCliComponents(kit);
    const states = [
      ...connectors.map(item => getPluginComponentState(item, 'connector', runtimeSnapshot)),
      ...cliTools.map(item => getPluginComponentState(item, 'cli', runtimeSnapshot)),
    ];
    const hasRuntimeComponents = states.length > 0;
    const needsConnection = hasRuntimeComponents
      && states.some(state => state !== PluginComponentState.Connected && state !== PluginComponentState.Ready);
    return { connectors, cliTools, states, hasRuntimeComponents, needsConnection };
  };

  const kitContainsPersonalModification = (kit: MarketplaceKit): boolean => (
    (kit.skills?.list ?? []).some(skillRef => Boolean(localSkillInstances[skillRef.id]?.forkedFromStoreId))
  );

  const getUpdateInfo = (kit: MarketplaceKit) => {
    const installed = installedKits[kit.id];
    if (!installed || !kit.version) return null;
    return compareVersions(kit.version, installed.version) > 0
      ? { installedVersion: installed.version, currentVersion: kit.version }
      : null;
  };

  const handleInstall = async (kit: MarketplaceKit): Promise<boolean> => {
    if (installDisabled) {
      setActionError(i18nService.t('enterpriseSkillInstallDisabled'));
      return false;
    }
    setOperatingKitId(kit.id);
    setOperation('install');
    setActionError('');
    try {
      const result = await kitService.installKit(kit);
      if (!result.success) {
        setActionError(result.error || i18nService.t('kitInstallFailed').replace('{name}', resolveLocalizedText(kit.name)));
        return false;
      }
      const installed = await kitService.getInstalledKits();
      setInstalledKits(installed);
      dispatch(setInstalledKitsAction(installed));
      const wasInstalled = Boolean(installedKits[kit.id]);
      emitToast(
        i18nService.t(wasInstalled ? 'pluginUpdatedToast' : 'pluginInstalledToast')
          .replace('{name}', resolveLocalizedText(kit.name)),
        ToastTone.Success,
      );
      return true;
    } catch (error) {
      setActionError(error instanceof Error ? error.message : i18nService.t('kitInstallFailed').replace('{name}', resolveLocalizedText(kit.name)));
      return false;
    } finally {
      setOperatingKitId(null);
      setOperation(null);
    }
  };

  const handleConnect = async (kit: MarketplaceKit) => {
    setOperatingKitId(kit.id);
    setOperation('connect');
    setActionError('');
    try {
      if (!installedKits[kit.id]) {
        const installed = await handleInstall(kit);
        if (!installed) return;
      }
      const result = await connectPluginComponents(kit);
      await refreshRuntime();
      if (!result.success && result.error) setActionError(result.error);
      if (result.success && installedKits[kit.id]?.enabled === false) {
        const enabled = await kitService.setEnabled(kit.id, true);
        if (enabled.success && enabled.installed) {
          setInstalledKits(enabled.installed);
          dispatch(setInstalledKitsAction(enabled.installed));
        }
      }
      if (result.connected.length > 0) {
        emitToast(
          i18nService.t('pluginConnectedToast')
            .replace('{name}', resolveLocalizedText(kit.name))
            .replace('{count}', String(result.connected.length)),
          ToastTone.Success,
        );
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : i18nService.t('pluginConnectFailed'));
    } finally {
      setOperatingKitId(null);
      setOperation(null);
    }
  };

  const handleUseKit = (kit: MarketplaceKit) => {
    if (!onUseKit) return;
    setSelectedKitId(null);
    onUseKit(kit.id);
  };

  const handleEnableKit = async (kitId: string) => {
    setOperatingKitId(kitId);
    setActionError('');
    try {
      const result = await kitService.setEnabled(kitId, true);
      if (!result.success) {
        setActionError(result.error || i18nService.t('pluginManagerUpdatePluginFailed'));
        return;
      }
      if (result.installed) {
        setInstalledKits(result.installed);
        dispatch(setInstalledKitsAction(result.installed));
      }
    } finally {
      setOperatingKitId(null);
    }
  };

  const handleTryAsking = (prompt: string, kitId: string) => {
    if (!onTryAsking) return;
    setSelectedKitId(null);
    onTryAsking(prompt, kitId);
  };

  const primaryAction = (
    kit: MarketplaceKit,
  ): { label: string; kind: 'install' | 'connect' | 'use' | 'enable' } => {
    if (!installedKits[kit.id]) return { label: i18nService.t('pluginActionInstall'), kind: 'install' };
    return {
      label: i18nService.t(onUseKit ? 'pluginActionGoToChat' : 'pluginActionEnabled'),
      kind: 'use',
    };
  };

  const renderIcon = (kit: MarketplaceKit, size: 'sm' | 'md' | 'lg' = 'md') => {
    const wrapper = size === 'lg'
      ? 'h-[52px] w-[52px] rounded-[14px]'
      : size === 'sm'
        ? 'h-9 w-9 rounded-[10px]'
        : 'h-11 w-11 rounded-[12px]';
    const image = size === 'lg' ? 'h-8 w-8' : size === 'sm' ? 'h-6 w-6' : 'h-8 w-8';
    return (
      <KitIcon
        icon={kit.icon}
        seed={kit.id}
        className={wrapper}
        fallbackIconClassName={image}
      />
    );
  };

  const renderPluginCard = (kit: MarketplaceKit) => {
    const installed = Boolean(installedKits[kit.id]);
    const enabled = kitIsEnabled(kit.id);
    const runtimeState = kitRuntimeState(kit);
    const action = primaryAction(kit);
    const operating = operatingKitId === kit.id;
    const updateInfo = getUpdateInfo(kit);

    return (
      <article
        key={kit.id}
        className="group grid min-h-[92px] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-[14px] border border-transparent px-2.5 py-3 transition-colors hover:border-primary/10 hover:bg-surface-raised"
      >
        <button
          type="button"
          aria-label={i18nService.t('pluginViewAria').replace('{name}', resolveLocalizedText(kit.name))}
          onClick={() => {
            setActionError('');
            setSelectedKitId(kit.id);
          }}
          className="grid min-w-0 cursor-pointer grid-cols-[44px_minmax(0,1fr)] items-center gap-3 rounded-[10px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
        >
          {renderIcon(kit)}
          <div className="min-w-0">
            <div className="mb-0.5 flex min-w-0 items-center gap-1.5">
              <h3 className="truncate text-[14px] font-semibold text-foreground">
                {resolveLocalizedText(kit.name)}
              </h3>
              {runtimeState.needsConnection && (
                <span className="shrink-0 rounded-[6px] bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  {i18nService.t('pluginNeedsAuth')}
                </span>
              )}
              {updateInfo && (
                <span className="shrink-0 rounded-[6px] bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  {i18nService.t('pluginUpdateAvailable')}
                </span>
              )}
            </div>
            <p className="mb-1.5 line-clamp-2 min-h-[38px] text-[12.5px] leading-[1.5] text-secondary">
              {resolveLocalizedText(kit.description)}
            </p>
            <div className="flex items-center gap-1.5 truncate text-[11.5px] text-secondary/85">
              <span>{pluginMetaLabel(kit)}</span>
              {installed && kitContainsPersonalModification(kit) && (
                <span className="text-primary">· {i18nService.t('pluginContainsPersonalChanges')}</span>
              )}
            </div>
          </div>
        </button>
        <button
          type="button"
          disabled={operating || (installDisabled && action.kind === 'install') || (installed && !enabled)}
          aria-label={installed ? action.label : undefined}
          title={installed ? action.label : undefined}
          onClick={() => {
            if (action.kind === 'install') void handleInstall(kit);
            else handleUseKit(kit);
          }}
          className={`inline-flex h-8 shrink-0 items-center justify-center rounded-[9px] border text-[12.5px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
            installed && enabled
              ? 'w-8 border-primary/25 bg-surface text-primary hover:border-primary/40 hover:bg-primary-muted'
              : installed
                ? 'w-8 border-primary/25 bg-surface text-primary'
                : 'min-w-[58px] border-border bg-surface px-3 text-foreground hover:border-primary/25 hover:bg-primary-muted hover:text-primary'
          }`}
        >
          {operating && operation === 'install' ? (
            <ArrowPathIcon className="h-3.5 w-3.5 animate-spin" />
          ) : installed ? (
            <ChatBubbleOvalLeftEllipsisIcon className="h-4 w-4" aria-hidden="true" />
          ) : (
            action.label
          )}
        </button>
      </article>
    );
  };

  const renderComponentRows = (kit: MarketplaceKit) => {
    const runtimeState = kitRuntimeState(kit);
    const skillRows = (kit.skills?.list ?? []).map(skill => (
      <div key={`skill:${skill.id}`} className="grid min-h-[58px] grid-cols-[30px_minmax(0,1fr)_auto] items-center gap-2.5 border-b border-border px-3 py-2 last:border-b-0">
        <span className="inline-flex h-7 w-7 items-center justify-center rounded-[8px] bg-primary-muted text-primary">
          <PuzzlePieceIcon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <div className="truncate text-[13px] font-semibold text-foreground">
            {resolveLocalizedText(skill.name)}
          </div>
          <div className="line-clamp-2 text-[11.5px] leading-[1.45] text-secondary">
            {skill.description
              ? resolveLocalizedText(skill.description)
              : i18nService.t('pluginSkillComponentHint')}
          </div>
        </div>
        <span className="rounded-[6px] bg-surface-raised px-1.5 py-0.5 text-[11px] font-semibold text-secondary">
          {i18nService.t('skills')}
        </span>
      </div>
    ));
    const connectorRows = runtimeState.connectors.map((connector, index) => {
      const state = componentStateLabel(getPluginComponentState(connector, 'connector', runtimeSnapshot));
      const record = asRecord(connector);
      return (
        <div key={`connector:${text(record.id) || index}`} className="grid min-h-[58px] grid-cols-[30px_minmax(0,1fr)_auto] items-center gap-2.5 border-b border-border px-3 py-2 last:border-b-0">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-[8px] bg-surface-raised text-secondary">
            <LinkIcon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold text-foreground">
              {connectorLabel(connector, index)}
            </div>
            <div className="line-clamp-2 text-[11.5px] leading-[1.45] text-secondary">
              {text(record.description) || i18nService.t('pluginConnectorComponentHint')}
            </div>
          </div>
          <span className={`rounded-[6px] px-1.5 py-0.5 text-[11px] font-semibold ${state.className}`}>
            {state.label}
          </span>
        </div>
      );
    });
    const cliRows = runtimeState.cliTools.map((tool, index) => {
      const state = componentStateLabel(getPluginComponentState(tool, 'cli', runtimeSnapshot));
      const record = asRecord(tool);
      const cliDetail = text(record.description)
        || i18nService.t('pluginCliComponentHint');
      return (
        <div key={`cli:${text(record.id) || index}`} className="grid min-h-[58px] grid-cols-[30px_minmax(0,1fr)_auto] items-center gap-2.5 border-b border-border px-3 py-2 last:border-b-0">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-[8px] bg-surface-raised text-secondary">
            <LinkIcon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold text-foreground">
              {cliLabel(tool, index)}
            </div>
            <div className="line-clamp-2 text-[11.5px] leading-[1.45] text-secondary">
              {cliDetail}
            </div>
          </div>
          <span className={`rounded-[6px] px-1.5 py-0.5 text-[11px] font-semibold ${state.className}`}>
            {state.label}
          </span>
        </div>
      );
    });
    return [...skillRows, ...connectorRows, ...cliRows];
  };

  const renderDetailModal = () => {
    if (!selectedKit) return null;
    const installed = Boolean(installedKits[selectedKit.id]);
    const action = primaryAction(selectedKit);
    const runtimeState = kitRuntimeState(selectedKit);
    const componentCount = (selectedKit.skills?.list.length ?? 0)
      + runtimeState.connectors.length
      + runtimeState.cliTools.length;
    const operating = operatingKitId === selectedKit.id;
    const prompts = (selectedKit.tryAsking ?? [])
      .map(prompt => resolveLocalizedText(prompt))
      .filter(Boolean);
    const hasConnections = runtimeState.connectors.length > 0
      || runtimeState.cliTools.length > 0;
    const permissionBadge = hasConnections
      ? {
        label: i18nService.t('pluginPermissionBadgeConnector'),
        className: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
      }
      : {
        label: i18nService.t('pluginPermissionBadgeSkill'),
        className: 'bg-surface-raised text-secondary',
      };

    return (
      <Modal
        onClose={() => setSelectedKitId(null)}
        ariaLabelledby="plugin-detail-title"
        overlayClassName={MODAL_OVERLAY_CONFIRM_CLASS}
        className={`flex max-h-[min(760px,calc(100vh-48px))] w-[min(620px,calc(100vw-32px))] flex-col overflow-hidden rounded-[20px] ${MODAL_SURFACE_CLASS}`}
      >
        <div className="flex shrink-0 items-start gap-3.5 px-5 pb-3 pt-5">
          {renderIcon(selectedKit, 'lg')}
          <div className="min-w-0 flex-1">
            <h2 id="plugin-detail-title" className="mb-0.5 text-[19px] font-semibold tracking-[-0.025em] text-foreground">
              {resolveLocalizedText(selectedKit.name)}
            </h2>
            <div className="mb-1 flex items-center gap-1.5 text-[11.5px] text-secondary">
              <span>v{selectedKit.version || '1.0.0'}</span>
              <span aria-hidden="true">·</span>
              <span>{pluginKindLabel(selectedKit)}</span>
            </div>
            <p className="m-0 text-[13px] leading-[1.55] text-secondary">
              {resolveLocalizedText(selectedKit.description)}
            </p>
          </div>
          <button
            type="button"
            aria-label={i18nService.t('pluginCloseDetailAria')}
            onClick={() => setSelectedKitId(null)}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-surface-raised hover:text-foreground"
          >
            <XMarkIcon className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-3">
          {actionError && (
            <div className="mb-3">
              <ErrorMessage message={actionError} onClose={() => setActionError('')} />
            </div>
          )}
          {prompts.length > 0 && (
            <>
              <div className="mb-2 mt-3 text-[13.5px] font-semibold text-foreground">
                {i18nService.t('pluginTryAsking')}
              </div>
              <div className="grid gap-1.5 rounded-[14px] border border-primary/10 bg-primary-muted/60 p-3.5">
                {prompts.map(prompt => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => handleTryAsking(prompt, selectedKit.id)}
                    className="flex min-h-9 items-center justify-between gap-2.5 rounded-[9px] bg-surface/95 px-3 py-1.5 text-left text-[12.5px] text-foreground transition-colors hover:bg-surface"
                  >
                    <span className="min-w-0 truncate">
                      <strong className="font-semibold text-primary">@{resolveLocalizedText(selectedKit.name)}</strong>{' '}
                      {prompt.replace(/^@[^\s]+\s*/u, '')}
                    </span>
                    <ChevronRightIcon className="h-3.5 w-3.5 shrink-0 text-secondary" />
                  </button>
                ))}
              </div>
            </>
          )}

          {componentCount > 0 && (
            <>
              <div className="mb-2 mt-4 flex items-center gap-2 text-[13.5px] font-semibold text-foreground">
                {i18nService.t('pluginComponents')}
                <span className="text-[12px] font-normal text-secondary">
                  {i18nService.t('pluginComponentCount').replace('{count}', String(componentCount))}
                </span>
              </div>
              <div className="overflow-hidden rounded-[12px] border border-border bg-surface">
                {renderComponentRows(selectedKit)}
              </div>
            </>
          )}

          <div className="mb-2 mt-4 text-[13.5px] font-semibold text-foreground">
            {i18nService.t('pluginPermissions')}
          </div>
          <div className="grid grid-cols-[30px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-[12px] border border-border px-3 py-2.5">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-[8px] bg-surface-raised text-secondary">
              <ShieldCheckIcon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-foreground">
                {i18nService.t(hasConnections
                  ? 'pluginPermissionConnector'
                  : 'pluginPermissionLocal')}
              </div>
              <div className="truncate text-[11.5px] text-secondary">
                {hasConnections
                  ? i18nService.t('pluginConnectionRuntimeHint')
                  : i18nService.t('pluginLocalRuntimeHint')}
              </div>
            </div>
            <span className={`rounded-[6px] px-1.5 py-0.5 text-[11px] font-semibold ${permissionBadge.className}`}>
              {permissionBadge.label}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border px-5 pb-4 pt-3.5">
          <span className="text-[12px] text-secondary">
            {installed
              ? i18nService.t(kitIsEnabled(selectedKit.id)
                ? 'pluginWorkspaceEnabled'
                : 'pluginInstalledNotEnabled')
              : i18nService.t('pluginInstallHint')}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={operating || (installDisabled && (action.kind === 'install' || action.kind === 'connect'))}
              onClick={() => {
                if (action.kind === 'connect') void handleConnect(selectedKit);
                else if (action.kind === 'install') void handleInstall(selectedKit);
                else if (action.kind === 'enable') void handleEnableKit(selectedKit.id);
                else handleUseKit(selectedKit);
              }}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] bg-primary px-4 text-[13px] font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {operating && (operation === 'install' || operation === 'connect') ? (
                <ArrowPathIcon className="h-3.5 w-3.5 animate-spin" />
              ) : action.kind === 'use' ? (
                <CheckIcon className="h-3.5 w-3.5" />
              ) : action.kind === 'connect' ? (
                <LinkIcon className="h-3.5 w-3.5" />
              ) : null}
              {operating && operation === 'connect' ? i18nService.t('pluginActionConnecting') : action.label}
            </button>
          </div>
        </div>
      </Modal>
    );
  };

  const listedKits = filteredKits;

  return (
    <div className="space-y-5">
      {actionError && !selectedKit && (
        <ErrorMessage message={actionError} onClose={() => setActionError('')} />
      )}
      {catalogWarning && (
        <div className="flex items-center justify-between gap-3 rounded-[12px] border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-[12.5px] text-amber-800 dark:text-amber-300">
          <span>{i18nService.t('pluginCatalogOffline')}</span>
          <button
            type="button"
            onClick={() => { void loadData(true); }}
            className="inline-flex items-center gap-1 font-semibold text-amber-900 hover:underline dark:text-amber-200"
          >
            <ArrowPathIcon className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {i18nService.t('pluginRetry')}
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto [scrollbar-width:none]">
          <button
            type="button"
            role="tab"
            aria-selected={!selectedCategoryId}
            onClick={() => setSelectedCategoryId(null)}
            className={`inline-flex h-[30px] shrink-0 items-center rounded-full px-3 text-[13px] font-semibold transition-colors ${
              !selectedCategoryId ? 'bg-primary-muted text-primary' : 'text-secondary hover:bg-surface-raised hover:text-foreground'
            }`}
          >
            {i18nService.t('kitAllCategories')}
          </button>
          {categoryOptions.map(category => (
            <button
              key={category.id}
              type="button"
              role="tab"
              aria-selected={selectedCategoryId === category.id}
              onClick={() => setSelectedCategoryId(category.id)}
              className={`inline-flex h-[30px] shrink-0 items-center rounded-full px-3 text-[13px] font-medium transition-colors ${
                selectedCategoryId === category.id
                  ? 'bg-primary-muted font-semibold text-primary'
                  : 'text-secondary hover:bg-surface-raised hover:text-foreground'
              }`}
            >
              {category.label}
            </button>
          ))}
        </div>
        {searchQuery === undefined && (
          <label className="relative w-full sm:w-[260px]">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-secondary" />
            <input
              type="search"
              value={searchInput}
              onChange={event => setSearchInput(event.target.value)}
              placeholder={i18nService.t('kitSearchPlaceholder')}
              aria-label={i18nService.t('kitSearchPlaceholder')}
              className="h-9 w-full rounded-[10px] border border-border bg-surface pl-9 pr-3 text-[13px] text-foreground placeholder:text-secondary focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15"
            />
          </label>
        )}
      </div>

      {loading && kits.length === 0 ? (
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3" aria-label={i18nService.t('pluginLoadingLabel')}>
          {[0, 1, 2, 3, 4, 5].map(index => (
            <div key={index} className="flex h-[92px] animate-pulse items-center gap-3 rounded-[14px] px-2.5 py-3">
              <div className="h-11 w-11 rounded-[12px] bg-surface-raised" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-2/5 rounded bg-surface-raised" />
                <div className="h-3 w-full rounded bg-surface-raised" />
                <div className="h-3 w-3/4 rounded bg-surface-raised" />
              </div>
            </div>
          ))}
        </div>
      ) : kits.length === 0 ? (
        <div className="flex min-h-[260px] flex-col items-center justify-center rounded-[16px] border border-dashed border-border px-6 text-center">
          <PuzzlePieceIcon className="mb-3 h-9 w-9 text-secondary" />
          <h3 className="mb-1 text-[15px] font-semibold text-foreground">
            {i18nService.t('pluginEmptyTitle')}
          </h3>
          <p className="mb-4 max-w-[420px] text-[13px] leading-6 text-secondary">
            {i18nService.t('pluginEmptyDescription')}
          </p>
          <button
            type="button"
            onClick={() => { void loadData(true); }}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-border bg-surface px-3.5 text-[13px] font-semibold text-foreground hover:bg-surface-raised"
          >
            <ArrowPathIcon className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {i18nService.t('pluginReload')}
          </button>
        </div>
      ) : filteredKits.length === 0 ? (
        <div className="flex min-h-[180px] flex-col items-center justify-center text-center">
          <h3 className="mb-1 text-[14px] font-semibold text-foreground">
            {i18nService.t('pluginFilterEmptyTitle')}
          </h3>
          <p className="mb-3 text-[13px] text-secondary">
            {i18nService.t('pluginFilterEmptyDescription')}
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedCategoryId(null);
              setEffectiveSearchQuery('');
            }}
            className="text-[13px] font-semibold text-primary hover:underline"
          >
            {i18nService.t('pluginClearFilters')}
          </button>
        </div>
      ) : (
        <>
          <section>
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <div className="flex items-baseline gap-2">
                <h2 className="m-0 text-[16px] font-semibold tracking-[-0.015em] text-foreground">
                  {i18nService.t(
                    effectiveSearchQuery.trim() || selectedCategoryId
                      ? 'pluginFilteredResults'
                      : 'pluginAllPlugins',
                  )}
                </h2>
                <span className="text-[12px] text-secondary">
                  {i18nService.t('pluginCount').replace('{count}', String(listedKits.length))}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-x-4 md:grid-cols-2">
              {listedKits.map(renderPluginCard)}
            </div>
          </section>
        </>
      )}

      {renderDetailModal()}
    </div>
  );
};

export default PluginsManager;

import { ArrowPathIcon, XCircleIcon as XCircleIconSolid } from '@heroicons/react/20/solid';
import {
  ArrowDownTrayIcon,
  CheckIcon,
  ExclamationTriangleIcon,
  LockClosedIcon,
  PlusIcon,
  PuzzlePieceIcon,
  ShieldCheckIcon,
  SparklesIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDispatch, useSelector } from 'react-redux';

import type { SkillSecurityReport as SkillSecurityReportData } from '../../../main/libs/skillSecurity/skillSecurityTypes';
import { ENABLE_OPENCLAW_SKILL_SYNC } from '../../../shared/featureFlags';
import {
  type LocalResourceInstance,
  LocalResourceOrigin,
  LocalResourceSecurityStatus,
} from '../../../shared/resources/localInstances';
import { isHostnameOnDomain } from '../../../shared/url/hostname';
import { selectEnterpriseAccountContext } from '../../features/enterpriseAccount/selectors';
import { getBulkUninstallableSkills } from '../../services/bulkSkillSelection';
import {
  DSH_PLUGINS_CHANGED_EVENT,
  dshHostService,
  type DshPluginSkillEntry,
} from '../../services/dshHost';
import { i18nService } from '../../services/i18n';
import { listLocalResources, onLocalResourcesChanged } from '../../services/localResources';
import { compareVersions,resolveLocalizedText, skillService } from '../../services/skill';
import { RootState } from '../../store';
import { setSkills } from '../../store/slices/skillSlice';
import { MarketplaceSkill, MarketTag,Skill } from '../../types/skill';
import { emitToast } from '../../utils/toast';
import CardOverflowMenu, { type CardOverflowMenuItem } from '../common/CardOverflowMenu';
import CardToggle from '../common/CardToggle';
import LocalResourceBadges from '../common/LocalResourceBadges';
import { MANAGEMENT_BODY_TEXT, MANAGEMENT_META_TEXT, MANAGEMENT_TITLE_TEXT } from '../common/managementTypography';
import Modal from '../common/Modal';
import ContextCleanupBanner from '../cowork/ContextCleanupBanner';
import ErrorMessage from '../ErrorMessage';
import EditIcon from '../icons/EditIcon';
import FolderOpenIcon from '../icons/FolderOpenIcon';
import LinkIcon from '../icons/LinkIcon';
import SearchIcon from '../icons/SearchIcon';
import TrashIcon from '../icons/TrashIcon';
import UploadIcon from '../icons/UploadIcon';
import { ToastTone } from '../Toast';
import { MODAL_OVERLAY_CLASS, MODAL_SURFACE_CLASS } from '../ui/overlayStyles';
import {
  getInstalledSkillAnalyticsParams,
  getMarketplaceSkillAnalyticsParams,
  reportSkillAction,
} from './analytics';
import { BUNDLED_SKILL_DISPLAY_NAMES } from './bundledSkillNames';
import SkillIconTile from './SkillIconTile';
import { SKILL_LOAD_ISSUE_I18N_KEYS } from './skillLoadIssue';
import {
  selectBuiltInSkillLibrary,
  selectSkillPlazaEntries,
  sortUserAddedSkills,
} from './skillOwnership';
import {
  filterDshPluginSkills,
  MineEmptyGuideVariant,
  normalizeSkillSearchQuery,
  resolveInstalledSkillsLayout,
} from './skillSearchLayout';
import SkillSecurityReport from './SkillSecurityReport';
import SkillSubmissionModal from './SkillSubmissionModal';
import { SKILL_TAB_LABEL_KEYS, SKILL_TAB_ORDER, SkillTab } from './skillTabs';
import { canCheckSkillUpdates } from './skillUpdateEligibility';

type ImportSourceType = 'github' | 'clawhub';
type DirectImportSource = 'zip' | 'folder' | 'remote';

const importSourceTypes: ImportSourceType[] = ['github', 'clawhub'];

const importTabConfig: Record<ImportSourceType, {
  tabLabelKey: string;
  descriptionKey: string;
  urlLabelKey: string;
  placeholderKey: string;
  examplesKey: string;
}> = {
  github: {
    tabLabelKey: 'githubTabLabel',
    descriptionKey: 'githubImportDescription',
    urlLabelKey: 'githubImportUrlLabel',
    placeholderKey: 'githubSkillPlaceholder',
    examplesKey: 'githubImportExamples',
  },
  clawhub: {
    tabLabelKey: 'clawhubTabLabel',
    descriptionKey: 'clawhubImportDescription',
    urlLabelKey: 'clawhubImportUrlLabel',
    placeholderKey: 'clawhubSkillPlaceholder',
    examplesKey: 'clawhubImportExamples',
  },
};

/** Keep the menu visible at rest and slightly stronger on hover/focus. */
const CARD_ACTION_REVEAL_CLASS =
  'opacity-80 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100';
const SKILL_CARD_ACTION_CLASS =
  'inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-[9px] bg-primary px-3 '
  + `${MANAGEMENT_META_TEXT} font-semibold text-primary-foreground transition-colors hover:bg-primary-hover `
  + 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 '
  + 'focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-50';
const SKILL_DETAIL_USE_CLASS =
  'inline-flex h-8 flex-shrink-0 items-center gap-1.5 rounded-full bg-action px-5 '
  + `${MANAGEMENT_BODY_TEXT} font-semibold text-action-foreground transition-colors hover:bg-action-hover `
  + 'disabled:cursor-not-allowed disabled:opacity-50';

interface SkillsManagerProps {
  readOnly?: boolean;
  customSkillManagementDisabled?: boolean;
  onCreateByChat?: () => void;
  initialTab?: SkillTab;
  hideDescription?: boolean;
  hideSearchBox?: boolean;
  searchQuery?: string;
  onSearchQueryChange?: (value: string) => void;
  /** Opens a new conversation with this skill pre-selected. */
  onUseSkill?: (skillId: string) => void;
}

const SkillsManager: React.FC<SkillsManagerProps> = ({
  readOnly,
  customSkillManagementDisabled = false,
  onCreateByChat,
  initialTab,
  hideDescription = false,
  hideSearchBox = false,
  searchQuery,
  onSearchQueryChange,
  onUseSkill,
}) => {
  const dispatch = useDispatch();
  const skills = useSelector((state: RootState) => state.skill.skills);
  const enterpriseAccountContext = useSelector(selectEnterpriseAccountContext);

  const [internalSkillSearchQuery, setInternalSkillSearchQuery] = useState('');
  const skillSearchQuery = searchQuery ?? internalSkillSearchQuery;
  const setSkillSearchQuery = onSearchQueryChange ?? setInternalSkillSearchQuery;
  const [dshPluginSkills, setDshPluginSkills] = useState<DshPluginSkillEntry[]>([]);
  const [localSkillInstances, setLocalSkillInstances] = useState<Record<string, LocalResourceInstance>>({});
  const [submittingSkill, setSubmittingSkill] = useState<Skill | null>(null);
  const refreshLocalSkillInstances = async (): Promise<void> => {
    try {
      const items = await listLocalResources('skill');
      setLocalSkillInstances(Object.fromEntries(items.map(item => [item.id, item])));
    } catch {
      // Keep the last known local state.
    }
  };
  useEffect(() => {
    void refreshLocalSkillInstances();
  }, []);

  useEffect(() => {
    let active = true;
    const storageKey = 'lobsterai.skillSubmissionStatuses.v1';
    void skillService.listSkillSubmissions().then((response) => {
      if (!active || !response.success || !response.submissions) return;
      let previous: Record<string, string> = {};
      try {
        previous = JSON.parse(window.localStorage.getItem(storageKey) || '{}') as Record<string, string>;
      } catch {
        previous = {};
      }
      const next: Record<string, string> = {};
      for (const submission of response.submissions) {
        next[submission.id] = submission.status;
        const before = previous[submission.id];
        if (!before || before === submission.status) continue;
        if (submission.status === 'approved') {
          emitToast(
            i18nService.t('skillSubmissionApprovedToast').replace('{name}', submission.requestedName),
            ToastTone.Success,
          );
        } else if (submission.status === 'rejected') {
          emitToast(
            i18nService.t('skillSubmissionRejectedToast')
              .replace('{name}', submission.requestedName)
              .replace('{reason}', submission.reviewNote || '—'),
            ToastTone.Warning,
          );
        }
      }
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Best-effort notification dedupe.
      }
      void refreshLocalSkillInstances();
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const loadPluginSkills = async () => {
      try {
        const res = await dshHostService.listPluginSkills();
        if (active && res?.ok) {
          setDshPluginSkills(res.skills);
        }
      } catch {
        // Best-effort read-only display.
      }
    };
    void loadPluginSkills();
    const offConn = dshHostService.onConnectionChanged(() => void loadPluginSkills());
    const offPlugins = dshHostService.onPluginsChanged(() => void loadPluginSkills());
    const onLocalChange = () => void loadPluginSkills();
    window.addEventListener(DSH_PLUGINS_CHANGED_EVENT, onLocalChange);
    return () => {
      active = false;
      offConn();
      offPlugins();
      window.removeEventListener(DSH_PLUGINS_CHANGED_EVENT, onLocalChange);
    };
  }, []);

  const filteredDshPluginSkills = useMemo(
    () => filterDshPluginSkills(dshPluginSkills, skillSearchQuery),
    [dshPluginSkills, skillSearchQuery],
  );
  const [skillDownloadSource, setSkillDownloadSource] = useState('');
  const [skillActionError, setSkillActionError] = useState('');
  const [isDownloadingSkill, setIsDownloadingSkill] = useState(false);
  const [isAddSkillMenuOpen, setIsAddSkillMenuOpen] = useState(false);
  const [isRemoteImportOpen, setIsRemoteImportOpen] = useState(false);
  const [importTab, setImportTab] = useState<ImportSourceType>('github');
  const [activeTab, setActiveTab] = useState<SkillTab>(initialTab ?? SKILL_TAB_ORDER[0]);
  const [marketplaceSkills, setMarketplaceSkills] = useState<MarketplaceSkill[]>([]);
  const [marketTags, setMarketTags] = useState<MarketTag[]>([]);
  const [activeMarketTag, setActiveMarketTag] = useState('all');
  const [isLoadingMarketplace, setIsLoadingMarketplace] = useState(false);
  const [installingSkillId, setInstallingSkillId] = useState<string | null>(null);
  const [selectedMarketplaceSkill, setSelectedMarketplaceSkill] = useState<MarketplaceSkill | null>(null);
  const [selectedSkill, setSelectedSkill] = useState<Skill | null>(null);
  const [skillPendingDelete, setSkillPendingDelete] = useState<Skill | null>(null);
  const [isDeletingSkill, setIsDeletingSkill] = useState(false);
  const [bulkSkillMode, setBulkSkillMode] = useState(false);
  const [selectedSkillIds, setSelectedSkillIds] = useState<Set<string>>(() => new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [isBulkToggling, setIsBulkToggling] = useState(false);
  const [securityReport, setSecurityReport] = useState<SkillSecurityReportData | null>(null);
  const [securityReportBlockedByPolicy, setSecurityReportBlockedByPolicy] = useState(false);
  const [pendingInstallId, setPendingInstallId] = useState<string | null>(null);
  const [pendingImportSource, setPendingImportSource] = useState<DirectImportSource | null>(null);
  const [isConfirmingInstall, setIsConfirmingInstall] = useState(false);
  const [upgradeState, setUpgradeState] = useState<{
    isActive: boolean;
    total: number;
    current: number;
    currentSkillName: string;
    currentSkillVersion: string;
  } | null>(null);
  const upgradeCancelledRef = useRef(false);
  const customSkillManagementError = i18nService.t(
    'enterpriseCustomSkillManagementDisabled',
  );
  const ensureCustomSkillManagementAllowed = (): boolean => {
    if (!customSkillManagementDisabled) return true;
    setSkillActionError(customSkillManagementError);
    return false;
  };

  useEffect(() => {
    if (customSkillManagementDisabled) setIsAddSkillMenuOpen(false);
  }, [customSkillManagementDisabled]);

  const [detectedOpenClawSkills, setDetectedOpenClawSkills] = useState<Array<{ name: string; description: string; skillKey: string }> | null>(null);
  const [isSyncingFromOpenClaw, setIsSyncingFromOpenClaw] = useState(false);

  const addSkillMenuRef = useRef<HTMLDivElement>(null);
  const addSkillButtonRef = useRef<HTMLButtonElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const showToast = (message: string, tone: ToastTone = ToastTone.Info) => {
    emitToast(message, tone);
  };

  useEffect(() => {
    let isActive = true;
    const loadSkills = async () => {
      const loadedSkills = await skillService.loadSkills();
      if (!isActive) return;
      dispatch(setSkills(loadedSkills));
    };
    loadSkills();

    const unsubscribe = skillService.onSkillsChanged(async () => {
      const loadedSkills = await skillService.loadSkills();
      if (!isActive) return;
      dispatch(setSkills(loadedSkills));
      try {
        const items = await listLocalResources('skill');
        if (isActive) {
          setLocalSkillInstances(Object.fromEntries(items.map(item => [item.id, item])));
        }
      } catch {
        // Keep the last known local state.
      }
    });
    const unsubscribeLocalResources = onLocalResourcesChanged(() => {
      void listLocalResources('skill').then((items) => {
        if (isActive) {
          setLocalSkillInstances(Object.fromEntries(items.map(item => [item.id, item])));
        }
      }).catch(() => undefined);
    });

    return () => {
      isActive = false;
      unsubscribe();
      unsubscribeLocalResources();
    };
  }, [dispatch]);
  useEffect(() => {
    let isActive = true;
    setIsLoadingMarketplace(true);
    skillService.fetchMarketplaceSkills().then((data) => {
      if (!isActive) return;
      setMarketplaceSkills(data.skills);
      setMarketTags(data.tags);
      setIsLoadingMarketplace(false);
    });
    return () => { isActive = false; };
  }, []);

  useEffect(() => {
    if (!ENABLE_OPENCLAW_SKILL_SYNC) return;
    if (sessionStorage.getItem('openClawSkillSyncDetected')) return;
    const detect = async () => {
      const result = await window.electron?.skills.detectFromOpenClaw();
      if (result?.skills?.length > 0) {
        sessionStorage.setItem('openClawSkillSyncDetected', '1');
        setDetectedOpenClawSkills(result.skills);
      }
    };
    detect();
  }, []);

  useEffect(() => {
    if (!isAddSkillMenuOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const isInsideMenu = addSkillMenuRef.current?.contains(target);
      const isInsideButton = addSkillButtonRef.current?.contains(target);
      if (!isInsideMenu && !isInsideButton) {
        setIsAddSkillMenuOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsAddSkillMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isAddSkillMenuOpen]);

  useEffect(() => {
    if (!isRemoteImportOpen) return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsRemoteImportOpen(false);
      }
    };

    document.addEventListener('keydown', handleEscape);
    setTimeout(() => importInputRef.current?.focus(), 0);
    return () => {
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isRemoteImportOpen, importTab]);

  useEffect(() => {
    const hasOpenDialog = selectedSkill || selectedMarketplaceSkill;
    if (!hasOpenDialog) return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (selectedSkill) setSelectedSkill(null);
        if (selectedMarketplaceSkill) setSelectedMarketplaceSkill(null);
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('keydown', handleEscape);
    };
  }, [selectedSkill, selectedMarketplaceSkill]);

  // User-added skills surface first, newest install/update on top; built-in
  // skills keep their configured order from the main process.
  const mySkills = useMemo(
    () => sortUserAddedSkills(skills),
    [skills],
  );
  const bulkSelectableSkills = useMemo(
    () => getBulkUninstallableSkills(mySkills),
    [mySkills],
  );
  useEffect(() => {
    if (activeTab !== SkillTab.Mine || readOnly) {
      setBulkSkillMode(false);
      setSelectedSkillIds(new Set());
      return;
    }
    const selectableIds = new Set(bulkSelectableSkills.map(skill => skill.id));
    setSelectedSkillIds(current => {
      const next = new Set([...current].filter(id => selectableIds.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [activeTab, bulkSelectableSkills, readOnly]);
  const builtInSkills = useMemo(() => selectBuiltInSkillLibrary(skills), [skills]);
  const bundledSkillIds = useMemo(() => new Set([
    ...Object.keys(BUNDLED_SKILL_DISPLAY_NAMES),
    ...skills.filter(skill => skill.isBuiltIn).map(skill => skill.id),
  ]), [skills]);

  const isSkillSearchActive = skillSearchQuery.trim().length > 0;

  const filteredSkills = useMemo(() => {
    const query = normalizeSkillSearchQuery(skillSearchQuery);
    return [...mySkills, ...builtInSkills].filter(skill => {
      const matchesSearch = skill.name.toLowerCase().includes(query)
        || skillService.getLocalizedSkillDescription(skill.id, skill.name, skill.description).toLowerCase().includes(query);
      return matchesSearch;
    });
  }, [mySkills, builtInSkills, skillSearchQuery]);

  const installedSkillsLayout = resolveInstalledSkillsLayout({
    activeTab,
    isSearchActive: isSkillSearchActive,
    readOnly: Boolean(readOnly),
    regularSearchCount: filteredSkills.length,
    mySkillsCount: mySkills.length,
    dshPluginSkillsCount: filteredDshPluginSkills.length,
  });
  const compactMineGuide = installedSkillsLayout.mineEmptyGuide === MineEmptyGuideVariant.Compact;

  const mineGuideButtonClass = `flex items-center gap-1.5 rounded-lg border border-border bg-surface text-xs text-foreground hover:bg-surface-raised transition-colors disabled:opacity-50 ${compactMineGuide ? 'px-2.5 py-1' : 'px-3 py-1.5'}`;

  const filteredMarketplaceSkills = useMemo(() => {
    const query = normalizeSkillSearchQuery(skillSearchQuery);
    let results = selectSkillPlazaEntries(marketplaceSkills, bundledSkillIds);
    if (query) {
      results = results.filter(skill => {
        return skill.name.toLowerCase().includes(query)
          || resolveLocalizedText(skill.description).toLowerCase().includes(query);
      });
    }
    if (activeMarketTag !== 'all') {
      results = results.filter(skill => skill.tags?.includes(activeMarketTag));
    }
    return results;
  }, [activeMarketTag, bundledSkillIds, marketplaceSkills, skillSearchQuery]);

  const searchResultCount = activeTab === SkillTab.Marketplace
    ? filteredMarketplaceSkills.length
    : filteredSkills.length + filteredDshPluginSkills.length;

  useEffect(() => {
    const query = skillSearchQuery.trim();
    if (!query) return undefined;
    const timer = window.setTimeout(() => {
      reportSkillAction('search', {
        source: 'skills_manager',
        activeTab,
        activeMarketTag,
        searchKeywordLength: query.length,
        resultCount: searchResultCount,
      });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [
    activeMarketTag,
    activeTab,
    searchResultCount,
    skillSearchQuery,
  ]);

  useEffect(() => {
    if (!securityReport) return;
    reportSkillAction('security_report_open', {
      source: 'skills_manager',
      sourceType: pendingImportSource ?? 'marketplace',
      riskLevel: securityReport.riskLevel,
      findingsCount: securityReport.findings?.length ?? 0,
    });
  }, [pendingImportSource, securityReport]);

  const formatSkillDate = (timestamp: number) => {
    const date = new Date(timestamp);
    const locale = i18nService.getLanguage() === 'zh' ? 'zh-CN' : 'en-US';
    return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(date);
  };

  const handleToggleSkill = async (skillId: string) => {
    const targetSkill = skills.find(skill => skill.id === skillId);
    if (!targetSkill || targetSkill.isBuiltIn || targetSkill.canDisable === false) return;
    const marketplaceSkill = marketplaceSkills.find(skill => skill.id === skillId);
    const targetEnabled = !targetSkill.enabled;
    reportSkillAction('toggle_enabled', {
      source: 'skills_manager',
      activeTab,
      targetEnabled,
      ...getInstalledSkillAnalyticsParams(targetSkill, marketplaceSkill),
    });
    try {
      const updatedSkills = await skillService.setSkillEnabled(skillId, targetEnabled);
      dispatch(setSkills(updatedSkills));
      setSkillActionError('');
      reportSkillAction('toggle_enabled_success', {
        source: 'skills_manager',
        activeTab,
        targetEnabled,
        result: 'success',
        ...getInstalledSkillAnalyticsParams(targetSkill, marketplaceSkill),
      });
    } catch (error) {
      setSkillActionError(error instanceof Error ? error.message : i18nService.t('skillUpdateFailed'));
      reportSkillAction('toggle_enabled_failed', {
        source: 'skills_manager',
        activeTab,
        targetEnabled,
        result: 'failed',
        errorCode: 'toggle_failed',
        ...getInstalledSkillAnalyticsParams(targetSkill, marketplaceSkill),
      });
    }
  };

  const handleRequestDeleteSkill = (skill: Skill) => {
    if (skill.isBuiltIn) {
      setSkillActionError(i18nService.t('skillBuiltInCannotDelete'));
      return;
    }
    setSkillActionError('');
    reportSkillAction('delete_confirm_open', {
      source: 'skills_manager',
      activeTab,
      ...getInstalledSkillAnalyticsParams(skill, marketplaceSkills.find(item => item.id === skill.id)),
    });
    setSkillPendingDelete(skill);
  };

  const handleCancelDeleteSkill = () => {
    if (isDeletingSkill) return;
    if (skillPendingDelete) {
      reportSkillAction('delete_confirm_cancel', {
        source: 'skills_manager',
        activeTab,
        ...getInstalledSkillAnalyticsParams(
          skillPendingDelete,
          marketplaceSkills.find(item => item.id === skillPendingDelete.id),
        ),
      });
    }
    setSkillPendingDelete(null);
  };

  const handleConfirmDeleteSkill = async () => {
    if (!skillPendingDelete || isDeletingSkill) return;
    setIsDeletingSkill(true);
    setSkillActionError('');
    const result = await skillService.deleteSkill(skillPendingDelete.id);
    if (!result.success) {
      setSkillActionError(result.error || i18nService.t('skillDeleteFailed'));
      setIsDeletingSkill(false);
      reportSkillAction('delete_failed', {
        source: 'skills_manager',
        activeTab,
        result: 'failed',
        errorCode: 'delete_failed',
        ...getInstalledSkillAnalyticsParams(
          skillPendingDelete,
          marketplaceSkills.find(item => item.id === skillPendingDelete.id),
        ),
      });
      return;
    }
    if (result.skills) {
      dispatch(setSkills(result.skills));
    }
    reportSkillAction('delete_success', {
      source: 'skills_manager',
      activeTab,
      result: 'success',
      ...getInstalledSkillAnalyticsParams(
        skillPendingDelete,
        marketplaceSkills.find(item => item.id === skillPendingDelete.id),
      ),
    });
    setIsDeletingSkill(false);
    setSkillPendingDelete(null);
  };

  const toggleBulkSkill = (skillId: string) => {
    if (!bulkSelectableSkills.some(skill => skill.id === skillId)) return;
    setSelectedSkillIds(current => {
      const next = new Set(current);
      if (next.has(skillId)) next.delete(skillId);
      else next.add(skillId);
      return next;
    });
  };

  const handleConfirmBulkDelete = async () => {
    if (isBulkDeleting) return;
    const targetIds = bulkSelectableSkills
      .filter(skill => selectedSkillIds.has(skill.id))
      .map(skill => skill.id);
    if (targetIds.length === 0) {
      setBulkDeleteOpen(false);
      return;
    }
    setIsBulkDeleting(true);
    setSkillActionError('');
    let latestSkills: Skill[] | null = null;
    let failedCount = 0;
    const failedIds: string[] = [];
    for (const skillId of targetIds) {
      const result = await skillService.deleteSkill(skillId);
      if (result.success && result.skills) {
        latestSkills = result.skills;
      } else {
        failedCount += 1;
        failedIds.push(skillId);
      }
    }
    if (latestSkills) dispatch(setSkills(latestSkills));
    setSelectedSkillIds(new Set(failedIds));
    setIsBulkDeleting(false);
    setBulkDeleteOpen(false);
    if (failedCount > 0) {
      setBulkSkillMode(true);
      setSkillActionError(
        i18nService.t('skillBulkUninstallFailed').replace('{count}', String(failedCount)),
      );
    } else {
      setBulkSkillMode(false);
      showToast(i18nService.t('skillBulkUninstallSuccess'), ToastTone.Success);
    }
  };

  const handleBulkToggle = async (enabled: boolean) => {
    if (isBulkToggling) return;
    const targetIds = bulkSelectableSkills
      .filter(skill => selectedSkillIds.has(skill.id))
      .map(skill => skill.id);
    if (targetIds.length === 0) return;
    setIsBulkToggling(true);
    setSkillActionError('');
    let latestSkills: Skill[] | null = null;
    const failedIds: string[] = [];
    for (const skillId of targetIds) {
      try {
        latestSkills = await skillService.setSkillEnabled(skillId, enabled);
      } catch {
        failedIds.push(skillId);
      }
    }
    if (latestSkills) dispatch(setSkills(latestSkills));
    setSelectedSkillIds(new Set(failedIds));
    setIsBulkToggling(false);
    if (failedIds.length > 0) {
      setSkillActionError(
        i18nService.t('skillBulkToggleFailed').replace('{count}', String(failedIds.length)),
      );
    } else {
      setBulkSkillMode(false);
      showToast(i18nService.t('skillBulkToggleSuccess'), ToastTone.Success);
    }
  };

  const handleAddSkillFromSource = async (source: string, sourceType: DirectImportSource) => {
    if (!ensureCustomSkillManagementAllowed()) return;
    const trimmedSource = source.trim();
    if (!trimmedSource) return;
    setIsDownloadingSkill(true);
    setSkillActionError('');
    reportSkillAction('import_submit', {
      source: 'skills_manager',
      sourceType,
      importTab,
      activeTab,
    });
    const result = await skillService.downloadSkill(trimmedSource);
    setIsDownloadingSkill(false);
    console.log('[SkillsManager] downloadSkill result:', JSON.stringify({
      success: result.success,
      error: result.error,
      hasAuditReport: !!result.auditReport,
      pendingInstallId: result.pendingInstallId,
      riskLevel: result.auditReport?.riskLevel,
      findingsCount: result.auditReport?.findings?.length,
    }));
    if (!result.success) {
      setSkillActionError(result.error || i18nService.t('skillDownloadFailed'));
      reportSkillAction('import_failed', {
        source: 'skills_manager',
        sourceType,
        importTab,
        result: 'failed',
        errorCode: 'import_failed',
      });
      return;
    }
    // Security audit returned — show report modal
    if (result.auditReport && result.pendingInstallId) {
      setIsRemoteImportOpen(false);
      setSecurityReport(result.auditReport);
      setSecurityReportBlockedByPolicy(Boolean(result.highRiskInstallBlockedByPolicy));
      setPendingInstallId(result.pendingInstallId);
      setPendingImportSource(sourceType);
      return;
    }
    if (result.skills) {
      dispatch(setSkills(result.skills));
    }
    showToast(i18nService.t('skillImportSuccess'), ToastTone.Success);
    reportSkillAction('import_success', {
      source: 'skills_manager',
      sourceType,
      importTab,
      result: 'success',
    });
    setSkillDownloadSource('');
    setIsAddSkillMenuOpen(false);
    setIsRemoteImportOpen(false);
  };

  const handleUploadSkillZip = async () => {
    if (!ensureCustomSkillManagementAllowed()) return;
    if (isDownloadingSkill) return;
    reportSkillAction('upload_zip_open', {
      source: 'skills_manager',
      activeTab,
      sourceType: 'zip',
    });
    const result = await window.electron.dialog.selectFile({
      title: i18nService.t('uploadSkillZip'),
      filters: [{ name: 'Zip', extensions: ['zip'] }],
    });
    if (result.success && result.path) {
      await handleAddSkillFromSource(result.path, 'zip');
    }
  };

  const handleUploadSkillFolder = async () => {
    if (!ensureCustomSkillManagementAllowed()) return;
    if (isDownloadingSkill) return;
    reportSkillAction('upload_folder_open', {
      source: 'skills_manager',
      activeTab,
      sourceType: 'folder',
    });
    const result = await window.electron.dialog.selectDirectory();
    if (result.success && result.path) {
      await handleAddSkillFromSource(result.path, 'folder');
    }
  };

  const handleOpenRemoteImport = () => {
    if (!ensureCustomSkillManagementAllowed()) return;
    setIsAddSkillMenuOpen(false);
    setSkillActionError('');
    setSkillDownloadSource('');
    reportSkillAction('remote_import_open', {
      source: 'skills_manager',
      activeTab,
      importTab,
    });
    setIsRemoteImportOpen(true);
  };

  const handleCreateByChat = () => {
    if (!ensureCustomSkillManagementAllowed()) return;
    setIsAddSkillMenuOpen(false);
    const skillCreator = skills.find(s => s.id === 'skill-creator');
    reportSkillAction('create_by_chat', {
      source: 'skills_manager',
      activeTab,
    });

    if (!skillCreator) {
      // Not installed → switch to marketplace tab and search
      setActiveTab(SkillTab.Marketplace);
      setSkillSearchQuery('skill-creator');
      reportSkillAction('create_by_chat_missing_skill', {
        source: 'skills_manager',
        activeTab: SkillTab.Marketplace,
        skillId: 'skill-creator',
      });
      showToast(i18nService.t('skillCreatorNotInstalled'), ToastTone.Warning);
      return;
    }

    if (!skillCreator.enabled) {
      // Installed but disabled → switch to the tab that owns it and search
      const ownerTab = skillCreator.isBuiltIn ? SkillTab.BuiltIn : SkillTab.Mine;
      setActiveTab(ownerTab);
      setSkillSearchQuery('skill-creator');
      reportSkillAction('create_by_chat_disabled_skill', {
        source: 'skills_manager',
        activeTab: ownerTab,
        ...getInstalledSkillAnalyticsParams(skillCreator, marketplaceSkills.find(item => item.id === skillCreator.id)),
      });
      showToast(i18nService.t('skillCreatorNotEnabled'), ToastTone.Warning);
      return;
    }

    onCreateByChat?.();
  };

  const handleSyncFromOpenClaw = async () => {
    if (!ensureCustomSkillManagementAllowed()) return;
    setIsSyncingFromOpenClaw(true);
    reportSkillAction('sync_from_openclaw_submit', {
      source: 'skills_manager',
      detectedCount: detectedOpenClawSkills?.length ?? 0,
    });
    try {
      await window.electron?.skills.syncFromOpenClaw();
      setDetectedOpenClawSkills(null);
      showToast(i18nService.t('skillsSyncSuccess'), ToastTone.Success);
      reportSkillAction('sync_from_openclaw_success', {
        source: 'skills_manager',
        result: 'success',
      });
    } catch {
      showToast(i18nService.t('skillsSyncFailed'), ToastTone.Error);
      reportSkillAction('sync_from_openclaw_failed', {
        source: 'skills_manager',
        result: 'failed',
        errorCode: 'sync_failed',
      });
    } finally {
      setIsSyncingFromOpenClaw(false);
    }
  };

  const handleManualOpenClawSync = async () => {
    if (!ensureCustomSkillManagementAllowed()) return;
    setIsAddSkillMenuOpen(false);
    reportSkillAction('manual_openclaw_sync', {
      source: 'skills_manager',
      activeTab,
    });
    const result = await window.electron?.skills.detectFromOpenClaw();
    if (result?.skills?.length > 0) {
      setDetectedOpenClawSkills(result.skills);
    } else {
      showToast(i18nService.t('skillsSyncNoneFound'));
    }
  };

  const handleImportFromDialog = async () => {
    if (isDownloadingSkill) return;
    const trimmed = skillDownloadSource.trim();
    if (!trimmed) return;

    // Validate URL matches the selected tab
    try {
      const url = new URL(trimmed);
      const host = url.hostname.toLowerCase();
      if (importTab === 'clawhub' && host !== 'clawhub.ai' && host !== 'www.clawhub.ai') {
        setSkillActionError(i18nService.t('importSourceMismatchClawhub'));
        return;
      }
      if (importTab === 'github' && !isHostnameOnDomain(host, 'github.com') && !isHostnameOnDomain(host, 'github.io')) {
        setSkillActionError(i18nService.t('importSourceMismatchGithub'));
        return;
      }
    } catch {
      // Not a URL (e.g. "owner/repo" shorthand for GitHub) — only allow on GitHub tab
      if (importTab === 'clawhub') {
        setSkillActionError(i18nService.t('importSourceMismatchClawhub'));
        return;
      }
    }

    reportSkillAction('remote_import_submit', {
      source: 'skills_manager',
      importTab,
      sourceType: 'remote',
    });
    await handleAddSkillFromSource(trimmed, 'remote');
  };

  const getSkillInstallStatus = (marketplaceSkill: MarketplaceSkill): 'not_installed' | 'installed' | 'update_available' => {
    const installed = skills.find(s => s.id === marketplaceSkill.id);
    if (!installed) return 'not_installed';
    if (!canCheckSkillUpdates(installed, localSkillInstances[installed.id])) return 'installed';
    if (!marketplaceSkill.version) return 'installed';
    const localVersion = installed.version || '0.0.0';
    if (compareVersions(marketplaceSkill.version, localVersion) > 0) return 'update_available';
    return 'installed';
  };

  const updatableSkills = useMemo(() => {
    return marketplaceSkills.filter(ms => {
      const installed = skills.find(s => s.id === ms.id);
      if (!installed || !ms.version || !canCheckSkillUpdates(installed, localSkillInstances[installed.id])) {
        return false;
      }
      const localVersion = installed.version || '0.0.0';
      return compareVersions(ms.version, localVersion) > 0;
    });
  }, [skills, localSkillInstances, marketplaceSkills]);

  const mySkillsSummary = useMemo(() => {
    const updatableIds = new Set(updatableSkills.map(skill => skill.id));
    let attention = 0;
    let safe = 0;
    for (const skill of mySkills) {
      const instance = localSkillInstances[skill.id];
      const security = instance?.securityStatus;
      if (security === LocalResourceSecurityStatus.Safe) safe += 1;
      if (
        skill.loadIssue
        || updatableIds.has(skill.id)
        || security === LocalResourceSecurityStatus.Pending
        || security === LocalResourceSecurityStatus.Warning
        || security === LocalResourceSecurityStatus.Blocked
      ) {
        attention += 1;
      }
    }
    return { total: mySkills.length, attention, safe };
  }, [localSkillInstances, mySkills, updatableSkills]);

  const getInstalledVersion = (skillId: string): string | undefined => {
    return skills.find(s => s.id === skillId)?.version;
  };

  const confirmOverwriteLocalModifications = (skillId: string): boolean => {
    if (!localSkillInstances[skillId]?.localModified) return true;
    return window.confirm(i18nService.t('skillUpgradeOverwriteLocalModified'));
  };

  const handleUpgradeSkill = async (skill: MarketplaceSkill) => {
    if (upgradeState?.isActive || !skill.url) return;
    const installedSkill = skills.find(item => item.id === skill.id);
    if (!installedSkill || !canCheckSkillUpdates(installedSkill, localSkillInstances[installedSkill.id])) {
      return;
    }
    const overwriteConfirmed = confirmOverwriteLocalModifications(skill.id);
    if (!overwriteConfirmed) return;
    setSkillActionError('');
    console.log('[SkillsManager] upgrade started', {
      skillId: skill.id,
      skillName: skill.name,
      installedVersion: installedSkill?.version ?? null,
      targetVersion: skill.version ?? null,
      activeTab,
    });
    reportSkillAction('upgrade_submit', {
      source: 'skills_manager',
      activeTab,
      ...getMarketplaceSkillAnalyticsParams(skill, installedSkill),
    });
    setUpgradeState({
      isActive: true,
      total: 1,
      current: 1,
      currentSkillName: skill.name,
      currentSkillVersion: skill.version,
    });
    try {
      const result = await skillService.upgradeSkill(skill.id, skill.url, overwriteConfirmed);
      if (!result.success) {
        setSkillActionError(result.error || i18nService.t('skillUpgradeFailed'));
        setUpgradeState(null);
        console.warn('[SkillsManager] upgrade failed', {
          skillId: skill.id,
          skillName: skill.name,
          installedVersion: installedSkill?.version ?? null,
          targetVersion: skill.version ?? null,
          activeTab,
          error: result.error ?? null,
        });
        reportSkillAction('upgrade_failed', {
          source: 'skills_manager',
          activeTab,
          result: 'failed',
          errorCode: 'upgrade_failed',
          ...getMarketplaceSkillAnalyticsParams(skill, installedSkill),
        });
        return;
      }
      if (result.auditReport && result.pendingInstallId) {
        setUpgradeState(null);
        console.log('[SkillsManager] upgrade requires security confirmation', {
          skillId: skill.id,
          skillName: skill.name,
          installedVersion: installedSkill?.version ?? null,
          targetVersion: skill.version ?? null,
          activeTab,
          riskLevel: result.auditReport.riskLevel,
        });
        setSecurityReport(result.auditReport);
        setSecurityReportBlockedByPolicy(Boolean(result.highRiskInstallBlockedByPolicy));
        setPendingInstallId(result.pendingInstallId);
        setPendingImportSource(null);
        return;
      }
      if (result.skills) {
        dispatch(setSkills(result.skills));
      }
      reportSkillAction('upgrade_success', {
        source: 'skills_manager',
        activeTab,
        result: 'success',
        ...getMarketplaceSkillAnalyticsParams(skill, installedSkill),
      });
      console.log('[SkillsManager] upgrade finished', {
        skillId: skill.id,
        skillName: skill.name,
        installedVersion: installedSkill?.version ?? null,
        targetVersion: skill.version ?? null,
        activeTab,
        result: 'success',
      });
    } catch (error) {
      setSkillActionError(i18nService.t('skillUpgradeFailed'));
      console.error('[SkillsManager] upgrade threw', {
        skillId: skill.id,
        skillName: skill.name,
        installedVersion: installedSkill?.version ?? null,
        targetVersion: skill.version ?? null,
        activeTab,
      }, error);
      reportSkillAction('upgrade_failed', {
        source: 'skills_manager',
        activeTab,
        result: 'failed',
        errorCode: 'upgrade_failed',
        ...getMarketplaceSkillAnalyticsParams(skill, installedSkill),
      });
    } finally {
      setUpgradeState(null);
    }
  };

  const handleUpgradeAll = async () => {
    if (upgradeState?.isActive || updatableSkills.length === 0) return;
    setSkillActionError('');
    upgradeCancelledRef.current = false;
    reportSkillAction('upgrade_all_submit', {
      source: 'skills_manager',
      activeTab,
      updatableCount: updatableSkills.length,
    });

    const toUpdate = [...updatableSkills];
    console.log('[SkillsManager] upgrade all started', {
      total: toUpdate.length,
      activeTab,
      skillIds: toUpdate.map(skill => skill.id),
    });
    setUpgradeState({
      isActive: true,
      total: toUpdate.length,
      current: 0,
      currentSkillName: '',
      currentSkillVersion: '',
    });

    for (let i = 0; i < toUpdate.length; i++) {
      if (upgradeCancelledRef.current) break;
      const skill = toUpdate[i];
      setUpgradeState({
        isActive: true,
        total: toUpdate.length,
        current: i + 1,
        currentSkillName: skill.name,
        currentSkillVersion: skill.version,
      });
      console.log('[SkillsManager] upgrade all item started', {
        skillId: skill.id,
        skillName: skill.name,
        targetVersion: skill.version ?? null,
        index: i + 1,
        total: toUpdate.length,
        activeTab,
      });

      try {
        const overwriteConfirmed = confirmOverwriteLocalModifications(skill.id);
        if (!overwriteConfirmed) continue;
        const result = await skillService.upgradeSkill(skill.id, skill.url, overwriteConfirmed);
        if (!result.success) {
          console.warn('[SkillsManager] upgrade all item failed', {
            skillId: skill.id,
            skillName: skill.name,
            targetVersion: skill.version ?? null,
            index: i + 1,
            total: toUpdate.length,
            activeTab,
            error: result.error ?? null,
          });
          continue;
        }
        if (result.auditReport && result.pendingInstallId) {
          setUpgradeState(null);
          console.log('[SkillsManager] upgrade all paused for security confirmation', {
            skillId: skill.id,
            skillName: skill.name,
            targetVersion: skill.version ?? null,
            index: i + 1,
            total: toUpdate.length,
            activeTab,
            riskLevel: result.auditReport.riskLevel,
          });
          setSecurityReport(result.auditReport);
          setSecurityReportBlockedByPolicy(Boolean(result.highRiskInstallBlockedByPolicy));
          setPendingInstallId(result.pendingInstallId);
          return;
        }
        if (result.skills) {
          dispatch(setSkills(result.skills));
        }
      } catch (error) {
        console.error('[SkillsManager] upgrade all item threw', {
          skillId: skill.id,
          skillName: skill.name,
          targetVersion: skill.version ?? null,
          index: i + 1,
          total: toUpdate.length,
          activeTab,
        }, error);
      }
    }

    setUpgradeState(null);
    console.log('[SkillsManager] upgrade all finished', {
      total: toUpdate.length,
      activeTab,
      result: upgradeCancelledRef.current ? 'cancel' : 'success',
    });
    reportSkillAction('upgrade_all_finished', {
      source: 'skills_manager',
      activeTab,
      updatableCount: toUpdate.length,
      result: upgradeCancelledRef.current ? 'cancel' : 'success',
    });
  };

  const handleInstallMarketplaceSkill = async (skill: MarketplaceSkill) => {
    if (installingSkillId || !skill.url) return;
    const installedSkill = skills.find(item => item.id === skill.id);
    setInstallingSkillId(skill.id);
    setSkillActionError('');
    reportSkillAction('marketplace_install_submit', {
      source: 'skills_manager',
      activeTab,
      ...getMarketplaceSkillAnalyticsParams(skill, installedSkill),
    });
    try {
      const result = await skillService.downloadSkill(skill.url, 'enterprise');
      if (!result.success) {
        setSkillActionError(result.error || i18nService.t('skillInstallFailed'));
        reportSkillAction('marketplace_install_failed', {
          source: 'skills_manager',
          activeTab,
          result: 'failed',
          errorCode: 'install_failed',
          ...getMarketplaceSkillAnalyticsParams(skill, installedSkill),
        });
        return;
      }
      // Security audit returned — show report modal
      if (result.auditReport && result.pendingInstallId) {
        setSecurityReport(result.auditReport);
        setSecurityReportBlockedByPolicy(Boolean(result.highRiskInstallBlockedByPolicy));
        setPendingInstallId(result.pendingInstallId);
        setPendingImportSource(null);
        return;
      }
      if (result.skills) {
        dispatch(setSkills(result.skills));
      }
      reportSkillAction('marketplace_install_success', {
        source: 'skills_manager',
        activeTab,
        result: 'success',
        ...getMarketplaceSkillAnalyticsParams(skill, installedSkill),
      });
    } catch {
      setSkillActionError(i18nService.t('skillInstallFailed'));
      reportSkillAction('marketplace_install_failed', {
        source: 'skills_manager',
        activeTab,
        result: 'failed',
        errorCode: 'install_failed',
        ...getMarketplaceSkillAnalyticsParams(skill, installedSkill),
      });
    } finally {
      setInstallingSkillId(null);
    }
  };

  const handleSecurityReportAction = async (action: 'install' | 'installDisabled' | 'cancel') => {
    if (!pendingInstallId) return;
    if (securityReportBlockedByPolicy && action !== 'cancel') return;
    setIsConfirmingInstall(true);
    reportSkillAction('security_report_action', {
      source: 'skills_manager',
      securityAction: action,
      sourceType: pendingImportSource ?? 'marketplace',
      riskLevel: securityReport?.riskLevel,
      findingsCount: securityReport?.findings?.length ?? 0,
      result: action === 'cancel' ? 'cancel' : undefined,
    });
    try {
      const result = await skillService.confirmInstall(pendingInstallId, action);
      if (result.success && result.skills) {
        dispatch(setSkills(result.skills));
        if (action !== 'cancel' && pendingImportSource) {
          showToast(i18nService.t('skillImportSuccess'), ToastTone.Success);
        }
      }
      if (!result.success && result.error) {
        setSkillActionError(result.error);
      }
    } catch {
      setSkillActionError(i18nService.t('skillInstallFailed'));
    } finally {
      setSecurityReport(null);
      setSecurityReportBlockedByPolicy(false);
      setPendingInstallId(null);
      setPendingImportSource(null);
      setIsConfirmingInstall(false);
      setInstallingSkillId(null);
      setSkillDownloadSource('');
      setIsAddSkillMenuOpen(false);
      setIsRemoteImportOpen(false);
    }
  };

  /**
   * Enable/disable lives on the card as an always-visible switch (same layout
   * as an MCP card), so the menu keeps only the rare destructive action.
   */
  const buildInstalledSkillMenuItems = (skill: Skill): CardOverflowMenuItem[] => {
    const items: CardOverflowMenuItem[] = [];
    const instance = localSkillInstances[skill.id];
    if (
      !readOnly
      && enterpriseAccountContext
      && enterpriseAccountContext.clientPolicy?.features?.customSkillManagement !== false
      && !skill.isBuiltIn
      && instance?.origin === 'personal'
    ) {
      items.push({
        key: 'submit',
        label: i18nService.t('skillSubmitToStore'),
        icon: <UploadIcon className="h-3.5 w-3.5" />,
        onSelect: () => setSubmittingSkill(skill),
      });
    }
    if (
      !readOnly
      && !skill.isBuiltIn
    ) {
      items.push({
        key: 'delete',
        label: i18nService.t('deleteSkill'),
        icon: <TrashIcon className="h-3.5 w-3.5" />,
        destructive: true,
        onSelect: () => handleRequestDeleteSkill(skill),
      });
    }
    return items;
  };

  const handleUseSkill = (skill: Skill) => {
    reportSkillAction('use_skill', {
      source: 'skills_manager',
      activeTab,
      ...getInstalledSkillAnalyticsParams(
        skill,
        marketplaceSkills.find(item => item.id === skill.id),
      ),
    });
    setSelectedSkill(null);
    onUseSkill?.(skill.id);
  };

  /** The App Store style facts strip: only what helps you decide. */
  const getMarketplaceSkillStats = (skill: MarketplaceSkill): Array<{ label: string; value: string }> => {
    const stats: Array<{ label: string; value: string }> = [];
    const categoryTag = skill.tags?.map(tagId => marketTags.find(tag => tag.id === tagId)).find(Boolean);
    if (categoryTag) {
      stats.push({ label: i18nService.t('skillDetailCategory'), value: resolveLocalizedText(categoryTag) });
    }
    if (skill.version) {
      const instance = localSkillInstances[skill.id];
      const displayVersion = instance?.forkedFromStoreId && instance.localRevision > 1
        ? `${instance.baseStoreVersion || skill.version}+local.${instance.localRevision - 1}`
        : skill.version;
      stats.push({ label: i18nService.t('skillDetailVersion'), value: `v${displayVersion}` });
    }
    if (skill.source?.from) {
      stats.push({ label: i18nService.t('skillDetailSource'), value: skill.source.from });
    }
    return stats;
  };

  /**
   * Facts strip for an installed skill. Source always resolves to something
   * true — many user-installed skills carry no version or upstream metadata,
   * and a strip holding a single lone value reads as broken.
   */
  const getInstalledSkillStats = (skill: Skill): Array<{ label: string; value: string }> => {
    const marketplaceSkill = marketplaceSkills.find(item => item.id === skill.id);
    const resolveSource = (): string => {
      if (skill.isBuiltIn) return i18nService.t('skillOriginBuiltIn');
      if (skill.isOfficial) return i18nService.t('official');
      if (marketplaceSkill?.source?.from) return marketplaceSkill.source.from;
      return i18nService.t('skillOriginMine');
    };

    const stats: Array<{ label: string; value: string }> = [
      { label: i18nService.t('skillDetailSource'), value: resolveSource() },
    ];
    if (skill.version) {
      stats.push({ label: i18nService.t('skillDetailVersion'), value: `v${skill.version}` });
    }
    stats.push({ label: i18nService.t('skillDetailUpdated'), value: formatSkillDate(skill.updatedAt) });
    return stats;
  };

  const renderMarketplaceDetailAction = (skill: MarketplaceSkill) => {
    const status = getSkillInstallStatus(skill);
    if (status === 'update_available') {
      return (
        <button
          type="button"
          onClick={() => handleUpgradeSkill(skill)}
          disabled={upgradeState?.isActive === true}
          className={SKILL_DETAIL_USE_CLASS}
        >
          {i18nService.t('skillUpgrade')}
        </button>
      );
    }
    if (status === 'installed') {
      const installedSkill = skills.find(item => item.id === skill.id);
      if (!onUseSkill || !installedSkill?.enabled) {
        return (
          <span className={`inline-flex flex-shrink-0 items-center gap-1 ${MANAGEMENT_BODY_TEXT} text-muted`}>
            <CheckIcon className="h-4 w-4" />
            {i18nService.t('skillAlreadyInstalled')}
          </span>
        );
      }
      return (
        <button
          type="button"
          onClick={() => { setSelectedMarketplaceSkill(null); handleUseSkill(installedSkill); }}
          className={SKILL_DETAIL_USE_CLASS}
        >
          {i18nService.t('skillUse')}
        </button>
      );
    }
    if (readOnly) return null;
    return (
      <button
        type="button"
        onClick={() => handleInstallMarketplaceSkill(skill)}
        disabled={installingSkillId !== null}
        className={SKILL_DETAIL_USE_CLASS}
      >
        {installingSkillId === skill.id && <ArrowPathIcon className="h-3.5 w-3.5 animate-spin" />}
        {installingSkillId === skill.id ? i18nService.t('skillInstalling') : i18nService.t('skillInstall')}
      </button>
    );
  };

  const getSkillTabCount = (tab: SkillTab): number | null => {
    if (tab === SkillTab.Mine) return mySkills.length;
    if (tab === SkillTab.BuiltIn) return builtInSkills.length;
    return null;
  };

  const renderInstalledSkillCard = (skill: Skill, showOriginBadge: boolean) => {
    const openInstalledDetail = () => {
      reportSkillAction('open_installed_detail', {
        source: 'skills_manager',
        activeTab,
        resultCount: filteredSkills.length,
        ...getInstalledSkillAnalyticsParams(
          skill,
          marketplaceSkills.find(item => item.id === skill.id),
        ),
      });
      setSelectedSkill(skill);
    };
    const displayName = skillService.getLocalizedSkillName(skill.id, skill.name);
    const marketplaceSkill = marketplaceSkills.find(m => m.id === skill.id);
    const hasUpdate = Boolean(
      canCheckSkillUpdates(skill, localSkillInstances[skill.id])
      && marketplaceSkill?.version
      && compareVersions(marketplaceSkill.version, skill.version || '0.0.0') > 0,
    );
    const isAlwaysEnabled = skill.isBuiltIn || skill.canDisable === false;
    const menuItems = buildInstalledSkillMenuItems(skill);
    const localInstance = localSkillInstances[skill.id] ?? null;
    const officialLocalSkill = Boolean(
      skill.isOfficial
      && localInstance
      && localInstance.origin === LocalResourceOrigin.Personal
      && !localInstance.forkedFromStoreId
      && !localInstance.localModified,
    );
    const localRevision = localInstance?.localRevision ?? 0;
    const versionLabel = `v${skill.version || '1.0.0'}${localRevision > 0 ? `+local.${localRevision}` : ''}`;
    return (
      <article
        key={skill.id}
        className="group flex flex-col rounded-[16px] border border-border bg-surface p-5 shadow-subtle transition-all duration-200 hover:border-primary/25 hover:shadow-md"
      >
        {/* Single-line title keeps every card the same shape; the raw id is
            reference material and lives in the detail dialog. */}
        <div className="mb-3 flex items-center gap-2.5">
          {activeTab === SkillTab.Mine
            && bulkSkillMode
            && !skill.isBuiltIn
            && (
              <input
                type="checkbox"
                checked={selectedSkillIds.has(skill.id)}
                aria-label={`${i18nService.t('skillBulkUninstall')} ${displayName}`}
                onClick={event => event.stopPropagation()}
                onChange={() => toggleBulkSkill(skill.id)}
                className="h-4 w-4 flex-shrink-0 accent-primary"
              />
            )}
          <button
            type="button"
            onClick={openInstalledDetail}
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
          >
            <SkillIconTile
              icon={skillService.getSkillIcon(skill.id)}
              seed={skill.id}
              className="h-11 w-11 rounded-[12px]"
            />
            <span className={`min-w-0 flex-1 truncate ${MANAGEMENT_TITLE_TEXT} font-semibold leading-snug text-foreground`}>
              {displayName}
            </span>
          </button>
          {/* Reveal the management menu on hover or keyboard focus.
              User-added skills keep an enable switch; bundled skills show a
              non-interactive always-enabled badge. */}
          <div className="flex flex-shrink-0 items-center gap-1">
            {menuItems.length > 0 && (
              <div className={`flex items-center gap-1 ${CARD_ACTION_REVEAL_CLASS}`}>
                <CardOverflowMenu items={menuItems} />
              </div>
            )}
            {isAlwaysEnabled ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary-muted px-2 py-0.5 text-[11px] font-medium text-primary">
                <LockClosedIcon className="h-3 w-3" aria-hidden="true" />
                {i18nService.t('skillAlwaysEnabled')}
              </span>
            ) : (
              <CardToggle
                isOn={skill.enabled}
                label={i18nService.t(skill.enabled ? 'disable' : 'enable')}
                disabled={readOnly}
                onToggle={() => handleToggleSkill(skill.id)}
              />
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={openInstalledDetail}
          className="mb-3 block w-full rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
        >
          <span className="line-clamp-2 min-h-[2.8em] text-[13px] leading-relaxed text-secondary">
            {skillService.getLocalizedSkillDescription(skill.id, skill.name, skill.description)}
          </span>
        </button>

        <div className="mb-4 flex min-h-6 flex-wrap items-center gap-1.5">
          <LocalResourceBadges
            instance={localInstance}
            isBuiltIn={skill.isBuiltIn}
            showRoute={false}
            hideOrigin={officialLocalSkill}
          />
          {showOriginBadge && !localInstance && (
            <span className={`rounded-[7px] px-2 py-0.5 text-[11px] font-medium ${
              skill.isBuiltIn ? 'bg-surface-raised text-secondary' : 'bg-primary-muted text-primary'
            }`}>
              {i18nService.t(skill.isBuiltIn ? 'skillOriginBuiltIn' : 'skillOriginMine')}
            </span>
          )}
          {skill.isOfficial && officialLocalSkill && (
            <span className="rounded-[7px] bg-surface-raised px-2 py-0.5 text-[11px] font-medium text-secondary">
              {i18nService.t('official')}
            </span>
          )}
          {/* The agent skips this skill even though it is enabled here; the
              detail dialog explains why. */}
          {skill.loadIssue && (
            <span
              className="flex-shrink-0 rounded-[7px] bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400"
              title={i18nService.t(SKILL_LOAD_ISSUE_I18N_KEYS[skill.loadIssue].detail)}
            >
              {i18nService.t(SKILL_LOAD_ISSUE_I18N_KEYS[skill.loadIssue].label)}
            </span>
          )}
        </div>

        <div className={`mt-auto flex items-center justify-between gap-2 border-t border-border/70 pt-3 ${MANAGEMENT_META_TEXT} text-muted`}>
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="font-mono text-[11px] text-secondary">{versionLabel}</span>
            {skill.updatedAt && (
              <>
                <span className="h-1 w-1 rounded-full bg-border" aria-hidden="true" />
                <span className="truncate">{formatSkillDate(skill.updatedAt)}</span>
              </>
            )}
          </div>
          {hasUpdate && marketplaceSkill && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); handleUpgradeSkill(marketplaceSkill); }}
              disabled={upgradeState?.isActive === true}
              className={`inline-flex flex-shrink-0 items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 ${MANAGEMENT_META_TEXT} font-medium text-emerald-700 transition-colors hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-300`}
            >
              <ArrowPathIcon className="h-3.5 w-3.5" />
              {i18nService.t('skillUpgrade')}
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-4">
      {skillActionError && !isRemoteImportOpen && (
        <ErrorMessage
          message={skillActionError}
          onClose={() => setSkillActionError('')}
        />
      )}
      {customSkillManagementDisabled && (
        <div
          role="note"
          className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300"
        >
          {i18nService.t('enterpriseCustomSkillManagementDisabled')}
        </div>
      )}

      {/* Sticky toolbar: segmented tabs + search + add */}
      <div
        data-skin-management-toolbar="true"
        className="sticky top-0 z-10 space-y-3 bg-background pb-2"
      >
        {!hideDescription && (
          <p className={`${MANAGEMENT_BODY_TEXT} text-secondary`}>{i18nService.t('skillsDescription')}</p>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="tablist"
            aria-label={i18nService.t('skillsAndConnectorsTitle')}
            className="inline-flex max-w-full shrink-0 items-center gap-1 overflow-x-auto rounded-[11px] border border-border bg-surface-raised p-1"
          >
            {SKILL_TAB_ORDER.map((tab) => {
              const count = getSkillTabCount(tab);
              const isActive = activeTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => {
                    reportSkillAction('tab_change', {
                      source: 'skills_manager',
                      activeTab,
                      targetTab: tab,
                    });
                    setActiveTab(tab);
                  }}
                  className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 ${
                    isActive
                      ? 'bg-surface text-foreground shadow-subtle'
                      : 'text-secondary hover:bg-surface/70 hover:text-foreground'
                  }`}
                >
                  {i18nService.t(SKILL_TAB_LABEL_KEYS[tab])}
                  {count !== null && count > 0 && (
                    <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                      isActive ? 'bg-primary-muted text-primary' : 'bg-surface text-secondary'
                    }`}>
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {!hideSearchBox && <div className="relative min-w-[180px] max-w-[420px] flex-1">
            <SearchIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-secondary" />
            <input
              type="text"
              placeholder={i18nService.t('searchSkills')}
              aria-label={i18nService.t('searchSkills')}
              value={skillSearchQuery}
              onChange={(e) => setSkillSearchQuery(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-border bg-surface pl-9 pr-8 text-sm text-foreground placeholder-secondary focus:outline-none focus:ring-2 focus:ring-primary"
            />
            {skillSearchQuery && (
              <button
                type="button"
                aria-label={i18nService.t('clearSearch')}
                onClick={() => {
                  reportSkillAction('clear_search', {
                    source: 'skills_manager',
                    activeTab,
                    activeMarketTag,
                    searchKeywordLength: skillSearchQuery.trim().length,
                    resultCount: searchResultCount,
                  });
                  setSkillSearchQuery('');
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-secondary transition-colors hover:text-primary"
              >
                <XCircleIconSolid className="h-4 w-4" />
              </button>
            )}
          </div>}

          {updatableSkills.length > 0 && (
            <button
              type="button"
              onClick={handleUpgradeAll}
              disabled={upgradeState?.isActive === true}
              className={`inline-flex h-8 items-center gap-1 rounded-lg border border-primary/25 bg-primary-muted px-2.5 ${MANAGEMENT_META_TEXT} font-medium text-primary transition-colors hover:bg-primary/15 disabled:cursor-not-allowed disabled:opacity-50`}
            >
              <ArrowPathIcon className="h-3 w-3" />
              {i18nService.t('skillUpgradeAll').replace('{count}', String(updatableSkills.length))}
            </button>
          )}

          <div className="relative ml-auto shrink-0">
            <button
              ref={addSkillButtonRef}
              type="button"
              disabled={readOnly || customSkillManagementDisabled}
              onClick={() => {
                if (readOnly || customSkillManagementDisabled) return;
                setIsAddSkillMenuOpen(prev => {
                  const next = !prev;
                  if (next) {
                    reportSkillAction('add_menu_open', {
                      source: 'skills_manager',
                      activeTab,
                    });
                  }
                  return next;
                });
              }}
              className="h-9 px-3.5 text-sm font-medium whitespace-nowrap rounded-[10px] transition-colors bg-primary text-primary-foreground shadow-sm hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 flex shrink-0 items-center gap-1.5 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <PlusIcon className="h-5 w-5" aria-hidden="true" />
              <span>{i18nService.t('addSkill')}</span>
            </button>

            {isAddSkillMenuOpen && !customSkillManagementDisabled && (
              <div
                ref={addSkillMenuRef}
                className="absolute right-0 mt-2 w-72 max-w-[100cqw] rounded-xl border border-border bg-surface shadow-lg z-50 overflow-hidden"
              >
                <p className={`px-3 py-2 ${MANAGEMENT_META_TEXT} text-orange-600 dark:text-orange-400 border-b border-border`}>
                  {i18nService.t('addSkillSecurityTip')}
                </p>
                <button
                  type="button"
                  onClick={handleUploadSkillZip}
                  disabled={isDownloadingSkill || customSkillManagementDisabled}
                  className="w-full flex items-center gap-3 px-3 py-2.5 text-sm text-foreground hover:bg-surface-raised transition-colors disabled:opacity-50"
                >
                  <UploadIcon className="h-4 w-4 text-secondary" />
                  <span>{i18nService.t('uploadSkillZip')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleUploadSkillFolder}
                  disabled={isDownloadingSkill}
                  className="w-full flex items-center gap-3 px-3 py-2.5 text-sm text-foreground hover:bg-surface-raised transition-colors disabled:opacity-50"
                >
                  <FolderOpenIcon className="h-4 w-4 text-secondary" />
                  <span>{i18nService.t('uploadSkillFolder')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenRemoteImport}
                  className="w-full flex items-center gap-3 px-3 py-2.5 text-sm text-foreground hover:bg-surface-raised transition-colors"
                >
                  <LinkIcon className="h-4 w-4 text-secondary" />
                  <span>{i18nService.t('remoteImport')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCreateByChat}
                  className="w-full flex items-center gap-3 px-3 py-2.5 text-sm text-foreground hover:bg-surface-raised transition-colors"
                >
                  <EditIcon className="h-4 w-4 text-secondary" />
                  <span>{i18nService.t('createSkillByChat')}</span>
                </button>
                {ENABLE_OPENCLAW_SKILL_SYNC && (
                  <button
                    type="button"
                    onClick={handleManualOpenClawSync}
                    className="w-full flex items-center gap-3 px-3 py-2.5 text-sm text-foreground hover:bg-surface-raised transition-colors border-t border-border"
                  >
                    <ArrowPathIcon className="h-4 w-4 text-secondary" />
                    <span>{i18nService.t('syncSkillsFromOpenClaw')}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {!readOnly && <ContextCleanupBanner className="mb-3" />}

        {activeTab === SkillTab.BuiltIn && (
          <div
            role="note"
            className="flex items-start gap-2.5 rounded-xl border border-primary/20 bg-primary-muted/50 px-3.5 py-2.5 text-xs leading-relaxed text-secondary"
          >
            <ShieldCheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span>{i18nService.t('skillBuiltInPolicyHint')}</span>
          </div>
        )}

        {/* Category filters, matching Expert Plaza (Marketplace only). */}
        {activeTab === SkillTab.Marketplace && !isLoadingMarketplace && marketTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 py-1">
            <button
              type="button"
              aria-pressed={activeMarketTag === 'all'}
              onClick={() => {
                reportSkillAction('market_tag_change', {
                  source: 'skills_manager',
                  activeTab,
                  activeMarketTag,
                  targetMarketTag: 'all',
                  resultCount: filteredMarketplaceSkills.length,
                });
                setActiveMarketTag('all');
              }}
              className={`h-8 shrink-0 whitespace-nowrap rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50 ${
                activeMarketTag === 'all'
                  ? 'border-primary/30 bg-primary-muted font-semibold text-primary'
                  : 'border-border bg-surface text-secondary hover:text-foreground'
              }`}
            >
              {i18nService.t('skillCategoryAll')}
            </button>
            {marketTags.map((tag) => (
              <button
                key={tag.id}
                type="button"
                aria-pressed={activeMarketTag === tag.id}
                onClick={() => {
                  reportSkillAction('market_tag_change', {
                    source: 'skills_manager',
                    activeTab,
                    activeMarketTag,
                    targetMarketTag: tag.id,
                    resultCount: filteredMarketplaceSkills.length,
                  });
                  setActiveMarketTag(tag.id);
                }}
                className={`h-8 shrink-0 whitespace-nowrap rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50 ${
                  activeMarketTag === tag.id
                    ? 'border-primary/30 bg-primary-muted font-semibold text-primary'
                    : 'border-border bg-surface text-secondary hover:text-foreground'
                }`}
              >
                {resolveLocalizedText(tag)}
              </button>
            ))}
          </div>
        )}
      </div>

      <div>
      {activeTab === SkillTab.Mine && !isSkillSearchActive && mySkills.length > 0 && (
        <div className="mb-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="flex items-center gap-2.5 rounded-xl border border-border bg-surface/80 px-3.5 py-3">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-muted text-primary">
              <SparklesIcon className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="text-base font-semibold leading-none text-foreground">{mySkillsSummary.total}</div>
              <div className="mt-1 truncate text-[11px] text-secondary">{i18nService.t('skillGroupMine')}</div>
            </div>
          </div>
          <div className="flex items-center gap-2.5 rounded-xl border border-border bg-surface/80 px-3.5 py-3">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-300">
              <ArrowPathIcon className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="text-base font-semibold leading-none text-foreground">{mySkillsSummary.attention}</div>
              <div className="mt-1 truncate text-[11px] text-secondary">{i18nService.t('skillSummaryAttention')}</div>
            </div>
          </div>
          <div className="flex items-center gap-2.5 rounded-xl border border-border bg-surface/80 px-3.5 py-3">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-300">
              <ShieldCheckIcon className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="text-base font-semibold leading-none text-foreground">{mySkillsSummary.safe}</div>
              <div className="mt-1 truncate text-[11px] text-secondary">{i18nService.t('skillSummaryPassed')}</div>
            </div>
          </div>
        </div>
      )}
      {/* Search spans both installed groups, so hits from the other tab stay reachable. */}
      {installedSkillsLayout.showSearchEmptyState && (
        <div className="text-center py-8 text-sm text-secondary">
          {i18nService.t('noSkillsAvailable')}
        </div>
      )}

      {installedSkillsLayout.showSearchRegularGrid && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(420px,1fr))] gap-4">
          {filteredSkills.map((skill) => renderInstalledSkillCard(skill, true))}
        </div>
      )}

      {installedSkillsLayout.mineEmptyGuide !== MineEmptyGuideVariant.None && (
        readOnly ? (
          <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-secondary">
            {i18nService.t('noSkillsAvailable')}
          </div>
        ) : (
          <div className={`rounded-xl border border-dashed border-border px-4 ${compactMineGuide ? 'flex flex-wrap items-center justify-between gap-2 py-3' : 'py-10 text-center'}`}>
            <p className={`text-secondary ${compactMineGuide ? 'text-xs' : 'mb-3 text-sm'}`}>
              {i18nService.t('skillGroupMineEmptyHint')}
            </p>
            <div className={`flex flex-wrap items-center gap-2 ${compactMineGuide ? '' : 'justify-center'}`}>
              <button
                type="button"
                onClick={() => {
                  reportSkillAction('empty_guide_action', {
                    source: 'skills_manager',
                    targetAction: SkillTab.Marketplace,
                  });
                  setActiveTab(SkillTab.Marketplace);
                }}
                className={mineGuideButtonClass}
              >
                <ArrowDownTrayIcon className="h-3.5 w-3.5 text-secondary" />
                {i18nService.t('skillGroupMineEmptyMarket')}
              </button>
              <button
                type="button"
                onClick={() => {
                  reportSkillAction('empty_guide_action', {
                    source: 'skills_manager',
                    targetAction: 'upload_zip',
                  });
                  handleUploadSkillZip();
                }}
                disabled={isDownloadingSkill || customSkillManagementDisabled}
                className={mineGuideButtonClass}
              >
                <UploadIcon className="h-3.5 w-3.5 text-secondary" />
                {i18nService.t('uploadSkillZip')}
              </button>
              <button
                type="button"
                onClick={() => {
                  reportSkillAction('empty_guide_action', {
                    source: 'skills_manager',
                    targetAction: 'create_by_chat',
                  });
                  handleCreateByChat();
                }}
                disabled={customSkillManagementDisabled}
                className={mineGuideButtonClass}
              >
                <EditIcon className="h-3.5 w-3.5 text-secondary" />
                {i18nService.t('createSkillByChat')}
              </button>
            </div>
          </div>
        )
      )}

      {activeTab === SkillTab.Mine && !readOnly && mySkills.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2">
          <button
            type="button"
            disabled={isBulkToggling || isBulkDeleting}
            onClick={() => {
              setBulkSkillMode(current => !current);
              setSelectedSkillIds(new Set());
            }}
            className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-50"
          >
            {i18nService.t(bulkSkillMode ? 'skillBulkExit' : 'skillBulkManage')}
          </button>
          {bulkSkillMode && (
            <>
              <button
                type="button"
                disabled={bulkSelectableSkills.length === 0}
                onClick={() => {
                  const allSelected = bulkSelectableSkills.length > 0
                    && bulkSelectableSkills.every(skill => selectedSkillIds.has(skill.id));
                  setSelectedSkillIds(allSelected
                    ? new Set()
                    : new Set(bulkSelectableSkills.map(skill => skill.id)));
                }}
                className="rounded-lg px-2.5 py-1.5 text-xs text-secondary hover:bg-surface-raised hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
              >
                {i18nService.t(
                  bulkSelectableSkills.length > 0
                  && bulkSelectableSkills.every(skill => selectedSkillIds.has(skill.id))
                    ? 'skillBulkClear'
                    : 'skillBulkSelectAll',
                )}
              </button>
              <span className="text-xs text-secondary">
                {i18nService.t('skillBulkSelected').replace(
                  '{count}',
                  String(selectedSkillIds.size),
                )}
              </span>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={selectedSkillIds.size === 0 || isBulkToggling || isBulkDeleting}
                  onClick={() => void handleBulkToggle(true)}
                  className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {i18nService.t('skillBulkEnable')}
                </button>
                <button
                  type="button"
                  disabled={selectedSkillIds.size === 0 || isBulkToggling || isBulkDeleting}
                  onClick={() => void handleBulkToggle(false)}
                  className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {i18nService.t('skillBulkDisable')}
                </button>
                <button
                  type="button"
                  disabled={selectedSkillIds.size === 0 || isBulkToggling || isBulkDeleting}
                  onClick={() => setBulkDeleteOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                  {i18nService.t('skillBulkUninstall')}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {activeTab === SkillTab.Mine && !isSkillSearchActive && mySkills.length > 0 && (
        <>
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className={`${MANAGEMENT_TITLE_TEXT} font-semibold text-foreground`}>
                {i18nService.t('skillGroupMine')}
              </h2>
              <span className="text-xs text-secondary">
                {i18nService.t('skillMineCountNote').replace('{count}', String(mySkills.length))}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(420px,1fr))] gap-4">
            {mySkills.map((skill) => renderInstalledSkillCard(skill, false))}
          </div>
        </>
      )}

      {installedSkillsLayout.showDshPluginSection && (
        <div className={installedSkillsLayout.dshPluginSectionHasTopSpacing ? 'mt-6' : ''}>
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <PuzzlePieceIcon className="h-4 w-4 text-secondary" />
                <span>{i18nService.t('dshPluginSkillsSectionTitle')}</span>
                <span className="text-xs font-normal text-secondary">({filteredDshPluginSkills.length})</span>
              </h3>
              <p className={`mt-0.5 ${MANAGEMENT_META_TEXT} text-secondary`}>
                {i18nService.t('dshPluginSkillsSectionHint')}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(420px,1fr))] gap-4">
            {filteredDshPluginSkills.map((skill) => (
              <div
                key={`${skill.provider}::${skill.name}`}
                className="flex flex-col justify-between rounded-[14px] border border-border bg-surface p-4 shadow-subtle"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-foreground" title={skill.name}>
                      {skill.name}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-indigo-500/10 px-2 py-0.5 text-[10px] font-medium text-indigo-600 dark:text-indigo-300">
                      <PuzzlePieceIcon className="h-3 w-3 shrink-0" />
                      <span className="max-w-[120px] truncate">{skill.provider}</span>
                    </span>
                  </div>
                  {skill.description && (
                    <p className={`mt-2 line-clamp-3 ${MANAGEMENT_BODY_TEXT} text-secondary`}>
                      {skill.description}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === SkillTab.BuiltIn && !isSkillSearchActive && (
        <>
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className={`${MANAGEMENT_TITLE_TEXT} font-semibold text-foreground`}>
                {i18nService.t('skillGroupBuiltIn')}
              </h2>
              <span className="text-xs text-secondary">
                {i18nService.t('skillBuiltInCountNote').replace('{count}', String(builtInSkills.length))}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(420px,1fr))] gap-4">
            {builtInSkills.map((skill) => renderInstalledSkillCard(skill, false))}
          </div>
        </>
      )}

      {activeTab === SkillTab.Marketplace && (
        isLoadingMarketplace ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(420px,1fr))] gap-4" aria-hidden="true">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="animate-pulse rounded-[14px] border border-border bg-surface p-4 shadow-subtle">
                <div className="mb-3 flex items-center gap-2">
                  <div className="h-7 w-7 rounded-lg bg-surface-raised" />
                  <div className="h-3.5 w-1/3 rounded bg-surface-raised" />
                </div>
                <div className="space-y-2">
                  <div className="h-3 w-full rounded bg-surface-raised" />
                  <div className="h-3 w-2/3 rounded bg-surface-raised" />
                </div>
                <div className="mt-3 flex items-center gap-1.5">
                  <div className="h-4 w-12 rounded bg-surface-raised" />
                  <div className="h-4 w-10 rounded bg-surface-raised" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <>
            {filteredMarketplaceSkills.length === 0 ? (
              <div className="text-center py-12 text-sm text-secondary">
                {i18nService.t('skillMarketplaceEmpty')}
              </div>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(420px,1fr))] gap-4">
                {filteredMarketplaceSkills.map((skill) => {
                  const openMarketplaceDetail = () => {
                    reportSkillAction('open_marketplace_detail', {
                      source: 'skills_manager',
                      activeTab,
                      activeMarketTag,
                      resultCount: filteredMarketplaceSkills.length,
                      ...getMarketplaceSkillAnalyticsParams(
                        skill,
                        skills.find(item => item.id === skill.id),
                      ),
                    });
                    setSelectedMarketplaceSkill(skill);
                  };
                  const sourceFrom = skill.source?.from?.trim();
                  const sourceAuthor = skill.source?.author?.trim();
                  return (
              <article
                key={skill.id}
                className="group flex flex-col rounded-[16px] border border-border bg-surface p-5 shadow-subtle transition-all duration-200 hover:border-primary/25 hover:shadow-md"
              >
                <div className="mb-3 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={openMarketplaceDetail}
                    className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
                  >
                    <SkillIconTile
                      icon={skill.icon ?? skillService.getSkillIcon(skill.id)}
                      seed={skill.id}
                      className="h-11 w-11 rounded-[12px]"
                    />
                    <span className={`min-w-0 flex-1 truncate ${MANAGEMENT_TITLE_TEXT} font-semibold leading-snug text-foreground`}>
                      {skillService.getLocalizedSkillName(skill.id, skill.name)}
                    </span>
                  </button>
                  <div className="flex flex-shrink-0 items-center">
                    {(() => {
                      const status = getSkillInstallStatus(skill);
                      const installedSkill = skills.find(item => item.id === skill.id);
                      if (status === 'update_available') {
                        return (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); handleUpgradeSkill(skill); }}
                            disabled={upgradeState?.isActive === true}
                            className={SKILL_CARD_ACTION_CLASS}
                          >
                            {i18nService.t('skillUpgrade')}
                          </button>
                        );
                      }
                      if (status === 'installed') {
                        if (!onUseSkill || !installedSkill?.enabled) {
                          return (
                            <span className={`inline-flex h-[26px] flex-shrink-0 items-center gap-1 px-1 ${MANAGEMENT_META_TEXT} text-muted`}>
                              <CheckIcon className="h-3.5 w-3.5" />
                              {i18nService.t('skillAlreadyInstalled')}
                            </span>
                          );
                        }
                        return (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); handleUseSkill(installedSkill); }}
                            className={SKILL_CARD_ACTION_CLASS}
                          >
                            {i18nService.t('skillUse')}
                          </button>
                        );
                      }
                      return !readOnly ? (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); handleInstallMarketplaceSkill(skill); }}
                          disabled={installingSkillId !== null}
                          className={SKILL_CARD_ACTION_CLASS}
                        >
                          {installingSkillId === skill.id && (
                            <ArrowPathIcon className="h-3 w-3 animate-spin" />
                          )}
                          {installingSkillId === skill.id ? i18nService.t('skillInstalling') : i18nService.t('skillInstall')}
                        </button>
                      ) : null;
                    })()}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={openMarketplaceDetail}
                  className="mb-3 block w-full rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
                >
                  <span className="line-clamp-2 min-h-[2.8em] text-[13px] leading-relaxed text-secondary">
                    {resolveLocalizedText(skill.description)}
                  </span>
                </button>

                <div className={`mt-auto flex items-center gap-1.5 ${MANAGEMENT_META_TEXT} text-muted`}>
                  {skill.featured && (
                    <span className="rounded bg-primary-muted px-1.5 py-0.5 font-semibold text-primary">
                      {i18nService.t('enterpriseFeaturedSkill')}
                    </span>
                  )}
                  {sourceFrom && (
                    <span className="rounded bg-surface-raised px-1.5 py-0.5 font-medium">
                      {sourceFrom}
                    </span>
                  )}
                  {(() => {
                    const installedVer = getInstalledVersion(skill.id);
                    if (skill.version && installedVer && compareVersions(skill.version, installedVer) > 0) {
                      return (
                        <span className="rounded bg-amber-500/10 px-1.5 py-0.5 font-medium text-amber-600 dark:text-amber-400">
                          v{installedVer} → v{skill.version}
                        </span>
                      );
                    }
                    return null;
                  })()}
                  {sourceAuthor && sourceAuthor !== sourceFrom && (
                    <span className="truncate">{sourceAuthor}</span>
                  )}
                </div>
              </article>
                  );
                })}
          </div>
            )}
          </>
        )
      )}
      </div>

      {selectedMarketplaceSkill && createPortal(
        <Modal
          onClose={() => {
            reportSkillAction('close_marketplace_detail', {
              source: 'skills_manager',
              activeTab,
              ...getMarketplaceSkillAnalyticsParams(
                selectedMarketplaceSkill,
                skills.find(item => item.id === selectedMarketplaceSkill.id),
              ),
            });
            setSelectedMarketplaceSkill(null);
          }}
          overlayClassName={MODAL_OVERLAY_CLASS}
          className={`modal-content flex max-h-[85vh] w-full max-w-md flex-col ${MODAL_SURFACE_CLASS}`}
        >
            {/* App Store product page: identity + one capsule action up top,
                facts as a stats strip, prose below. */}
            <div className="relative flex-shrink-0 px-6 pb-4 pt-6">
              <button
                type="button"
                onClick={() => {
                  reportSkillAction('close_marketplace_detail', {
                    source: 'skills_manager',
                    activeTab,
                    ...getMarketplaceSkillAnalyticsParams(
                      selectedMarketplaceSkill,
                      skills.find(item => item.id === selectedMarketplaceSkill.id),
                    ),
                  });
                  setSelectedMarketplaceSkill(null);
                }}
                aria-label={i18nService.t('close')}
                className="absolute right-4 top-4 rounded-lg p-1.5 text-secondary transition-colors hover:bg-surface-raised hover:text-foreground"
              >
                <XMarkIcon className="h-5 w-5" />
              </button>
              <div className="flex items-center gap-3.5 pr-9">
                <SkillIconTile
                  icon={selectedMarketplaceSkill.icon ?? skillService.getSkillIcon(selectedMarketplaceSkill.id)}
                  seed={selectedMarketplaceSkill.id}
                  className="h-14 w-14 rounded-2xl"
                  iconClassName="h-7 w-7"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 truncate text-base font-semibold leading-tight text-foreground">
                      {skillService.getLocalizedSkillName(selectedMarketplaceSkill.id, selectedMarketplaceSkill.name)}
                    </div>
                    {selectedMarketplaceSkill.featured && (
                      <span className="shrink-0 rounded-full bg-primary-muted px-2 py-0.5 text-[10px] font-semibold text-primary">
                        {i18nService.t('enterpriseFeaturedSkill')}
                      </span>
                    )}
                  </div>
                  {selectedMarketplaceSkill.source?.author && (
                    <div className={`mt-1 truncate ${MANAGEMENT_BODY_TEXT} text-secondary`}>
                      {selectedMarketplaceSkill.source.author}
                    </div>
                  )}
                </div>
                {renderMarketplaceDetailAction(selectedMarketplaceSkill)}
              </div>
            </div>

            {(() => {
              const stats = getMarketplaceSkillStats(selectedMarketplaceSkill);
              if (stats.length === 0) return null;
              return (
                <div className="flex flex-shrink-0 border-y border-border">
                  {stats.map((stat, index) => (
                    <div
                      key={stat.label}
                      className={`flex-1 px-6 py-3 text-center ${index > 0 ? 'border-l border-border' : ''}`}
                    >
                      <div className={`${MANAGEMENT_META_TEXT} font-medium uppercase tracking-wide text-muted`}>
                        {stat.label}
                      </div>
                      <div className={`mt-1 truncate ${MANAGEMENT_BODY_TEXT} font-semibold text-foreground`}>
                        {stat.value}
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}

            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
              <h3 className={`mb-2 ${MANAGEMENT_BODY_TEXT} font-semibold text-foreground`}>
                {i18nService.t('skillDetailAbout')}
              </h3>
              <p className={`whitespace-pre-wrap break-words ${MANAGEMENT_TITLE_TEXT} leading-relaxed text-secondary`}>
                {resolveLocalizedText(selectedMarketplaceSkill.description)}
              </p>

              <h3 className={`mb-2 mt-5 ${MANAGEMENT_BODY_TEXT} font-semibold text-foreground`}>
                {i18nService.t('skillDetailInfo')}
              </h3>
              <div className="space-y-2">
                <div className="flex items-start text-xs">
                  <span className="w-20 flex-shrink-0 text-secondary">{i18nService.t('skillDetailId')}</span>
                  <span className="min-w-0 break-all font-mono text-foreground">{selectedMarketplaceSkill.name}</span>
                </div>
                {selectedMarketplaceSkill.source?.url && (
                  <div className="flex items-start text-xs">
                    <span className="w-20 flex-shrink-0 text-secondary">{i18nService.t('skillDetailProject')}</span>
                    <button
                      type="button"
                      className="min-w-0 cursor-pointer break-all text-left text-foreground transition-colors hover:text-primary hover:underline"
                      onClick={(e) => { e.stopPropagation(); window.electron.shell.openExternal(selectedMarketplaceSkill.source.url); }}
                    >
                      {selectedMarketplaceSkill.source.url}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {(() => {
              // The primary action now lives in the header; the footer only
              // carries uninstall, which is rare and destructive.
              const installedSkill = skills.find(item => item.id === selectedMarketplaceSkill.id);
              if (!installedSkill || installedSkill.isBuiltIn || readOnly) return null;
              return (
                <div className="flex flex-shrink-0 items-center border-t border-border px-6 py-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMarketplaceSkill(null);
                      handleRequestDeleteSkill(installedSkill);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 ${MANAGEMENT_BODY_TEXT} text-secondary transition-colors hover:bg-red-500/10 hover:text-red-500 dark:hover:text-red-400`}
                  >
                    <TrashIcon className="h-4 w-4" />
                    {i18nService.t('deleteSkill')}
                  </button>
                </div>
              );
            })()}
        </Modal>
      , document.body)}

      {selectedSkill && createPortal(
        <Modal
          onClose={() => {
            reportSkillAction('close_installed_detail', {
              source: 'skills_manager',
              activeTab,
              ...getInstalledSkillAnalyticsParams(
                selectedSkill,
                marketplaceSkills.find(item => item.id === selectedSkill.id),
              ),
            });
            setSelectedSkill(null);
          }}
          overlayClassName={MODAL_OVERLAY_CLASS}
          className={`modal-content flex max-h-[85vh] w-full max-w-md flex-col ${MODAL_SURFACE_CLASS}`}
        >
            {/* Same product-page shape as the marketplace dialog: identity
                and the primary action on top, facts as a strip, prose below,
                management controls in the footer. */}
            <div className="relative flex-shrink-0 px-6 pb-4 pt-6">
              <button
                type="button"
                onClick={() => {
                  reportSkillAction('close_installed_detail', {
                    source: 'skills_manager',
                    activeTab,
                    ...getInstalledSkillAnalyticsParams(
                      selectedSkill,
                      marketplaceSkills.find(item => item.id === selectedSkill.id),
                    ),
                  });
                  setSelectedSkill(null);
                }}
                aria-label={i18nService.t('close')}
                className="absolute right-4 top-4 rounded-lg p-1.5 text-secondary transition-colors hover:bg-surface-raised hover:text-foreground"
              >
                <XMarkIcon className="h-5 w-5" />
              </button>
              <div className="flex items-center gap-3.5 pr-9">
                <SkillIconTile
                  icon={skillService.getSkillIcon(selectedSkill.id)}
                  seed={selectedSkill.id}
                  className="h-14 w-14 rounded-2xl"
                  iconClassName="h-7 w-7"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-base font-semibold leading-tight text-foreground">
                    {skillService.getLocalizedSkillName(selectedSkill.id, selectedSkill.name)}
                  </div>
                  {(() => {
                    const mp = marketplaceSkills.find(m => m.id === selectedSkill.id);
                    const author = mp?.source?.author;
                    if (!author) return null;
                    return <div className={`mt-1 truncate ${MANAGEMENT_BODY_TEXT} text-secondary`}>{author}</div>;
                  })()}
                </div>
                {onUseSkill && selectedSkill.enabled && selectedSkill.userInvocable !== false && (
                  <button
                    type="button"
                    onClick={() => handleUseSkill(selectedSkill)}
                    className={SKILL_DETAIL_USE_CLASS}
                  >
                    {i18nService.t('skillUse')}
                  </button>
                )}
              </div>
            </div>

            {(() => {
              const stats = getInstalledSkillStats(selectedSkill);
              if (stats.length === 0) return null;
              return (
                <div className="flex flex-shrink-0 border-y border-border">
                  {stats.map((stat, index) => (
                    <div
                      key={stat.label}
                      className={`flex-1 px-6 py-3 text-center ${index > 0 ? 'border-l border-border' : ''}`}
                    >
                      <div className={`${MANAGEMENT_META_TEXT} font-medium uppercase tracking-wide text-muted`}>
                        {stat.label}
                      </div>
                      <div className={`mt-1 truncate ${MANAGEMENT_BODY_TEXT} font-semibold text-foreground`}>
                        {stat.value}
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}

            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
              {selectedSkill.loadIssue && (
                <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs leading-5 text-amber-700 dark:text-amber-300">
                  <ExclamationTriangleIcon className="mt-0.5 h-4 w-4 flex-shrink-0" />
                  <span>{i18nService.t(SKILL_LOAD_ISSUE_I18N_KEYS[selectedSkill.loadIssue].detail)}</span>
                </div>
              )}
              <h3 className={`mb-2 ${MANAGEMENT_BODY_TEXT} font-semibold text-foreground`}>
                {i18nService.t('skillDetailAbout')}
              </h3>
              <p className={`whitespace-pre-wrap break-words ${MANAGEMENT_TITLE_TEXT} leading-relaxed text-secondary`}>
                {skillService.getLocalizedSkillDescription(selectedSkill.id, selectedSkill.name, selectedSkill.description)}
              </p>

              <h3 className={`mb-2 mt-5 ${MANAGEMENT_BODY_TEXT} font-semibold text-foreground`}>
                {i18nService.t('skillDetailInfo')}
              </h3>
              <div className="space-y-2">
                <div className="flex items-start text-xs">
                  <span className="w-20 flex-shrink-0 text-secondary">{i18nService.t('skillDetailId')}</span>
                  <span className="min-w-0 break-all font-mono text-foreground">{selectedSkill.name}</span>
                </div>
                {(() => {
                  const mp = marketplaceSkills.find(m => m.id === selectedSkill.id);
                  if (!mp?.source?.url) return null;
                  return (
                    <div className="flex items-start text-xs">
                      <span className="w-20 flex-shrink-0 text-secondary">{i18nService.t('skillDetailProject')}</span>
                      <button
                        type="button"
                        className="min-w-0 cursor-pointer break-all text-left text-foreground transition-colors hover:text-primary hover:underline"
                        onClick={(e) => { e.stopPropagation(); window.electron.shell.openExternal(mp.source.url); }}
                      >
                        {mp.source.url}
                      </button>
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Footer is the management strip: bundled skills display an
                always-enabled badge, while user-added skills show toggle and delete. */}
            <div className="flex flex-shrink-0 items-center justify-between gap-3 border-t border-border px-6 py-3">
              {selectedSkill.isBuiltIn || selectedSkill.canDisable === false ? (
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-surface-raised px-2.5 py-1 text-xs font-medium text-secondary">
                    {i18nService.t('skillAlwaysEnabled')}
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2.5">
                  <span className={`${MANAGEMENT_BODY_TEXT} text-secondary`}>{i18nService.t('enable')}</span>
                  <CardToggle
                    isOn={selectedSkill.enabled}
                    label={i18nService.t(selectedSkill.enabled ? 'disable' : 'enable')}
                    disabled={readOnly}
                    onToggle={() => {
                      handleToggleSkill(selectedSkill.id);
                      setSelectedSkill({ ...selectedSkill, enabled: !selectedSkill.enabled });
                    }}
                  />
                </div>
              )}
              {!readOnly
                && !selectedSkill.isBuiltIn
                && (
                <button
                  type="button"
                  onClick={() => { setSelectedSkill(null); handleRequestDeleteSkill(selectedSkill); }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 ${MANAGEMENT_BODY_TEXT} text-secondary transition-colors hover:bg-red-500/10 hover:text-red-500 dark:hover:text-red-400`}
                >
                  <TrashIcon className="h-4 w-4" />
                  {i18nService.t('deleteSkill')}
                </button>
                )}
            </div>
        </Modal>
      , document.body)}

      {skillPendingDelete && createPortal(
        <Modal
          onClose={handleCancelDeleteSkill}
          onEscape={handleCancelDeleteSkill}
          escapeDisabled={isDeletingSkill}
          role="alertdialog"
          ariaLabelledby="skill-delete-dialog-title"
          overlayClassName={MODAL_OVERLAY_CLASS}
          className={`modal-content w-full max-w-sm p-5 ${MODAL_SURFACE_CLASS}`}
        >
            <div id="skill-delete-dialog-title" className="text-lg font-semibold text-foreground">
              {i18nService.t('deleteSkill')}
            </div>
            <p className="mt-2 text-sm text-secondary">
              {i18nService.t('skillDeleteConfirm').replace('{name}', skillPendingDelete.name)}
            </p>
            {skillActionError && (
              <div role="alert" className="mt-3 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs leading-5 text-red-700 dark:text-red-300">
                {skillActionError}
              </div>
            )}
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleCancelDeleteSkill}
                disabled={isDeletingSkill}
                className="px-3 py-1.5 text-xs rounded-lg border border-border text-secondary hover:bg-surface-raised transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {i18nService.t('cancel')}
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteSkill}
                disabled={isDeletingSkill}
                className="px-3 py-1.5 text-xs rounded-lg bg-red-500 text-white hover:bg-red-600 dark:bg-red-500 dark:hover:bg-red-400 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {i18nService.t('confirmDelete')}
              </button>
            </div>
        </Modal>
      , document.body)}

      {bulkDeleteOpen && createPortal(
        <Modal
          onClose={() => {
            if (!isBulkDeleting) setBulkDeleteOpen(false);
          }}
          escapeDisabled={isBulkDeleting}
          role="alertdialog"
          ariaLabelledby="skill-bulk-delete-dialog-title"
          overlayClassName={MODAL_OVERLAY_CLASS}
          className={`modal-content w-full max-w-sm p-5 ${MODAL_SURFACE_CLASS}`}
        >
          <div id="skill-bulk-delete-dialog-title" className="text-lg font-semibold text-foreground">
            {i18nService.t('skillBulkConfirmTitle')}
          </div>
          <p className="mt-2 text-sm text-secondary">
            {i18nService.t('skillBulkConfirmDesc').replace(
              '{count}',
              String(selectedSkillIds.size),
            )}
          </p>
          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setBulkDeleteOpen(false)}
              disabled={isBulkDeleting}
              className="px-3 py-1.5 text-xs rounded-lg border border-border text-secondary hover:bg-surface-raised transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {i18nService.t('cancel')}
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmBulkDelete()}
              disabled={isBulkDeleting}
              className="px-3 py-1.5 text-xs rounded-lg bg-red-500 text-white hover:bg-red-600 dark:bg-red-500 dark:hover:bg-red-400 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {i18nService.t('skillBulkUninstall')}
            </button>
          </div>
        </Modal>
      , document.body)}

      {isRemoteImportOpen && createPortal(
        <Modal
          onClose={() => {
            reportSkillAction('remote_import_close', {
              source: 'skills_manager',
              importTab,
              sourceType: 'remote',
            });
            setIsRemoteImportOpen(false);
            setSkillActionError('');
          }}
          overlayClassName={MODAL_OVERLAY_CLASS}
          className={`modal-content w-full max-w-md p-6 ${MODAL_SURFACE_CLASS}`}
        >
            <div className="flex items-start justify-between">
              <div className="text-lg font-semibold text-foreground">
                {i18nService.t('remoteImportTitle')}
              </div>
              <button
                type="button"
                onClick={() => {
                  reportSkillAction('remote_import_close', {
                    source: 'skills_manager',
                    importTab,
                    sourceType: 'remote',
                  });
                  setIsRemoteImportOpen(false);
                  setSkillActionError('');
                }}
                className="p-1.5 rounded-lg text-secondary hover:text-foreground hover:bg-surface-raised transition-colors"
              >
                <XMarkIcon className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 flex items-center gap-1 border-b border-border">
              {importSourceTypes.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => {
                    reportSkillAction('remote_import_open', {
                      source: 'skills_manager',
                      importTab: type,
                      sourceType: type,
                    });
                    setImportTab(type);
                    setSkillDownloadSource('');
                    setSkillActionError('');
                  }}
                  className={`px-3 py-1.5 text-sm font-medium transition-colors relative ${
                    importTab === type
                      ? 'text-foreground'
                      : 'text-secondary hover:text-foreground'
                  }`}
                >
                  {i18nService.t(importTabConfig[type].tabLabelKey)}
                  {importTab === type && (
                    <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary rounded-full" />
                  )}
                </button>
              ))}
            </div>

            <div className="mt-4 space-y-3">
              <p className="text-sm text-secondary">
                {i18nService.t(importTabConfig[importTab].descriptionKey)}
              </p>
              <div className="text-xs font-semibold tracking-wide text-secondary">
                {i18nService.t(importTabConfig[importTab].urlLabelKey)}
              </div>
              <input
                ref={importInputRef}
                type="text"
                value={skillDownloadSource}
                onChange={(e) => setSkillDownloadSource(e.target.value)}
                placeholder={i18nService.t(importTabConfig[importTab].placeholderKey)}
                className="w-full px-3 py-2.5 text-sm rounded-xl bg-background text-foreground placeholder-secondary border border-border focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <p className="text-xs text-secondary">
                {i18nService.t(importTabConfig[importTab].examplesKey)}
              </p>
              {skillActionError && (
                <div className="text-xs text-red-500">
                  {skillActionError}
                </div>
              )}
              <button
                type="button"
                onClick={handleImportFromDialog}
                disabled={isDownloadingSkill || !skillDownloadSource.trim()}
                className="w-full py-2.5 rounded-xl bg-action text-action-foreground text-sm font-medium hover:bg-action-hover transition-colors disabled:opacity-50"
              >
                {isDownloadingSkill ? i18nService.t('importingSkill') : i18nService.t('importSkill')}
              </button>
            </div>
        </Modal>
      , document.body)}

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

      {securityReport && (
        <SkillSecurityReport
          report={securityReport}
          blockedByPolicy={securityReportBlockedByPolicy}
          onAction={handleSecurityReportAction}
          isLoading={isConfirmingInstall}
        />
      )}

      {upgradeState?.isActive && (
        <Modal
          onClose={() => undefined}
          escapeDisabled
          ariaLabelledby="skill-upgrade-title"
          overlayClassName={MODAL_OVERLAY_CLASS}
          className={`modal-content w-full max-w-sm p-6 ${MODAL_SURFACE_CLASS}`}
        >
            <div className="text-center">
              <div id="skill-upgrade-title" className="mb-4 text-sm font-medium text-foreground">
                {i18nService.t('skillUpgrading')
                  .replace('{current}', String(upgradeState.current))
                  .replace('{total}', String(upgradeState.total))}
              </div>

              <div className="mb-3 h-2 w-full rounded-full bg-border">
                <div
                  className="h-full rounded-full bg-amber-500 transition-all duration-300"
                  style={{ width: `${(upgradeState.current / upgradeState.total) * 100}%` }}
                />
              </div>

              <div className="mb-4 text-xs text-secondary">
                {i18nService.t('skillUpgradingCurrent')
                  .replace('{name}', upgradeState.currentSkillName)
                  .replace('{version}', upgradeState.currentSkillVersion)}
              </div>

              {upgradeState.total > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    console.log('[SkillsManager] upgrade cancellation requested', {
                      current: upgradeState.current,
                      total: upgradeState.total,
                      currentSkillName: upgradeState.currentSkillName,
                    });
                    upgradeCancelledRef.current = true;
                  }}
                  className="rounded-lg border border-border px-4 py-1.5 text-xs text-secondary transition-colors hover:bg-surface-raised hover:text-foreground"
                >
                  {i18nService.t('skillUpgradeCancel')}
                </button>
              )}
            </div>
        </Modal>
      )}

      {/* OpenClaw Skill Sync - Loading Overlay */}
      {isSyncingFromOpenClaw && (
        <Modal
          onClose={() => undefined}
          escapeDisabled
          ariaLabel={i18nService.t('skillsSyncing')}
          ariaBusy
          overlayClassName={MODAL_OVERLAY_CLASS}
          className={`modal-content flex items-center gap-3 p-6 ${MODAL_SURFACE_CLASS}`}
        >
          <ArrowPathIcon className="h-5 w-5 animate-spin text-primary" />
          <span className="text-sm text-foreground">{i18nService.t('skillsSyncing')}</span>
        </Modal>
      )}

      {/* OpenClaw Skill Sync - Detection Dialog */}
      {detectedOpenClawSkills !== null && detectedOpenClawSkills.length > 0 && !isSyncingFromOpenClaw && (
        <Modal
          onClose={() => setDetectedOpenClawSkills(null)}
          ariaLabelledby="openclaw-skills-sync-title"
          overlayClassName={MODAL_OVERLAY_CLASS}
          className={`modal-content w-full max-w-md p-6 ${MODAL_SURFACE_CLASS}`}
        >
            <h3 id="openclaw-skills-sync-title" className="mb-2 text-base font-semibold text-foreground">
              {i18nService.t('skillsSyncTitle')}
            </h3>
            <p className="text-sm text-muted-foreground mb-3">
              {i18nService.t('skillsSyncFound').replace('{count}', String(detectedOpenClawSkills.length))}
            </p>
            <div className="mb-4 max-h-40 overflow-y-auto rounded-md border border-border bg-surface-raised p-2 space-y-1.5">
              {detectedOpenClawSkills.map(skill => (
                <div key={skill.skillKey} className="flex items-baseline gap-2 px-1">
                  <span className="shrink-0 text-xs font-medium text-foreground bg-background border border-border rounded px-1.5 py-0.5">{skill.name}</span>
                  {skill.description && (
                    <span className={`${MANAGEMENT_META_TEXT} text-muted-foreground truncate`}>{skill.description}</span>
                  )}
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground mb-5">
              {i18nService.t('skillsSyncLater')}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDetectedOpenClawSkills(null)}
                className="px-4 py-1.5 text-xs rounded-lg border border-border text-secondary hover:bg-surface-raised transition-colors"
              >
                {i18nService.t('skillsSyncSkip')}
              </button>
              <button
                type="button"
                onClick={handleSyncFromOpenClaw}
                className="px-4 py-1.5 text-xs rounded-lg bg-action text-action-foreground hover:bg-action-hover transition-colors"
              >
                {i18nService.t('skillsSyncNow')}
              </button>
            </div>
        </Modal>
      )}
    </div>
  );
};

export default SkillsManager;

import {
  ArrowRightIcon,
  CheckIcon,
  ChevronDownIcon,
  CircleStackIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  Square3Stack3DIcon,
  UsersIcon,
  WrenchScrewdriverIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { AgentSource } from '@shared/agent/constants';
import {
  type ExpertCatalog,
  ExpertOrigin,
  type ExpertTeamMember,
  ExpertType,
  hasExpertUpdate,
  type PresetAgent,
} from '@shared/agent/presets';
import { UsageEntry, usageFailureCode, UsageOutcome, UsageStage } from '@shared/analytics/usage';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';

import type { ImageCreationExample } from '../../../shared/imageCreation/constants';
import { agentService } from '../../services/agent';
import { i18nService } from '../../services/i18n';
import {
  captureImageCreationDraft,
  type PreparedImageExampleReference,
  stageImageCreationReference,
} from '../../services/imageCreationDraft';
import {
  beginLatestAsyncRequest,
  invalidateLatestAsyncRequest,
  isLatestAsyncRequest,
} from '../../services/latestAsyncRequest';
import { prepareExpertAnalytics, reportExpertJourney } from '../../services/usageAnalytics';
import type { RootState } from '../../store';
import type { Agent } from '../../types/agent';
import AgentAvatarIcon from '../agent/AgentAvatarIcon';
import Modal from '../common/Modal';
import ComposeIcon from '../icons/ComposeIcon';
import SidebarToggleIcon from '../icons/SidebarToggleIcon';
import ImageExampleDialog from '../imageCreation/ImageExampleDialog';
import ImageExampleGallery from '../imageCreation/ImageExampleGallery';
import { useImageCreationCatalog } from '../imageCreation/useImageCreationCatalog';
import { useScrollAffordance } from '../imageCreation/useScrollAffordance';
import ThemedSelect from '../ui/ThemedSelect';
import { MAC_TRAFFIC_LIGHT_INSET_CLASS } from '../window/windowZoom';
import { expertText, type ExpertTypeFilter, filterExperts } from './catalog';
import ExpertUpdateAction from './ExpertUpdateAction';
import { useExpertImpressions } from './useExpertImpressions';
import { useExpertLoginGate } from './useExpertLoginGate';

interface ExpertPlazaViewProps {
  onSummon: (agent: Agent, prompt: string, reference?: PreparedImageExampleReference) => void;
  onConfigureAgent?: (agentId: string) => void;
  initialRequest?: { presetId: string };
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
  onNewChat?: () => void;
  updateBadge?: React.ReactNode;
  embedded?: boolean;
  searchQuery?: string;
  onSearchQueryChange?: (value: string) => void;
}

const AGENT_TYPE_FILTERS: readonly ExpertTypeFilter[] = [
  'all',
  ExpertType.Agent,
  ExpertType.Team,
];

const ExpertPlazaView: React.FC<ExpertPlazaViewProps> = ({
  onSummon,
  onConfigureAgent,
  initialRequest,
  isSidebarCollapsed,
  onToggleSidebar,
  onNewChat,
  updateBadge,
  embedded = false,
  searchQuery,
  onSearchQueryChange,
}) => {
  const { catalog: imageCatalog } = useImageCreationCatalog();
  const { requestLogin, loginPrompt } = useExpertLoginGate();
  const [imageExample, setImageExample] = useState<ImageCreationExample | null>(null);
  const openedInitialPreset = useRef<ExpertPlazaViewProps['initialRequest']>();
  const [catalog, setCatalog] = useState<ExpertCatalog | null>(null);
  const presets = useMemo(() => catalog?.experts ?? [], [catalog]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [internalQuery, setInternalQuery] = useState('');
  const query = searchQuery ?? internalQuery;
  const updateQuery = (value: string) => {
    if (onSearchQueryChange) onSearchQueryChange(value);
    else setInternalQuery(value);
  };
  const [category, setCategory] = useState<string | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [expertTypeFilter, setExpertTypeFilter] = useState<ExpertTypeFilter>('all');
  const [detail, setDetail] = useState<PresetAgent | null>(null);
  const {
    scrollRef: detailScrollRef,
    canScrollUp: detailCanScrollUp,
    canScrollDown: detailCanScrollDown,
    scrollNext: scrollDetailNext,
  } = useScrollAffordance<HTMLDivElement>(detail?.id ?? '');

  useEffect(() => {
    if (!initialRequest || openedInitialPreset.current === initialRequest) return;
    const initial = presets.find(preset => preset.id === initialRequest.presetId);
    if (initial) {
      setDetail(initial);
      openedInitialPreset.current = initialRequest;
    }
  }, [initialRequest, presets]);

  const [addingPresetId, setAddingPresetId] = useState<string | null>(null);
  const [summoningId, setSummoningId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const agents = useSelector((state: RootState) => state.agent.agents);
  const installed = useMemo(
    () => new Map(
      agents
        .filter(agent => agent.source === AgentSource.Preset)
        .map(agent => [agent.presetId, agent]),
    ),
    [agents],
  );
  const mountedRef = useRef(false);
  const loadRequestIdRef = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const addingRef = useRef(false);
  const summoningRef = useRef(false);
  const [journeyId] = useState(() => crypto.randomUUID());
  const viewedRef = useRef(false);
  const detailEntry = useRef<UsageEntry>(UsageEntry.Plaza);

  useExpertImpressions(
    rootRef,
    journeyId,
    catalog?.version,
    [catalog, query, category, tag, expertTypeFilter].join(':'),
  );

  useEffect(() => {
    if (viewedRef.current) return;
    viewedRef.current = true;
    reportExpertJourney(UsageStage.View, { journeyId, entry: UsageEntry.Plaza });
  }, [journeyId]);

  const t = (key: string) => i18nService.t(key);
  const language = i18nService.getLanguage();
  const categoryName = (id: string) => {
    const definition = catalog?.categories.find(item => item.id === id);
    return definition ? expertText(definition.label, language) : '';
  };
  const name = (preset: PresetAgent) => language === 'en' ? preset.nameEn : preset.name;
  const description = (preset: PresetAgent) => (
    language === 'en' ? preset.descriptionEn : preset.description
  );
  const teamMemberName = (member: ExpertTeamMember) => (
    language === 'en' ? member.name.en : member.name.zh
  );
  const teamMemberRole = (member: ExpertTeamMember) => (
    member.role ? (language === 'en' ? member.role.en : member.role.zh) : ''
  );
  const filtered = useMemo(
    () => filterExperts(presets, query, category, tag, catalog?.categories, expertTypeFilter),
    [presets, query, category, tag, catalog?.categories, expertTypeFilter],
  );
  const selectedTag = presets.flatMap(preset => preset.tags).find(item => item.zh === tag);
  const rootCategories = catalog?.categories.filter(item => !item.parentId) ?? [];
  const typeCounts = useMemo(() => ({
    all: presets.length,
    agent: presets.filter(preset => (preset.expertType ?? ExpertType.Agent) === ExpertType.Agent).length,
    team: presets.filter(preset => preset.expertType === ExpertType.Team).length,
  }), [presets]);

  const load = useCallback(async () => {
    const requestId = beginLatestAsyncRequest(loadRequestIdRef);
    setLoading(true);
    setLoadFailed(false);
    const startedAt = Date.now();
    try {
      const result = await agentService.loadExpertCatalog();
      if (!isLatestAsyncRequest(loadRequestIdRef, requestId)) return;
      await agentService.loadAgents();
      if (!isLatestAsyncRequest(loadRequestIdRef, requestId)) return;
      if (mountedRef.current) {
        setCatalog(result);
        setDetail(current => (
          current ? result.experts.find(expert => expert.id === current.id) ?? null : null
        ));
      }
      reportExpertJourney(UsageStage.Load, {
        journeyId,
        outcome: UsageOutcome.Succeeded,
        catalogVersion: result.version,
        count: result.experts.length,
        durationMs: Date.now() - startedAt,
      });
    } catch (error) {
      if (!isLatestAsyncRequest(loadRequestIdRef, requestId)) return;
      reportExpertJourney(UsageStage.Load, {
        journeyId,
        outcome: UsageOutcome.Failed,
        failureCode: usageFailureCode(error),
        durationMs: Date.now() - startedAt,
      });
      console.error('[ExpertPlaza] Failed to load agents:', error);
      if (mountedRef.current) setLoadFailed(true);
    } finally {
      if (mountedRef.current && isLatestAsyncRequest(loadRequestIdRef, requestId)) {
        setLoading(false);
      }
    }
  }, [journeyId]);

  useEffect(() => {
    mountedRef.current = true;
    void load();
    return () => {
      mountedRef.current = false;
      invalidateLatestAsyncRequest(loadRequestIdRef);
    };
  }, [load]);

  useEffect(() => {
    if (loading || loadFailed) return;
    const timer = window.setTimeout(() => reportExpertJourney(UsageStage.Filter, {
      journeyId,
      catalogVersion: catalog?.version,
      queryLength: query.trim().length,
      categoryId: category ?? undefined,
      hasTag: Boolean(tag),
      resultCount: filtered.length,
    }), 600);
    return () => window.clearTimeout(timer);
  }, [query, category, tag, filtered.length, loading, loadFailed, catalog?.version, journeyId]);

  const showDetail = (preset: PresetAgent, scenarioId?: string) => {
    detailEntry.current = scenarioId ? UsageEntry.Featured : UsageEntry.Plaza;
    reportExpertJourney(UsageStage.Detail, {
      journeyId,
      presetId: preset.id,
      catalogVersion: catalog?.version,
      entry: detailEntry.current,
      scenarioId,
    });
    setActionError('');
    setDetail(preset);
  };

  const addAgentToWorkspace = async (preset: PresetAgent) => {
    if (addingRef.current) return;
    if (requestLogin(() => { void addAgentToWorkspace(preset); })) return;
    addingRef.current = true;
    setAddingPresetId(preset.id);
    setActionError('');
    const startedAt = Date.now();
    const fields = {
      journeyId,
      presetId: preset.id,
      catalogVersion: catalog?.version,
      entry: UsageEntry.Plaza,
      wasInstalled: installed.has(preset.id),
    };
    reportExpertJourney(UsageStage.Summon, { ...fields, outcome: UsageOutcome.Started });
    try {
      const agent = await agentService.addPreset(preset.id);
      if (!agent) throw new Error('Agent preparation failed');
      reportExpertJourney(UsageStage.Summon, {
        ...fields,
        outcome: UsageOutcome.Succeeded,
        durationMs: Date.now() - startedAt,
      });
      if (mountedRef.current) {
        window.dispatchEvent(new CustomEvent('app:showToast', {
          detail: t('agentAddSuccess').replace('{name}', name(preset)),
        }));
      }
    } catch (error) {
      reportExpertJourney(UsageStage.Summon, {
        ...fields,
        outcome: UsageOutcome.Failed,
        failureCode: usageFailureCode(error),
        durationMs: Date.now() - startedAt,
      });
      console.error('[ExpertPlaza] Failed to add agent:', error);
      if (mountedRef.current) setActionError('agentAddFailed');
    } finally {
      addingRef.current = false;
      if (mountedRef.current) setAddingPresetId(null);
    }
  };

  const summonAgent = async (
    preset: PresetAgent,
    prompt = expertText(preset.starterPrompts[0], language),
    starterIndex?: number,
  ) => {
    if (summoningRef.current) return;
    if (requestLogin(() => { void summonAgent(preset, prompt, starterIndex); })) return;
    summoningRef.current = true;
    setSummoningId(preset.id);
    setActionError('');
    const startedAt = Date.now();
    const entry = starterIndex !== undefined
      ? UsageEntry.Starter
      : detail ? UsageEntry.Detail : UsageEntry.Plaza;
    const fields = {
      journeyId,
      presetId: preset.id,
      catalogVersion: catalog?.version,
      entry,
      starterIndex,
      wasInstalled: installed.has(preset.id),
    };
    reportExpertJourney(UsageStage.Summon, { ...fields, outcome: UsageOutcome.Started });
    try {
      const agent = await agentService.addPreset(preset.id);
      if (!agent) throw new Error('Agent preparation failed');
      reportExpertJourney(UsageStage.Summon, {
        ...fields,
        outcome: UsageOutcome.Succeeded,
        durationMs: Date.now() - startedAt,
      });
      if (mountedRef.current) {
        onSummon(agent, prompt);
        prepareExpertAnalytics(agent.id, agent.presetId, {
          journeyId,
          catalogVersion: catalog?.version,
          entry,
        });
      }
    } catch (error) {
      reportExpertJourney(UsageStage.Summon, {
        ...fields,
        outcome: UsageOutcome.Failed,
        failureCode: usageFailureCode(error),
        durationMs: Date.now() - startedAt,
      });
      console.error('[ExpertPlaza] Failed to start agent chat:', error);
      if (mountedRef.current) setActionError('expertSummonFailed');
    } finally {
      summoningRef.current = false;
      if (mountedRef.current) setSummoningId(null);
    }
  };

  const closeDetail = () => setDetail(null);
  const detailInstance = detail ? installed.get(detail.id) : undefined;
  const detailRevision = detail?.revision;
  const versionedDetail = Boolean(detailInstance) && detailRevision !== undefined;
  const actionErrorNotice = actionError
    ? (
      <p
        role="alert"
        className="rounded-xl border border-destructive/20 bg-destructive/[0.07] px-3.5 py-2.5 text-xs leading-5 text-destructive"
      >
        {t(actionError)}
      </p>
    )
    : null;

  const renderSearchControl = (className: string) => (
    <div className={`non-draggable relative ${className}`}>
      <MagnifyingGlassIcon
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
      />
      <input
        value={query}
        onChange={event => updateQuery(event.target.value)}
        aria-label={t('expertSearch')}
        placeholder={t('expertSearchPlaceholder')}
        className="h-9 w-full rounded-[9px] border border-border-input bg-surface pl-9 pr-8 text-sm text-foreground shadow-subtle outline-none transition-colors placeholder:text-muted hover:border-[var(--lobster-control-border-hover)] focus:border-primary focus:ring-[3px] focus:ring-primary/15"
      />
      {query && (
        <button
          type="button"
          aria-label={t('expertClearSearch')}
          onClick={() => updateQuery('')}
          className="absolute right-1.5 top-1.5 rounded p-1 text-secondary hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
        >
          <XMarkIcon className="h-4 w-4" />
        </button>
      )}
    </div>
  );

  const renderPrimaryAction = (preset: PresetAgent, large = false) => {
    const instance = installed.get(preset.id);
    const hasUpdate = Boolean(instance && hasExpertUpdate(instance.presetRevision, preset.revision));
    if (!instance) {
      const adding = addingPresetId === preset.id;
      return (
        <button
          type="button"
          disabled={addingPresetId !== null}
          onClick={() => void addAgentToWorkspace(preset)}
          className={`inline-flex items-center justify-center gap-1.5 rounded-[8px] bg-action font-semibold text-action-foreground transition-colors hover:bg-action-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-50 ${
            large ? 'h-8 px-4 text-xs' : 'h-[30px] px-3 text-[11px]'
          }`}
        >
          <PlusIcon className="h-3.5 w-3.5" aria-hidden="true" />
          {adding ? t('expertSummoning') : t('expertSummon')}
        </button>
      );
    }
    return (
      <button
        type="button"
        onClick={() => {
          if (hasUpdate) showDetail(preset);
          else onConfigureAgent?.(instance.id);
        }}
        className={`inline-flex items-center justify-center rounded-[8px] border border-border bg-surface font-semibold text-foreground shadow-subtle transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
          large ? 'h-8 px-4 text-xs' : 'h-[30px] px-3 text-[11px]'
        }`}
      >
        {hasUpdate ? t('expertUpdate') : t('agentConfigure')}
      </button>
    );
  };

  return (
    <div
      ref={rootRef}
      data-skin-management-page="true"
      className="relative z-10 flex h-full min-w-0 flex-1 flex-col bg-background"
    >
      {!embedded && (
        <div className="draggable flex h-12 shrink-0 items-center gap-3 border-b border-border px-4">
          {isSidebarCollapsed && window.electron.platform !== 'win32' && (
            <div className={`non-draggable flex items-center gap-1 ${
              window.electron.platform === 'darwin' ? MAC_TRAFFIC_LIGHT_INSET_CLASS : ''
            }`}>
              <button
                type="button"
                aria-label={t('expertExpandSidebar')}
                onClick={onToggleSidebar}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-secondary hover:bg-surface-raised"
              >
                <SidebarToggleIcon className="h-4 w-4" isCollapsed />
              </button>
              <button
                type="button"
                aria-label={t('newChat')}
                onClick={onNewChat}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-secondary hover:bg-surface-raised"
              >
                <ComposeIcon className="h-4 w-4" />
              </button>
              {updateBadge}
            </div>
          )}
          <h1 className="shrink-0 text-[15px] font-semibold text-foreground">
            {t('expertPlaza')}
          </h1>
          {renderSearchControl('ml-auto w-64 max-w-[45%]')}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
        <div className={`mx-auto w-full ${embedded ? 'max-w-[1166px] px-7 py-6' : 'max-w-[1200px] px-6 py-6 lg:px-8'}`}>
          <div className="mb-4 flex items-end justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-[23px] font-semibold leading-[1.15] tracking-[-0.035em] text-foreground">
                {t('expertPlaza')}
              </h1>
              <p className="mt-1.5 text-xs leading-[1.55] text-secondary">
                {t('botPlazaDescription')}
              </p>
            </div>
            {!loading && !loadFailed && (
              <span className="hidden items-center gap-1.5 whitespace-nowrap text-[11px] font-medium text-muted lg:inline-flex">
                <CheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {t('agentPlazaVisibleResources').replace('{count}', String(presets.length))}
              </span>
            )}
          </div>

          {loading ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3" aria-label={t('loading')}>
              {Array.from({ length: 6 }).map((_, index) => (
                <div
                  key={index}
                  className="min-h-[205px] animate-pulse rounded-[14px] border border-border bg-surface p-4"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-[11px] bg-surface-raised" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3 w-1/2 rounded bg-surface-raised" />
                      <div className="h-2.5 w-2/3 rounded bg-surface-raised" />
                    </div>
                  </div>
                  <div className="mt-4 space-y-2">
                    <div className="h-2.5 w-full rounded bg-surface-raised" />
                    <div className="h-2.5 w-4/5 rounded bg-surface-raised" />
                  </div>
                </div>
              ))}
            </div>
          ) : loadFailed ? (
            <div role="alert" className="space-y-4 rounded-[14px] border border-border bg-surface py-16 text-center">
              <p className="text-sm text-secondary">{t('expertLoadFailed')}</p>
              <button
                type="button"
                onClick={() => void load()}
                className="rounded-lg border border-border px-4 py-2 text-sm transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
              >
                {t('retry')}
              </button>
            </div>
          ) : (
            <>
              <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
                <div
                  role="group"
                  aria-label={t('expertTypeFilter')}
                  className="inline-flex items-center rounded-[10px] border border-border bg-surface-muted p-1"
                >
                  {AGENT_TYPE_FILTERS.map((filter) => {
                    const count = filter === 'all'
                      ? typeCounts.all
                      : filter === ExpertType.Agent ? typeCounts.agent : typeCounts.team;
                    const label = filter === 'all'
                      ? t('expertTypeAll')
                      : filter === ExpertType.Agent
                        ? t('expertTypeAgent')
                        : t('expertTypeTeam');
                    const active = expertTypeFilter === filter;
                    return (
                      <button
                        key={filter}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setExpertTypeFilter(filter)}
                        className={`inline-flex h-7 items-center gap-1.5 rounded-[8px] px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 ${
                          active
                            ? 'bg-surface-raised text-foreground'
                            : 'text-secondary hover:bg-surface hover:text-foreground'
                        }`}
                      >
                        {label}
                        <span className="text-[10px] font-normal text-muted">{count}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  {renderSearchControl('w-[230px] max-w-full')}
                  <div className="w-[132px]">
                    <ThemedSelect
                      id="expert-category-filter"
                      size="sm"
                      value={category ?? ''}
                      onChange={(value) => {
                        setCategory(value || null);
                        setTag(null);
                      }}
                      options={[
                        { value: '', label: t('expertCategoryAll') },
                        ...rootCategories.map(item => ({
                          value: item.id,
                          label: expertText(item.label, language),
                        })),
                      ]}
                    />
                  </div>
                </div>
              </div>

              {selectedTag && (
                <div className="mb-3.5">
                  <button
                    type="button"
                    onClick={() => setTag(null)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-primary/25 bg-primary-muted px-2.5 text-xs text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
                  >
                    {expertText(selectedTag, language)}
                    <XMarkIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              {actionErrorNotice && <div className="mb-3.5">{actionErrorNotice}</div>}

              {filtered.length === 0 ? (
                <div className="rounded-[14px] border border-dashed border-border bg-surface py-16 text-center">
                  <MagnifyingGlassIcon className="mx-auto mb-3 h-6 w-6 text-muted" />
                  <p className="text-sm text-secondary">{t('expertEmpty')}</p>
                  <button
                    type="button"
                    onClick={() => {
                      updateQuery('');
                      setCategory(null);
                      setTag(null);
                      setExpertTypeFilter('all');
                    }}
                    className="mt-3 text-sm font-medium text-primary-hover hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
                  >
                    {t('expertClearFilters')}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 min-[900px]:grid-cols-2 min-[1280px]:grid-cols-3">
                  {filtered.map((preset) => {
                    const instance = installed.get(preset.id);
                    const hasUpdate = Boolean(
                      instance && hasExpertUpdate(instance.presetRevision, preset.revision),
                    );
                    const originLabel = preset.origin === ExpertOrigin.Builtin
                      ? t('expertSourceBuiltin')
                      : t('expertSourceEnterprise');
                    const skillCount = preset.skillIds.length;
                    const toolCount = preset.hostCapabilities?.length ?? 0;
                    const memberCount = preset.teamMembers?.length ?? 0;
                    const metaVersion = preset.version?.replace(/^v/iu, '');
                    return (
                      <article
                        key={preset.id}
                        data-expert-id={preset.id}
                        className="flex min-h-[205px] min-w-0 flex-col rounded-[14px] border border-border bg-surface p-4 shadow-subtle transition-colors hover:bg-surface-raised/35"
                      >
                        <div className="flex items-start gap-3">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] border border-border-subtle bg-surface-raised">
                            <AgentAvatarIcon
                              value={preset.icon}
                              className="h-6 w-6"
                              iconClassName="h-6 w-6"
                            />
                          </span>
                          <button
                            type="button"
                            onClick={() => showDetail(preset)}
                            aria-label={`${name(preset)} · ${t('expertViewExamples')}`}
                            className="min-w-0 flex-1 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
                          >
                            <span className="block truncate text-[13px] font-semibold text-foreground">
                              {name(preset)}
                            </span>
                            <span className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-[10.5px] text-muted">
                              <span>{categoryName(preset.category)}</span>
                              <span aria-hidden="true">·</span>
                              <span>{originLabel}</span>
                              {metaVersion && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono">v{metaVersion}</span>
                                </>
                              )}
                            </span>
                          </button>
                        </div>

                        <p className="mt-3 line-clamp-2 min-h-[37px] text-[11.5px] leading-[1.6] text-secondary">
                          {description(preset)}
                        </p>

                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {memberCount > 0 && (
                            <span className="inline-flex h-5 items-center gap-1 rounded-md bg-surface-raised px-1.5 text-[10px] font-medium text-secondary">
                              <UsersIcon className="h-3 w-3" aria-hidden="true" />
                              {t('agentCountMembers').replace('{count}', String(memberCount))}
                            </span>
                          )}
                          <span className="inline-flex h-5 items-center gap-1 rounded-md bg-surface-raised px-1.5 text-[10px] font-medium text-secondary">
                            <Square3Stack3DIcon className="h-3 w-3" aria-hidden="true" />
                            {t('agentCountSkills').replace('{count}', String(skillCount))}
                          </span>
                          {toolCount > 0 && (
                            <span className="inline-flex h-5 items-center gap-1 rounded-md bg-surface-raised px-1.5 text-[10px] font-medium text-secondary">
                              <WrenchScrewdriverIcon className="h-3 w-3" aria-hidden="true" />
                              {t('agentCountTools').replace('{count}', String(toolCount))}
                            </span>
                          )}
                          {memberCount === 0 && (
                            <span className="inline-flex h-5 items-center gap-1 rounded-md bg-surface-raised px-1.5 text-[10px] font-medium text-secondary">
                              <CircleStackIcon className="h-3 w-3" aria-hidden="true" />
                              {preset.memoryEnabled ? t('agentMemoryEnabled') : t('agentMemoryDisabled')}
                            </span>
                          )}
                        </div>

                        <div className="mt-auto flex items-center justify-between gap-2 border-t border-border-subtle pt-3">
                          <span className={`inline-flex items-center gap-1.5 text-[10.5px] font-medium ${
                            hasUpdate
                              ? 'text-amber-600 dark:text-amber-400'
                              : instance
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-muted'
                          }`}>
                            {instance && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />}
                            {hasUpdate
                              ? t('expertUpdateAvailable')
                              : instance ? t('expertAddedCount') : t('agentNotAdded')}
                          </span>
                          {renderPrimaryAction(preset)}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {detail && (
        <Modal
          onClose={closeDetail}
          onEscape={closeDetail}
          ariaLabelledby="expert-detail-title"
          className="modal-content flex max-h-[85vh] w-full max-w-[600px] flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-modal"
        >
          <div className="relative flex min-h-0 flex-col">
            <button
              type="button"
              autoFocus
              aria-label={t('close')}
              onClick={closeDetail}
              className="absolute right-4 top-4 z-10 rounded-lg p-1.5 text-secondary hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
            <div className={`shrink-0 border-b px-7 pb-4 pt-6 ${
              versionedDetail || detailCanScrollUp ? 'border-border' : 'border-transparent'
            }`}>
              <div className="flex items-center gap-4 pr-9">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[14px] border border-border-subtle bg-surface-raised">
                  <AgentAvatarIcon
                    value={detail.icon}
                    className="h-9 w-9"
                    iconClassName="h-9 w-9"
                  />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 id="expert-detail-title" className="break-words text-xl font-semibold text-foreground">
                    {name(detail)}
                  </h2>
                  <p className="mt-1.5 text-xs text-muted">{categoryName(detail.category)}</p>
                  {(detail.origin || detail.expertType || detail.version) && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                      {detail.origin && (
                        <span className="rounded-md bg-surface-raised px-2 py-0.5">
                          {detail.origin === ExpertOrigin.Builtin
                            ? t('expertSourceBuiltin')
                            : t('expertSourceEnterprise')}
                        </span>
                      )}
                      {detail.expertType && (
                        <span className="rounded-md bg-surface-raised px-2 py-0.5">
                          {detail.expertType === ExpertType.Team
                            ? t('expertTypeTeam')
                            : t('expertTypeAgent')}
                        </span>
                      )}
                      {detail.version && (
                        <span className="rounded-md bg-surface-raised px-2 py-0.5 font-mono">
                          v{detail.version.replace(/^v/iu, '')}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                {!versionedDetail && renderPrimaryAction(detail, true)}
              </div>
              {versionedDetail && detailInstance && (
                <div className="mt-4">
                  {hasExpertUpdate(detailInstance.presetRevision, detailRevision)
                    ? (
                      <ExpertUpdateAction
                        key={`${detailInstance.id}-${detailRevision}`}
                        agentId={detailInstance.id}
                        revision={detailRevision}
                        onCatalogChanged={() => { void load(); }}
                      />
                    )
                    : (
                      <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-raised px-3 py-2">
                        <p role="status" className="flex items-center gap-2 text-xs text-secondary">
                          <CheckIcon aria-hidden="true" className="h-4 w-4" />
                          {t('expertUpToDate')}
                        </p>
                        {renderPrimaryAction(detail, true)}
                      </div>
                    )}
                </div>
              )}
            </div>
            {actionErrorNotice && <div className="px-7 pt-4">{actionErrorNotice}</div>}
            <div
              ref={detailScrollRef}
              id="expert-detail-content"
              data-expert-detail-scroll
              data-more-content={detailCanScrollDown}
              tabIndex={0}
              aria-labelledby="expert-detail-title"
              className="image-creation-scrollbar image-creation-detail-scroll min-h-0 overflow-y-auto overscroll-contain focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/30"
            >
              <div className="px-7 pb-7 pt-4">
                <p className="mb-5 text-sm leading-6 text-secondary">{description(detail)}</p>
                {detail.teamMembers && detail.teamMembers.length > 0 && (
                  <section className="mb-6">
                    <h3 className="mb-3 text-sm font-semibold text-foreground">
                      {t('expertTeamMembers')}
                    </h3>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {detail.teamMembers.map((member, index) => {
                        const memberRole = teamMemberRole(member);
                        return (
                          <div
                            key={`${member.name.zh}:${index}`}
                            className="flex min-w-0 items-start gap-2.5 rounded-xl border border-border bg-surface-raised/60 px-3 py-2.5"
                          >
                            <span
                              aria-hidden="true"
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-muted text-xs font-semibold text-primary-hover"
                            >
                              {teamMemberName(member).slice(0, 1).toUpperCase()}
                            </span>
                            <span className="min-w-0">
                              <strong className="block break-words text-xs font-semibold text-foreground">
                                {teamMemberName(member)}
                              </strong>
                              {memberRole && (
                                <small className="mt-0.5 block break-words text-[11px] leading-4 text-secondary">
                                  {memberRole}
                                </small>
                              )}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}
                <div className="mb-7 flex flex-wrap gap-2">
                  {detail.tags.map(item => (
                    <button
                      type="button"
                      key={item.zh}
                      title={t('expertFilterByTag').replace('{tag}', expertText(item, language))}
                      onClick={() => {
                        setTag(item.zh);
                        setCategory(null);
                        closeDetail();
                      }}
                      className="rounded-md bg-surface-raised px-2.5 py-1 text-xs text-secondary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
                    >
                      {expertText(item, language)}
                    </button>
                  ))}
                </div>
                {imageCatalog?.enabled && detail.id === imageCatalog.expertPresetId && (
                  <section className="mb-6">
                    <h3 className="mb-3 text-sm font-semibold text-foreground">
                      {t('imageCreationExpertExamples')}
                    </h3>
                    <ImageExampleGallery catalog={imageCatalog} onSelect={setImageExample} compact />
                  </section>
                )}
                <h3 className="mb-3 text-sm font-semibold text-foreground">
                  {t('expertExampleHeading')}
                </h3>
                <div className="space-y-3">
                  {detail.starterPrompts.map((prompt, index) => (
                    <button
                      type="button"
                      key={prompt.zh}
                      disabled={summoningId !== null}
                      onClick={() => void summonAgent(detail, expertText(prompt, language), index)}
                      className="flex w-full items-center gap-4 rounded-xl border border-border p-4 text-left text-sm leading-6 text-secondary transition-colors hover:border-primary/40 hover:bg-primary/5 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
                    >
                      <span className="flex-1">{expertText(prompt, language)}</span>
                      <ArrowRightIcon className="h-4 w-4 shrink-0 text-muted" />
                    </button>
                  ))}
                </div>
                <p className="mt-4 text-xs leading-5 text-muted">{t('expertDraftHint')}</p>
              </div>
            </div>
            {detailCanScrollDown && (
              <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
                <button
                  type="button"
                  onClick={scrollDetailNext}
                  aria-controls="expert-detail-content"
                  className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface/95 px-3.5 py-1.5 text-xs text-secondary shadow-subtle backdrop-blur-sm transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                >
                  {t('imageCreationScrollDetails')}
                  <ChevronDownIcon aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </Modal>
      )}

      {imageExample && imageCatalog?.enabled && (
        <ImageExampleDialog
          example={imageExample}
          onClose={() => setImageExample(null)}
          onUse={async (prompt, reference) => {
            const before = captureImageCreationDraft();
            const agent = await agentService.addPreset(imageCatalog.expertPresetId);
            if (!agent) throw new Error('Image agent preparation failed');
            const staged = reference
              ? await stageImageCreationReference(reference, agent.workingDirectory)
              : undefined;
            if (
              !mountedRef.current
              || JSON.stringify(captureImageCreationDraft()) !== JSON.stringify(before)
            ) {
              return false;
            }
            onSummon(agent, prompt, staged);
            return true;
          }}
        />
      )}
      {loginPrompt}
    </div>
  );
};

export default ExpertPlazaView;

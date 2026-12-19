import {
  MagnifyingGlassIcon,
  PlusIcon,
  Square3Stack3DIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { AgentSource } from '@shared/agent/constants';
import { ExpertUpgradeStatus, expertReminderRevision } from '@shared/agent/presets';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';

import type { LocalResourceInstance } from '../../../shared/resources/localInstances';
import { agentService } from '../../services/agent';
import { i18nService } from '../../services/i18n';
import { listLocalResources } from '../../services/localResources';
import type { RootState } from '../../store';
import type { Agent } from '../../types/agent';
import { usesManagedPresetAvatar } from '../../utils/agentDisplay';
import { showToast } from '../../utils/localFileActions';
import LocalResourceBadges from '../common/LocalResourceBadges';
import ComposeIcon from '../icons/ComposeIcon';
import SidebarToggleIcon from '../icons/SidebarToggleIcon';
import { MAC_TRAFFIC_LIGHT_INSET_CLASS } from '../window/windowZoom';
import AgentAvatarIcon from './AgentAvatarIcon';
import AgentCreateModal from './AgentCreateModal';

interface AgentsViewProps {
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
  onNewChat?: () => void;
  updateBadge?: React.ReactNode;
  embedded?: boolean;
  createRequestId?: number;
  onConfigureAgent?: (agentId: string) => void;
}

const AgentsView: React.FC<AgentsViewProps> = ({
  isSidebarCollapsed,
  onToggleSidebar,
  onNewChat,
  updateBadge,
  embedded = false,
  createRequestId = 0,
  onConfigureAgent,
}) => {
  const isMac = window.electron.platform === 'darwin';
  const isWindows = window.electron.platform === 'win32';
  const agents = useSelector((state: RootState) => state.agent.agents);
  const currentAgentId = useSelector((state: RootState) => state.agent.currentAgentId);
  const expertRevisions = useSelector((state: RootState) => state.agent.expertRevisions);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    void agentService.loadAgents();
    void agentService.loadExpertCatalog().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (createRequestId > 0) setIsCreateOpen(true);
  }, [createRequestId]);

  const enabledAgents = useMemo(
    () => agents.filter(agent => agent.enabled && agent.id !== 'main'),
    [agents],
  );
  const filteredAgents = useMemo(() => {
    const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return enabledAgents;
    return enabledAgents.filter((agent) => {
      const searchable = [
        agent.name,
        agent.description,
        agent.systemPrompt,
        agent.workingDirectory,
      ].join(' ').toLocaleLowerCase();
      return terms.every(term => searchable.includes(term));
    });
  }, [enabledAgents, query]);
  const presetAgents = filteredAgents.filter(agent => agent.source === AgentSource.Preset);
  const customAgents = filteredAgents.filter(agent => agent.source === AgentSource.Custom);
  const [localAgentInstances, setLocalAgentInstances] = useState<Record<string, LocalResourceInstance>>({});
  const refreshLocalAgentInstances = useCallback(async () => {
    try {
      const items = await listLocalResources('agent');
      setLocalAgentInstances(Object.fromEntries(items.map(item => [item.id, item])));
    } catch {
      // Badge refresh is best-effort; the resource action itself reports failures.
    }
  }, []);
  useEffect(() => {
    let active = true;
    void listLocalResources('agent').then((items) => {
      if (active) {
        setLocalAgentInstances(Object.fromEntries(items.map(item => [item.id, item])));
      }
    }).catch(() => undefined);
    return () => { active = false; };
  }, [refreshLocalAgentInstances]);

  return (
    <div
      data-skin-management-page="true"
      className="flex h-full min-h-0 flex-1 flex-col bg-background"
    >
      {!embedded && (
        <div className="draggable flex h-12 shrink-0 items-center gap-3 border-b border-border px-4">
          {isSidebarCollapsed && !isWindows && (
            <div className={`non-draggable flex items-center gap-1 ${
              isMac ? MAC_TRAFFIC_LIGHT_INSET_CLASS : ''
            }`}>
              <button
                type="button"
                onClick={onToggleSidebar}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-surface-raised"
              >
                <SidebarToggleIcon className="h-4 w-4" isCollapsed />
              </button>
              <button
                type="button"
                onClick={onNewChat}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-surface-raised"
              >
                <ComposeIcon className="h-4 w-4" />
              </button>
              {updateBadge}
            </div>
          )}
          <h1 className="text-lg font-semibold text-foreground">
            {i18nService.t('myAgents')}
          </h1>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
        <div className={`mx-auto w-full ${embedded ? 'max-w-[1166px] px-7 py-6' : 'max-w-[1120px] px-6 py-6'}`}>
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-[23px] font-semibold leading-[1.15] tracking-[-0.035em] text-foreground">
                {i18nService.t('myAgents')}
              </h1>
              <p className="mt-1.5 text-xs leading-[1.55] text-secondary">
                {i18nService.t('agentsSubtitle')}
              </p>
            </div>
            <div className="relative w-[230px] max-w-full">
              <MagnifyingGlassIcon
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              />
              <input
                value={query}
                onChange={event => setQuery(event.target.value)}
                aria-label={i18nService.t('expertSearchInstalled')}
                placeholder={i18nService.t('expertSearchPlaceholder')}
                className="h-9 w-full rounded-[9px] border border-border-input bg-surface pl-9 pr-8 text-sm text-foreground shadow-subtle outline-none transition-colors placeholder:text-muted hover:border-[var(--lobster-control-border-hover)] focus:border-primary focus:ring-[3px] focus:ring-primary/15"
              />
              {query && (
                <button
                  type="button"
                  aria-label={i18nService.t('expertClearSearch')}
                  onClick={() => setQuery('')}
                  className="absolute right-1.5 top-1.5 rounded p-1 text-secondary hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
                >
                  <XMarkIcon className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {enabledAgents.length === 0 ? (
            <div className="rounded-[14px] border border-dashed border-border bg-surface px-6 py-14 text-center">
              <p className="text-sm font-medium text-foreground">
                {i18nService.t('myAgentSidebarNoAgents')}
              </p>
              <p className="mt-2 text-xs text-secondary">
                {i18nService.t('botPlazaDescription')}
              </p>
              <button
                type="button"
                onClick={() => setIsCreateOpen(true)}
                className="mt-4 inline-flex h-8 items-center gap-1.5 rounded-lg bg-action px-3.5 text-xs font-medium text-action-foreground transition-colors hover:bg-action-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
              >
                <PlusIcon className="h-4 w-4" aria-hidden="true" />
                {i18nService.t('createNewAgent')}
              </button>
            </div>
          ) : filteredAgents.length === 0 ? (
            <div className="rounded-[14px] border border-dashed border-border bg-surface px-6 py-14 text-center">
              <MagnifyingGlassIcon className="mx-auto mb-3 h-6 w-6 text-muted" />
              <p className="text-sm text-secondary">{i18nService.t('expertInstalledEmpty')}</p>
              <button
                type="button"
                onClick={() => setQuery('')}
                className="mt-3 text-sm font-medium text-primary-hover hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
              >
                {i18nService.t('expertClearFilters')}
              </button>
            </div>
          ) : (
            <div className="space-y-7">
              {presetAgents.length > 0 && (
                <AgentSection title={i18nService.t('agentPresetSection')}>
                  {presetAgents.map(agent => (
                    <AgentCard
                      key={agent.id}
                      agent={agent}
                      localInstance={localAgentInstances[agent.id] ?? null}
                      isActive={agent.id === currentAgentId}
                      onConfigure={() => onConfigureAgent?.(agent.id)}
                      updateRevision={agent.source === AgentSource.Preset && agent.presetId
                        ? expertReminderRevision(
                          agent.presetRevision,
                          expertRevisions[agent.presetId],
                          agent.dismissedPresetRevision,
                        )
                        : undefined}
                      onUpdated={() => {
                        void refreshLocalAgentInstances();
                      }}
                    />
                  ))}
                </AgentSection>
              )}

              <AgentSection title={i18nService.t('agentCustomSection')}>
                {customAgents.map(agent => (
                  <AgentCard
                    key={agent.id}
                    agent={agent}
                    localInstance={localAgentInstances[agent.id] ?? null}
                    isActive={agent.id === currentAgentId}
                    onConfigure={() => onConfigureAgent?.(agent.id)}
                    onUpdated={() => {
                      void refreshLocalAgentInstances();
                    }}
                  />
                ))}
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(true)}
                  className="flex min-h-[188px] flex-col items-center justify-center gap-2.5 rounded-[14px] border border-dashed border-border bg-surface p-4 text-left transition-colors hover:border-foreground/25 hover:bg-surface-raised/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-[11px] bg-surface-raised">
                    <PlusIcon className="h-[18px] w-[18px] text-secondary" aria-hidden="true" />
                  </span>
                  <span className="text-[13px] font-semibold text-foreground">
                    {i18nService.t('createNewAgent')}
                  </span>
                </button>
              </AgentSection>
            </div>
          )}
        </div>
      </div>

      <AgentCreateModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        source="agents_view"
      />
    </div>
  );
};

const AgentSection: React.FC<{ title: string; children: React.ReactNode }> = ({
  title,
  children,
}) => (
  <section>
    <h2 className="mb-3 text-[11px] font-semibold text-secondary">{title}</h2>
    <div className="grid grid-cols-1 gap-3 min-[900px]:grid-cols-2 min-[1280px]:grid-cols-3">
      {children}
    </div>
  </section>
);

interface AgentCardModel {
  id: string;
  name: string;
  description: string;
  icon: string;
  iconCustomized?: boolean;
  skillIds: string[];
  source: Agent['source'];
  presetId?: string;
}

const AgentCard: React.FC<{
  agent: AgentCardModel;
  localInstance?: LocalResourceInstance | null;
  isActive: boolean;
  updateRevision?: number;
  onConfigure: () => void;
  onUpdated?: () => void;
}> = ({
  agent,
  localInstance,
  isActive,
  updateRevision,
  onConfigure,
  onUpdated,
}) => {
  const skillCount = agent.skillIds.length;
  const isPreset = agent.source === AgentSource.Preset;
  const [updating, setUpdating] = useState(false);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  useEffect(() => {
    setConfirmOverwrite(false);
  }, [updateRevision]);

  const updateAgent = async (overwriteLocalModification = false) => {
    if (updating || !updateRevision) return;
    setUpdating(true);
    try {
      const status = await agentService.upgradePreset(
        agent.id,
        updateRevision,
        overwriteLocalModification,
      );
      if (status === ExpertUpgradeStatus.Updated) {
        setConfirmOverwrite(false);
        showToast(i18nService.t('expertUpdated'));
        onUpdated?.();
      } else if (status === ExpertUpgradeStatus.LocalChanges) {
        setConfirmOverwrite(true);
      } else if (status === ExpertUpgradeStatus.Busy) {
        showToast(i18nService.t('expertUpgradeBusy'));
      } else {
        showToast(i18nService.t('expertUpgradeUnavailable'));
      }
    } catch (error) {
      console.warn('[AgentsView] Failed to update local agent:', error);
      showToast(i18nService.t('expertUpdateFailed'));
    } finally {
      setUpdating(false);
    }
  };
  return (
    <article className={`flex min-h-[188px] min-w-0 flex-col rounded-[14px] border bg-surface p-4 shadow-subtle transition-colors ${
      isActive ? 'border-foreground/20' : 'border-border hover:bg-surface-raised/35'
    }`}>
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] border border-border-subtle bg-surface-raised">
          <AgentAvatarIcon
            value={agent.icon}
            expertFallback={usesManagedPresetAvatar(agent)}
            className="h-6 w-6"
            iconClassName="h-6 w-6"
          />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[13px] font-semibold text-foreground">{agent.name}</h3>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px] text-muted">
            <span>{isPreset
              ? i18nService.t('agentSettingsSourcePresetBadge')
              : i18nService.t('agentSourceCustom')}</span>
          </p>
        </div>
      </div>

      <p className="mt-3 line-clamp-2 min-h-[37px] text-[11.5px] leading-[1.6] text-secondary">
        {agent.description || i18nService.t('agentDescriptionPlaceholder')}
      </p>
      <LocalResourceBadges instance={localInstance} className="mt-2" />
      {confirmOverwrite && (
        <p className="mt-2 text-[10.5px] leading-[1.5] text-secondary">
          {i18nService.t('expertLocalChangesUpdateHint')}
        </p>
      )}

      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <span className="inline-flex h-5 items-center gap-1 rounded-md bg-surface-raised px-1.5 text-[10px] font-medium text-secondary">
          <Square3Stack3DIcon className="h-3 w-3" aria-hidden="true" />
          {i18nService.t('agentCountSkills').replace('{count}', String(skillCount))}
        </span>
        {isActive && (
          <span className="inline-flex h-5 items-center rounded-md bg-primary-muted px-1.5 text-[10px] font-medium text-primary-hover">
            {i18nService.t('coworkCurrentAgent')}
          </span>
        )}
      </div>

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-border-subtle pt-3">
        <span className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-emerald-600 dark:text-emerald-400">
          <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
          {i18nService.t('expertAddedCount')}
        </span>
        <span className="flex min-w-0 items-center justify-end gap-1.5">
          {updateRevision !== undefined && (
            <button
              type="button"
              disabled={updating}
              onClick={() => { void updateAgent(confirmOverwrite); }}
              className="inline-flex h-[30px] items-center justify-center rounded-[8px] bg-action px-2.5 text-[11px] font-semibold text-action-foreground transition-colors hover:bg-action-hover disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              {i18nService.t(updating
                ? 'expertUpdating'
                : confirmOverwrite ? 'expertUpdateOverwriteLocal' : 'expertUpdate')}
            </button>
          )}
          <button
            type="button"
            onClick={onConfigure}
            className="inline-flex h-[30px] items-center justify-center rounded-[8px] border border-border bg-surface px-3 text-[11px] font-semibold text-foreground shadow-subtle transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            {i18nService.t('agentConfigure')}
          </button>
        </span>
      </div>
    </article>
  );
};

export default AgentsView;

import {
  CheckIcon,
  PlusIcon,
  SparklesIcon,
  UsersIcon,
} from '@heroicons/react/24/outline';
import { AgentSource } from '@shared/agent/constants';
import React, { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';

import { i18nService } from '../../services/i18n';
import type { PreparedImageExampleReference } from '../../services/imageCreationDraft';
import type { RootState } from '../../store';
import type { Agent } from '../../types/agent';
import AgentSettingsPanel from '../agent/AgentSettingsPanel';
import AgentsView from '../agent/AgentsView';
import ExpertPlazaView from '../experts/ExpertPlazaView';
import ComposeIcon from '../icons/ComposeIcon';
import SidebarToggleIcon from '../icons/SidebarToggleIcon';
import { MAC_TRAFFIC_LIGHT_INSET_CLASS } from '../window/windowZoom';

const AGENT_TAB = {
  Plaza: 'plaza',
  Mine: 'mine',
} as const;
type AgentTab = typeof AGENT_TAB[keyof typeof AGENT_TAB];

interface BotsViewProps {
  onSummonExpert: (
    agent: Agent,
    prompt: string,
    reference?: PreparedImageExampleReference,
  ) => void;
  initialExpertRequest?: { presetId: string };
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
  onNewChat?: () => void;
  updateBadge?: React.ReactNode;
}

const BotsView: React.FC<BotsViewProps> = ({
  onSummonExpert,
  initialExpertRequest,
  isSidebarCollapsed,
  onToggleSidebar,
  onNewChat,
  updateBadge,
}) => {
  const isMac = window.electron.platform === 'darwin';
  const isWindows = window.electron.platform === 'win32';
  const [activeTab, setActiveTab] = useState<AgentTab>(AGENT_TAB.Plaza);
  const [settingsAgentId, setSettingsAgentId] = useState<string | null>(null);
  const [createRequestId, setCreateRequestId] = useState(0);
  const agents = useSelector((state: RootState) => state.agent.agents);
  const installedCount = useMemo(
    () => agents.filter(agent => (
      agent.enabled
      && agent.id !== 'main'
      && (agent.source === AgentSource.Preset || agent.source === AgentSource.Custom)
    )).length,
    [agents],
  );

  useEffect(() => {
    if (!initialExpertRequest) return;
    setSettingsAgentId(null);
    setActiveTab(AGENT_TAB.Plaza);
  }, [initialExpertRequest]);

  const openCreateAgent = () => {
    setSettingsAgentId(null);
    setActiveTab(AGENT_TAB.Mine);
    setCreateRequestId(current => current + 1);
  };

  if (settingsAgentId) {
    return (
      <AgentSettingsPanel
        agentId={settingsAgentId}
        presentation="page"
        onClose={() => setSettingsAgentId(null)}
        onStartChat={(agent) => onSummonExpert(agent, '')}
        isSidebarCollapsed={isSidebarCollapsed}
        onToggleSidebar={onToggleSidebar}
        onNewChat={onNewChat}
        updateBadge={updateBadge}
      />
    );
  }

  return (
    <div
      data-skin-management-page="true"
      data-bots-view="true"
      className="relative z-10 flex h-full min-w-0 flex-1 flex-col bg-background"
    >
      <div className="draggable flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border px-6 max-sm:gap-2 max-sm:px-3">
        <div className="non-draggable flex min-w-0 items-center gap-3">
          {isSidebarCollapsed && !isWindows && (
            <div className={`flex items-center gap-1 ${isMac ? MAC_TRAFFIC_LIGHT_INSET_CLASS : ''}`}>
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
          <div
            role="tablist"
            aria-label={i18nService.t('bot')}
            className="flex min-w-0 items-center gap-1 max-sm:overflow-x-auto max-sm:whitespace-nowrap"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === AGENT_TAB.Plaza}
              onClick={() => setActiveTab(AGENT_TAB.Plaza)}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[9px] px-3 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 max-sm:px-2.5 ${
                activeTab === AGENT_TAB.Plaza
                  ? 'bg-surface-raised text-foreground'
                  : 'text-secondary hover:bg-surface-raised hover:text-foreground'
              }`}
            >
              <SparklesIcon className="h-4 w-4" aria-hidden="true" />
              {i18nService.t('expertPlaza')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === AGENT_TAB.Mine}
              onClick={() => setActiveTab(AGENT_TAB.Mine)}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[9px] px-3 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 max-sm:px-2.5 ${
                activeTab === AGENT_TAB.Mine
                  ? 'bg-surface-raised text-foreground'
                  : 'text-secondary hover:bg-surface-raised hover:text-foreground'
              }`}
            >
              <UsersIcon className="h-4 w-4" aria-hidden="true" />
              {i18nService.t('myAgents')}
            </button>
          </div>
        </div>

        <div className="non-draggable flex min-w-0 items-center gap-2">
          <span className="hidden items-center gap-1 text-[11px] font-medium text-secondary md:inline-flex">
            <CheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
            {i18nService.t('expertAddedCount')}
            <strong className="font-semibold text-foreground">{installedCount}</strong>
          </span>
          <button
            type="button"
            onClick={openCreateAgent}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[9px] border border-border bg-surface px-3 text-xs font-medium text-foreground shadow-subtle transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 max-sm:px-2.5"
          >
            <PlusIcon className="h-4 w-4" aria-hidden="true" />
            {i18nService.t('createNewAgent')}
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-hidden">
        {activeTab === AGENT_TAB.Plaza ? (
          <ExpertPlazaView
            embedded
            initialRequest={initialExpertRequest}
            isSidebarCollapsed={isSidebarCollapsed}
            onToggleSidebar={onToggleSidebar}
            onNewChat={onNewChat}
            updateBadge={updateBadge}
            onSummon={onSummonExpert}
            onConfigureAgent={setSettingsAgentId}
          />
        ) : (
          <AgentsView
            embedded
            createRequestId={createRequestId}
            onConfigureAgent={setSettingsAgentId}
            isSidebarCollapsed={isSidebarCollapsed}
            onToggleSidebar={onToggleSidebar}
            onNewChat={onNewChat}
            updateBadge={updateBadge}
          />
        )}
      </div>
    </div>
  );
};

export default BotsView;

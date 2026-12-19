import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  EllipsisHorizontalIcon,
  FolderIcon,
  FolderOpenIcon,
  PencilSquareIcon,
  PlusCircleIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { AgentId, AgentSource } from '@shared/agent';
import type { ProjectRecord, ProjectSessionSummary } from '@shared/projects/types';
import {
  normalizeWorkspacePath,
  workspaceNameFromDirectory,
} from '@shared/projects/workspacePath';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { agentService } from '../../services/agent';
import { coworkService } from '../../services/cowork';
import { i18nService } from '../../services/i18n';
import { projectsService } from '../../services/projects';
import { RootState } from '../../store';
import {
  selectCompletedUnreadSessionIds,
  selectCoworkSessions,
  selectCurrentSessionId,
  selectPendingPermissionSessionIds,
} from '../../store/selectors/coworkSelectors';
import { setDraftCollaborationMode } from '../../store/slices/coworkSlice';
import { CoworkCollaborationMode } from '../../types/cowork';
import type { MainView } from '../../types/navigation';
import { getAgentDisplayName, isDefaultAgentId } from '../../utils/agentDisplay';
import { emitErrorToast } from '../../utils/toast';
import AgentCreateModal from '../agent/AgentCreateModal';
import AgentSettingsPanel from '../agent/AgentSettingsPanel';
import Modal from '../common/Modal';
import {
  type CoworkOpenAgentTaskSlotEventDetail,
  type CoworkOpenShareOptionsEventDetail,
  CoworkShortcutDirection,
  type CoworkSwitchAgentEventDetail,
  CoworkUiEvent,
} from '../cowork/constants';
import AgentSidebarFilteredView from './AgentSidebarFilteredView';
import AgentTaskRow from './AgentTaskRow';
import AgentTreeNode, { AgentAvatar } from './AgentTreeNode';
import {
  type AgentSidebarBatchItem,
  createSessionBatchItem,
  createSessionBatchKey,
} from './batchSelection';
import { AgentTaskPinScope, AgentTaskRowVariant } from './constants';
import MyAgentSidebarHeader from './MyAgentSidebarHeader';
import PinnedTasksSection from './PinnedTasksSection';
import {
  applyProjectSessionStatus,
  buildProjectTaskNode as buildProjectTaskNodeFromSession,
  getWorkspaceSessionPreview,
} from './projectTaskNode';
import {
  type AgentSidebarActivityItem,
  isSidebarTaskFilterActive,
  type SidebarTaskFilter,
} from './taskFilter';
import type { AgentSidebarAgentNode, AgentSidebarTaskNode } from './types';
import { toAgentSidebarTaskNode, useAgentSidebarState } from './useAgentSidebarState';
import { useSidebarTaskFilterResults } from './useSidebarTaskFilterResults';

interface MyAgentSidebarTreeProps {
  activeView?: MainView;
  isBatchMode: boolean;
  batchAgentId: string | null;
  deletedSessionIds: string[];
  selectedKeys: Set<string>;
  taskFilter: SidebarTaskFilter;
  onTaskFilterChange: (filter: SidebarTaskFilter) => void;
  onClearTaskFilter: () => void;
  onShowCowork: () => void;
  onOpenTaskSearch?: () => void;
  onStartProjectTask?: (project: ProjectRecord) => void;
  onOpenProjectTask?: (
    sessionId: string,
    project: ProjectRecord | null,
  ) => Promise<boolean | void> | boolean | void;
  onProjectUpdated?: (project: ProjectRecord) => void;
  onProjectDeleted?: (projectId: string) => void;
  onTaskSelected?: (params: {
    agentType: 'main' | 'custom';
    isCurrentSession: boolean;
    taskStatus: string;
  }) => void;
  onSidebarAction?: (actionType: string, params?: {
    agentType?: 'main' | 'custom';
    hasActiveSubagent?: boolean;
    isCurrentSession?: boolean;
    isCurrentSubagent?: boolean;
    isExpanded?: boolean;
    isPinned?: boolean;
    result?: 'success' | 'failed';
    subagentStatus?: string;
    targetPinned?: boolean;
    taskStatus?: string;
    visibleTaskCount?: number;
  }) => void;
  onToggleSelection: (selectionKey: string, agentId: string) => void;
  onEnterBatchMode: (sessionId: string, agentId: string) => void;
  onBatchSelectableItemsChange: (items: AgentSidebarBatchItem[]) => void;
}

const logTaskNavigationIssue = (
  level: 'warn' | 'error',
  message: string,
  error?: unknown,
): void => {
  if (level === 'error') {
    console.error(`[AgentSidebar] ${message}`, error);
  } else {
    console.warn(`[AgentSidebar] ${message}`);
  }
  const persistedMessage = error === undefined
    ? message
    : `${message} error=${error instanceof Error ? error.message : String(error)}`;
  try {
    window.electron?.log?.fromRenderer?.(level, 'AgentSidebar', persistedMessage);
  } catch {
    // Best-effort renderer diagnostics only.
  }
};

const SortableAgentNode: React.FC<{
  agent: AgentSidebarAgentNode;
  disabled: boolean;
  children: React.ReactNode;
}> = ({ agent, disabled, children }) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: agent.id, disabled });
  const verticalTransform = transform
    ? `translate3d(0, ${Math.round(transform.y)}px, 0)`
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: verticalTransform,
        transition,
      }}
      className={`${disabled ? '' : 'cursor-grab active:cursor-grabbing'} ${isDragging ? 'relative z-50 opacity-80' : ''}`}
      {...(disabled ? {} : attributes)}
      {...listeners}
    >
      {children}
    </div>
  );
};

const MyAgentSidebarTree: React.FC<MyAgentSidebarTreeProps> = ({
  activeView,
  isBatchMode,
  batchAgentId,
  deletedSessionIds,
  selectedKeys,
  taskFilter,
  onTaskFilterChange,
  onClearTaskFilter,
  onShowCowork,
  onOpenTaskSearch,
  onStartProjectTask,
  onOpenProjectTask,
  onProjectUpdated,
  onProjectDeleted,
  onTaskSelected,
  onSidebarAction,
  onToggleSelection,
  onEnterBatchMode,
  onBatchSelectableItemsChange,
}) => {
  const hasInstalledExperts = useSelector((state: RootState) => state.agent.agents.some(agent => agent.source === AgentSource.Preset));
  const currentAgentId = useSelector((state: RootState) => state.agent.currentAgentId);
  const dispatch = useDispatch();
  const currentSessionId = useSelector(selectCurrentSessionId);
  const liveSessions = useSelector(selectCoworkSessions);
  const liveSessionsById = useMemo(
    () => new Map(liveSessions.map(session => [session.id, session])),
    [liveSessions],
  );
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createAgentSource, setCreateAgentSource] = useState<'home_agent_sidebar' | 'home_agent_sidebar_empty'>(
    'home_agent_sidebar',
  );
  const [settingsAgentId, setSettingsAgentId] = useState<string | null>(null);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [expandedProjectIds, setExpandedProjectIds] = useState<Set<string>>(new Set());
  const [expandedProjectSessionIds, setExpandedProjectSessionIds] = useState<Set<string>>(
    new Set(),
  );
  const [projectSessions, setProjectSessions] = useState<Record<string, ProjectSessionSummary[]>>({});
  const [loadingProjectIds, setLoadingProjectIds] = useState<Set<string>>(new Set());
  const [projectActionMenuId, setProjectActionMenuId] = useState<string | null>(null);
  const [projectDialog, setProjectDialog] = useState<{
    mode: 'rename' | 'delete';
    project?: ProjectRecord;
  } | null>(null);
  const [projectName, setProjectName] = useState('');
  const [projectDialogBusy, setProjectDialogBusy] = useState(false);
  const [projectRefreshTick, setProjectRefreshTick] = useState(0);
  const expandedProjectIdsRef = useRef(expandedProjectIds);
  expandedProjectIdsRef.current = expandedProjectIds;
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const {
    agentNodes,
    pinnedTaskItems,
    isPinnedSectionCollapsed,
    pinnedTaskSortMode,
    taskStatusCounts,
    patchTaskPreview,
    removeTaskPreview,
    removeTaskPreviews,
    reorderPinnedTasks,
    removeAgentTaskPreviews,
    retryLoadTasks,
    loadMoreTasks,
    expandAgent,
    collapseAgent,
    expandTasks,
    collapseTasks,
    toggleAgentExpanded,
    togglePinnedSectionCollapsed,
    expandPinnedSection,
    setPinnedTaskSortMode,
  } = useAgentSidebarState();
  const isTaskFilterActive = isSidebarTaskFilterActive(taskFilter);
  const filterResults = useSidebarTaskFilterResults(taskFilter);
  const completedUnreadSessionIds = useSelector(selectCompletedUnreadSessionIds);
  const pendingPermissionSessionIds = useSelector(selectPendingPermissionSessionIds);
  const filteredItems = useMemo<AgentSidebarActivityItem[]>(() => {
    if (!isTaskFilterActive) return [];
    const agentById = new Map(agentNodes.map(agent => [agent.id, agent]));
    const deletedIds = new Set(deletedSessionIds);
    const completedUnreadSet = new Set(completedUnreadSessionIds);
    const pendingPermissionSet = new Set(pendingPermissionSessionIds);
    return filterResults.sessions.flatMap((session) => {
      if (deletedIds.has(session.id)) return [];
      const task = toAgentSidebarTaskNode(
        session,
        currentSessionId,
        completedUnreadSet,
        pendingPermissionSet,
      );
      // Tasks of disabled or removed agents have no row in the sidebar either.
      const agent = agentById.get(task.agentId);
      return agent ? [{ agent, task }] : [];
    });
  }, [
    agentNodes,
    completedUnreadSessionIds,
    currentSessionId,
    deletedSessionIds,
    filterResults.sessions,
    isTaskFilterActive,
    pendingPermissionSessionIds,
  ]);
  const recentTasks = useMemo(() => {
    const deletedIds = new Set(deletedSessionIds);
    return agentNodes
      .flatMap(agent => agent.tasks)
      .filter(task => !deletedIds.has(task.id) && !task.pinned)
      .sort((left, right) => (
        (right.updatedAt || right.createdAt) - (left.updatedAt || left.createdAt)
      ))
      .slice(0, 5);
  }, [agentNodes, deletedSessionIds]);
  const totalTaskCount = useMemo(() => {
    const deletedIds = new Set(deletedSessionIds);
    return agentNodes
      .flatMap(agent => agent.tasks)
      .filter(task => !deletedIds.has(task.id)).length;
  }, [agentNodes, deletedSessionIds]);

  const getAgentType = useCallback((agentId: string): 'main' | 'custom' => (
    isDefaultAgentId(agentId) ? 'main' : 'custom'
  ), []);

  const getTaskActionParams = useCallback((task: AgentSidebarTaskNode, hasActiveSubagent?: boolean) => ({
    agentType: getAgentType(task.agentId),
    hasActiveSubagent,
    isCurrentSession: task.id === currentSessionId,
    isPinned: task.pinned,
    taskStatus: task.status,
  }), [currentSessionId, getAgentType]);

  useEffect(() => {
    void agentService.loadAgents();
  }, []);

  useEffect(() => {
    let active = true;
    const loadProjects = () => {
      void projectsService.list().then((result) => {
        if (active && result.success) setProjects(result.projects);
      }).catch((error) => {
        console.warn('[AgentSidebar] failed to load projects:', error);
      });
    };
    loadProjects();
    window.addEventListener('focus', loadProjects);
    return () => {
      active = false;
      window.removeEventListener('focus', loadProjects);
    };
  }, [activeView]);

  useEffect(() => {
    if (!hasInstalledExperts) return undefined;
    // ExpertStore coalesces requests and caches results across focus changes.
    const refresh = () => { void agentService.loadExpertCatalog().catch(() => {}); };
    refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [hasInstalledExperts]);

  const loadProjectSessions = useCallback(async (projectId: string) => {
    setLoadingProjectIds(current => new Set(current).add(projectId));
    try {
      const result = await projectsService.listSessions(projectId);
      if (!result.success) return null;
      setProjectSessions(current => ({ ...current, [projectId]: result.sessions }));
      return result.sessions;
    } catch (error) {
      console.warn('[AgentSidebar] failed to load workspace tasks:', error);
      return null;
    } finally {
      setLoadingProjectIds((current) => {
        const next = new Set(current);
        next.delete(projectId);
        return next;
      });
    }
  }, []);

  const locateProjectForSession = useCallback(async (sessionId: string) => {
    try {
      const result = await projectsService.findBySession(sessionId);
      if (!result.success || !result.project) return null;
      const project = result.project;
      setExpandedProjectIds(current => new Set(current).add(project.id));
      await loadProjectSessions(project.id);
      return project;
    } catch (error) {
      console.warn('[AgentSidebar] failed to locate workspace for session:', error);
      return null;
    }
  }, [loadProjectSessions]);

  useEffect(() => {
    if (!currentSessionId) return undefined;
    let active = true;
    void locateProjectForSession(currentSessionId).then((project) => {
      if (!active || !project) return;
      setProjects(current => (
        current.some(item => item.id === project.id) ? current : [project, ...current]
      ));
    });
    return () => {
      active = false;
    };
  }, [currentSessionId, locateProjectForSession]);

  useEffect(() => {
    const unsubscribe = window.electron?.cowork?.onStreamSessionStatus?.(({ sessionId, status }) => {
      setProjectSessions(current => applyProjectSessionStatus(current, sessionId, status));
    });
    return () => unsubscribe?.();
  }, []);

  useEffect(() => {
    let debouncedTimer: number | null = null;
    const unsubscribe = window.electron?.cowork?.onSessionsChanged?.(() => {
      if (debouncedTimer !== null) {
        window.clearTimeout(debouncedTimer);
      }
      debouncedTimer = window.setTimeout(() => {
        debouncedTimer = null;
        setProjectRefreshTick(tick => tick + 1);
      }, 250);
    });
    return () => {
      if (debouncedTimer !== null) {
        window.clearTimeout(debouncedTimer);
      }
      unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    if (projectRefreshTick === 0) return;
    let active = true;
    void projectsService.list().then((result) => {
      if (active && result.success) setProjects(result.projects);
    }).catch(() => {});
    for (const projectId of expandedProjectIdsRef.current) {
      void loadProjectSessions(projectId);
    }
    return () => {
      active = false;
    };
  }, [loadProjectSessions, projectRefreshTick]);

  useEffect(() => {
    if (!currentSessionId) return undefined;
    const frame = window.requestAnimationFrame(() => {
      const row = Array.from(
        document.querySelectorAll<HTMLElement>('[data-project-session-id]'),
      ).find(element => element.dataset.projectSessionId === currentSessionId);
      row?.scrollIntoView({ block: 'nearest' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [currentSessionId, expandedProjectIds, projectSessions]);

  const handleSelectTask = useCallback(async (task: AgentSidebarTaskNode) => {
    onTaskSelected?.({
      agentType: isDefaultAgentId(task.agentId) ? 'main' : 'custom',
      isCurrentSession: task.id === currentSessionId,
      taskStatus: task.status,
    });
    try {
      if (task.agentId !== currentAgentId) {
        agentService.switchAgent(task.agentId, { targetSessionId: task.id });
        await coworkService.loadSessions(task.agentId);
      }
      const owningProject = onOpenProjectTask
        ? await locateProjectForSession(task.id)
        : null;
      onShowCowork();
      // Clear subagent detail view so the main session detail is shown
      window.dispatchEvent(new CustomEvent(CoworkUiEvent.SelectSubagent, { detail: null }));
      if (onOpenProjectTask) {
        const opened = await onOpenProjectTask(task.id, owningProject);
        if (opened === false) {
          logTaskNavigationIssue(
            'warn',
            `failed to open task session ${task.id} for agent ${task.agentId}.`,
          );
          return false;
        }
        return true;
      }
      const session = await coworkService.loadSession(task.id);
      if (!session) {
        logTaskNavigationIssue(
          'warn',
          `failed to open task session ${task.id} for agent ${task.agentId}.`,
        );
        emitErrorToast(i18nService.t('sidebarTaskOpenFailed'));
      }
      return Boolean(session);
    } catch (error) {
      logTaskNavigationIssue(
        'error',
        `task navigation rejected for session ${task.id} and agent ${task.agentId}.`,
        error,
      );
      emitErrorToast(i18nService.t('sidebarTaskOpenFailed'));
      return false;
    } finally {
      coworkService.finishSessionNavigation(task.id);
    }
  }, [
    currentAgentId,
    currentSessionId,
    locateProjectForSession,
    onOpenProjectTask,
    onShowCowork,
    onTaskSelected,
  ]);

  useEffect(() => {
    const handleSwitchAgent = (event: Event) => {
      const detail = (event as CustomEvent<CoworkSwitchAgentEventDetail>).detail;
      const direction = detail?.direction;
      if (!direction || agentNodes.length === 0) return;

      const currentIndex = agentNodes.findIndex((agent) => agent.id === currentAgentId);
      const fallbackIndex = direction === CoworkShortcutDirection.Next ? 0 : agentNodes.length - 1;
      const nextIndex = currentIndex < 0
        ? fallbackIndex
        : direction === CoworkShortcutDirection.Next
          ? (currentIndex + 1) % agentNodes.length
          : (currentIndex - 1 + agentNodes.length) % agentNodes.length;
      const targetAgent = agentNodes[nextIndex];
      if (!targetAgent) return;

      void (async () => {
        if (targetAgent.id !== currentAgentId) {
          agentService.switchAgent(targetAgent.id);
          await coworkService.loadSessions(targetAgent.id);
        }
        expandAgent(targetAgent.id);
        onShowCowork();
        window.dispatchEvent(new CustomEvent(CoworkUiEvent.SelectSubagent, { detail: null }));
      })();
    };

    const handleShowCurrentAgentTasks = () => {
      // Equivalent to clicking the agent title while collapsed: reveal the preview task list only.
      expandAgent(currentAgentId);
      onShowCowork();
    };

    const handleCollapseCurrentAgentTasks = () => {
      // Fold every expansion under the agent: the "show more" state and the agent node itself.
      collapseTasks(currentAgentId);
      collapseAgent(currentAgentId);
      onShowCowork();
    };

    const handleOpenAgentTaskSlot = (event: Event) => {
      const slot = (event as CustomEvent<CoworkOpenAgentTaskSlotEventDetail>).detail?.slot;
      if (!Number.isInteger(slot) || slot < 1) return;

      void (async () => {
        expandAgent(currentAgentId);
        void expandTasks(currentAgentId);
        const result = await coworkService.listSessionsForAgentPreview(currentAgentId, slot, 0);
        const session = result.sessions?.[slot - 1];
        if (!result.success || !session) {
          emitErrorToast(
            i18nService.t('shortcutAgentTaskSlotUnavailable').replace('{slot}', String(slot)),
          );
          return;
        }

        const agentId = session.agentId?.trim() || AgentId.Main;
        try {
          if (agentId !== currentAgentId) {
            agentService.switchAgent(agentId, { targetSessionId: session.id });
            await coworkService.loadSessions(agentId);
          }
          onShowCowork();
          window.dispatchEvent(new CustomEvent(CoworkUiEvent.SelectSubagent, { detail: null }));
          await coworkService.loadSession(session.id);
        } finally {
          coworkService.finishSessionNavigation(session.id);
        }
      })();
    };

    window.addEventListener(CoworkUiEvent.ShortcutSwitchAgent, handleSwitchAgent);
    window.addEventListener(CoworkUiEvent.ShortcutShowCurrentAgentTasks, handleShowCurrentAgentTasks);
    window.addEventListener(CoworkUiEvent.ShortcutCollapseCurrentAgentTasks, handleCollapseCurrentAgentTasks);
    window.addEventListener(CoworkUiEvent.ShortcutOpenAgentTaskSlot, handleOpenAgentTaskSlot);
    return () => {
      window.removeEventListener(CoworkUiEvent.ShortcutSwitchAgent, handleSwitchAgent);
      window.removeEventListener(CoworkUiEvent.ShortcutShowCurrentAgentTasks, handleShowCurrentAgentTasks);
      window.removeEventListener(CoworkUiEvent.ShortcutCollapseCurrentAgentTasks, handleCollapseCurrentAgentTasks);
      window.removeEventListener(CoworkUiEvent.ShortcutOpenAgentTaskSlot, handleOpenAgentTaskSlot);
    };
  }, [agentNodes, collapseAgent, collapseTasks, currentAgentId, expandAgent, expandTasks, onShowCowork]);

  const handleDeleteTask = async (task: AgentSidebarTaskNode) => {
    const result = await coworkService.deleteSessionWithResult(task.id);
    onSidebarAction?.(result.success ? 'task_delete_success' : 'task_delete_failed', {
      ...getTaskActionParams(task),
      result: result.success ? 'success' : 'failed',
    });
    if (!result.success) throw new Error(result.error || i18nService.t('deleteTaskFailed'));
    removeTaskPreview(task.id);
  };

  const handleToggleTaskPin = async (task: AgentSidebarTaskNode, pinned: boolean) => {
    const result = await coworkService.setSessionPinned(task.id, pinned);
    onSidebarAction?.('task_pin_toggle', {
      ...getTaskActionParams(task),
      result: result.success ? 'success' : 'failed',
      targetPinned: pinned,
    });
    if (result.success) {
      patchTaskPreview(
        task.id,
        { pinned, pinOrder: result.pinOrder },
        { preserveUpdatedAt: true, fallbackTask: task },
      );
      if (pinned) {
        expandPinnedSection();
      }
    } else {
      emitErrorToast(i18nService.t('myAgentSidebarPinnedUpdateFailed'));
    }
  };

  const handleReorderPinnedTasks = useCallback(async (orderedSessionIds: string[]) => {
    const updated = await reorderPinnedTasks(orderedSessionIds);
    onSidebarAction?.('task_pin_reorder', {
      result: updated ? 'success' : 'failed',
      visibleTaskCount: orderedSessionIds.length,
    });
    if (!updated) {
      emitErrorToast(i18nService.t('myAgentSidebarPinnedReorderFailed'));
    }
  }, [onSidebarAction, reorderPinnedTasks]);

  const handleRenameTask = async (task: AgentSidebarTaskNode, title: string) => {
    const renamed = await coworkService.renameSession(task.id, title);
    onSidebarAction?.('task_rename_submit', {
      ...getTaskActionParams(task),
      result: renamed ? 'success' : 'failed',
    });
    if (renamed) {
      patchTaskPreview(task.id, { title }, { preserveUpdatedAt: true });
    }
  };

  const handleShareTask = async (task: AgentSidebarTaskNode) => {
    onSidebarAction?.('task_share_open', getTaskActionParams(task));
    const opened = await handleSelectTask(task);
    if (!opened) return;

    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent<CoworkOpenShareOptionsEventDetail>(
        CoworkUiEvent.OpenShareOptions,
        { detail: { sessionId: task.id } },
      ));
    }, 0);
  };

  const handleEnterBatchMode = (task: AgentSidebarTaskNode) => {
    if (task.agentId !== currentAgentId) {
      agentService.switchAgent(task.agentId);
      void coworkService.loadSessions(task.agentId);
    }
    onEnterBatchMode(task.id, task.agentId);
  };

  const handleCreateTask = async (agent: AgentSidebarAgentNode) => {
    onSidebarAction?.('agent_create_task', {
      agentType: getAgentType(agent.id),
      isExpanded: agent.isExpanded,
      isPinned: agent.pinned,
    });
    if (agent.id !== currentAgentId) {
      agentService.switchAgent(agent.id);
      await coworkService.loadSessions(agent.id);
    }
    coworkService.clearSession({ restoreAgentSkills: true });
    dispatch(setDraftCollaborationMode({
      draftKey: '__home__',
      mode: CoworkCollaborationMode.Default,
    }));
    onShowCowork();
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent(CoworkUiEvent.FocusInput, {
        detail: { clear: false, resetCollaborationMode: true },
      }));
    }, 0);
  };

  const handleDeleteAgent = async (agent: AgentSidebarAgentNode) => {
    if (isDefaultAgentId(agent.id)) return;
    const deleted = await agentService.deleteAgent(agent.id);
    onSidebarAction?.(deleted ? 'agent_delete_success' : 'agent_delete_failed', {
      agentType: getAgentType(agent.id),
      isPinned: agent.pinned,
      result: deleted ? 'success' : 'failed',
    });
    if (deleted) {
      removeAgentTaskPreviews(agent.id);
    }
    if (deleted && settingsAgentId === agent.id) {
      setSettingsAgentId(null);
    }
    if (!deleted) {
      emitErrorToast(i18nService.t('agentDeleteFailed'));
    }
  };

  const handleToggleAgentPin = async (agent: AgentSidebarAgentNode, pinned: boolean) => {
    const updated = await agentService.updateAgent(agent.id, { pinned });
    onSidebarAction?.('agent_pin_toggle', {
      agentType: getAgentType(agent.id),
      isPinned: agent.pinned,
      result: updated ? 'success' : 'failed',
      targetPinned: pinned,
    });
    if (!updated) {
      emitErrorToast(i18nService.t('agentPinFailed'));
    }
  };

  const toggleProject = useCallback(async (projectId: string) => {
    const willExpand = !expandedProjectIds.has(projectId);
    setExpandedProjectIds(current => {
      const next = new Set(current);
      if (willExpand) next.add(projectId);
      else next.delete(projectId);
      return next;
    });
    if (!willExpand) {
      setExpandedProjectSessionIds(current => {
        if (!current.has(projectId)) return current;
        const next = new Set(current);
        next.delete(projectId);
        return next;
      });
    }
    if (!willExpand) return;
    await loadProjectSessions(projectId);
  }, [expandedProjectIds, loadProjectSessions]);

  const openProjectTask = useCallback(async (sessionId: string, project: ProjectRecord) => {
    const targetAgentId = liveSessionsById.get(sessionId)?.agentId?.trim();
    if (targetAgentId && targetAgentId !== currentAgentId) {
      agentService.switchAgent(targetAgentId, { targetSessionId: sessionId });
      await coworkService.loadSessions(targetAgentId);
    }
    if (onOpenProjectTask) {
      await onOpenProjectTask(sessionId, project);
      return true;
    }
    onShowCowork();
    window.dispatchEvent(new CustomEvent(CoworkUiEvent.SelectSubagent, { detail: null }));
    return Boolean(await coworkService.loadSession(sessionId));
  }, [currentAgentId, liveSessionsById, onOpenProjectTask, onShowCowork]);

  const buildProjectTaskNode = useCallback((
    session: ProjectSessionSummary,
    project: ProjectRecord,
  ): AgentSidebarTaskNode => buildProjectTaskNodeFromSession(
    session,
    liveSessionsById.get(session.id),
    project,
    currentAgentId,
    currentSessionId,
    new Set(completedUnreadSessionIds),
    new Set(pendingPermissionSessionIds),
  ), [
    completedUnreadSessionIds,
    currentAgentId,
    currentSessionId,
    liveSessionsById,
    pendingPermissionSessionIds,
  ]);

  const handleToggleProjectTaskPin = useCallback(async (
    projectId: string,
    task: AgentSidebarTaskNode,
    pinned: boolean,
  ) => {
    const result = await projectsService.setSessionPinned(projectId, task.id, pinned);
    if (!result.success) return;
    setProjectSessions(current => Object.fromEntries(
      Object.entries(current).map(([id, sessions]) => [
        id,
        sessions.map(session => (
          session.id === task.id
            ? {
              ...session,
              projectPinned: pinned,
              projectPinOrder: result.pinOrder ?? null,
            }
            : session
        )),
      ]),
    ));
  }, []);

  const handleRenameProjectTask = useCallback(async (
    task: AgentSidebarTaskNode,
    title: string,
  ) => {
    const renamed = await coworkService.renameSession(task.id, title);
    if (!renamed) return;
    setProjectSessions(current => Object.fromEntries(
      Object.entries(current).map(([projectId, sessions]) => [
        projectId,
        sessions.map(session => (
          session.id === task.id ? { ...session, title } : session
        )),
      ]),
    ));
  }, []);

  const handleDeleteProjectTask = useCallback(async (task: AgentSidebarTaskNode) => {
    const result = await coworkService.deleteSessionWithResult(task.id);
    if (!result.success) {
      throw new Error(result.error || i18nService.t('deleteTaskFailed'));
    }
    setProjectSessions(current => Object.fromEntries(
      Object.entries(current).map(([projectId, sessions]) => [
        projectId,
        sessions.filter(session => session.id !== task.id),
      ]),
    ));
  }, []);

  const handleShareProjectTask = useCallback(async (
    task: AgentSidebarTaskNode,
    project: ProjectRecord,
  ) => {
    await openProjectTask(task.id, project);
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent<CoworkOpenShareOptionsEventDetail>(
        CoworkUiEvent.OpenShareOptions,
        { detail: { sessionId: task.id } },
      ));
    }, 0);
  }, [openProjectTask]);

  const handleAddWorkspace = useCallback(async () => {
    if (projectDialogBusy) return;
    setProjectActionMenuId(null);
    setProjectDialogBusy(true);
    try {
      const selection = await window.electron?.dialog?.selectDirectory();
      if (!selection?.success) {
        throw new Error('directory selection failed');
      }
      const selectedPath = selection.path?.trim();
      if (!selectedPath) return;

      const normalizedPath = normalizeWorkspacePath(selectedPath);
      const existing = projects.find(project => (
        Boolean(project.workingDirectory)
        && normalizeWorkspacePath(project.workingDirectory) === normalizedPath
      ));
      if (existing) {
        setExpandedProjectIds(current => new Set(current).add(existing.id));
        await loadProjectSessions(existing.id);
        onStartProjectTask?.(existing);
        return;
      }

      const result = await projectsService.create({
        name: workspaceNameFromDirectory(selectedPath) || selectedPath,
        description: '',
        instructions: '',
        workingDirectory: selectedPath,
      });
      if (!result.success || !result.project) throw new Error(result.error);
      const project = result.project;
      setProjects(current => [project, ...current]);
      setExpandedProjectIds(current => new Set(current).add(project.id));
      setProjectSessions(current => ({ ...current, [project.id]: [] }));
      onStartProjectTask?.(project);
    } catch (error) {
      console.warn('[AgentSidebar] failed to add workspace:', error);
      emitErrorToast(i18nService.t('sidebarWorkspaceAddFailed'));
    } finally {
      setProjectDialogBusy(false);
    }
  }, [loadProjectSessions, onStartProjectTask, projectDialogBusy, projects]);

  const openRenameProjectDialog = useCallback((project: ProjectRecord) => {
    setProjectName(project.name);
    setProjectDialog({ mode: 'rename', project });
    setProjectActionMenuId(null);
  }, []);

  const openDeleteProjectDialog = useCallback((project: ProjectRecord) => {
    setProjectDialog({ mode: 'delete', project });
    setProjectActionMenuId(null);
  }, []);

  const openProjectFolder = useCallback(async (project: ProjectRecord) => {
    const directory = project.workingDirectory.trim();
    if (!directory) return;
    setProjectActionMenuId(null);
    try {
      const result = await window.electron?.shell?.openPath(directory);
      if (result && !result.success && result.error) {
        emitErrorToast(result.error);
      }
    } catch (error) {
      console.warn('[AgentSidebar] failed to open workspace folder:', error);
    }
  }, []);

  const closeProjectDialog = useCallback(() => {
    if (projectDialogBusy) return;
    setProjectDialog(null);
    setProjectName('');
  }, [projectDialogBusy]);

  const submitProjectDialog = useCallback(async () => {
    if (!projectDialog || projectDialogBusy) return;
    if (projectDialog.mode !== 'delete' && !projectName.trim()) return;

    setProjectDialogBusy(true);
    try {
      if (projectDialog.mode === 'rename' && projectDialog.project) {
        const project = projectDialog.project;
        const result = await projectsService.update(project.id, {
          name: projectName,
          description: project.description,
          instructions: project.instructions,
          workingDirectory: project.workingDirectory,
        });
        if (!result.success || !result.project) throw new Error(result.error);
        const updated = result.project;
        setProjects(current => current.map(item => (item.id === updated.id ? updated : item)));
        onProjectUpdated?.(updated);
      } else if (projectDialog.mode === 'delete' && projectDialog.project) {
        const result = await projectsService.delete(projectDialog.project.id);
        if (!result.success) throw new Error(result.error);
        const deletedId = projectDialog.project.id;
        setProjects(current => current.filter(item => item.id !== deletedId));
        setExpandedProjectIds(current => {
          const next = new Set(current);
          next.delete(deletedId);
          return next;
        });
        setProjectSessions(current => {
          const next = { ...current };
          delete next[deletedId];
          return next;
        });
        onProjectDeleted?.(deletedId);
      }
      setProjectDialog(null);
      setProjectName('');
    } catch (error) {
      console.warn('[AgentSidebar] failed to update workspace:', error);
      emitErrorToast(
        i18nService.t(
          projectDialog.mode === 'delete'
            ? 'sidebarGroupDeleteFailed'
            : 'sidebarGroupSaveFailed',
        ),
      );
    } finally {
      setProjectDialogBusy(false);
    }
  }, [
    onProjectDeleted,
    onProjectUpdated,
    projectDialog,
    projectDialogBusy,
    projectName,
  ]);

  const pinnedAgentNodes = agentNodes.filter((agent) => agent.pinned);
  const projectAgentNodes = agentNodes.filter((agent) => !agent.pinned);
  const hasPinnedAgents = pinnedAgentNodes.length > 0;

  const handleReorderAgents = useCallback(async (
    activeId: string,
    overId: string,
    groupAgents: AgentSidebarAgentNode[],
  ) => {
    const oldIndex = groupAgents.findIndex((agent) => agent.id === activeId);
    const newIndex = groupAgents.findIndex((agent) => agent.id === overId);
    if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return;

    const reorderedGroupIds = arrayMove(groupAgents.map((agent) => agent.id), oldIndex, newIndex);
    const pinnedIds = groupAgents[0]?.pinned
      ? reorderedGroupIds
      : pinnedAgentNodes.map((agent) => agent.id);
    const projectIds = groupAgents[0]?.pinned
      ? projectAgentNodes.map((agent) => agent.id)
      : reorderedGroupIds;
    const updated = await agentService.reorderAgents([...pinnedIds, ...projectIds]);
    if (!updated) {
      emitErrorToast(i18nService.t('agentReorderFailed'));
    }
  }, [pinnedAgentNodes, projectAgentNodes]);

  const renderAgentNode = (agent: AgentSidebarAgentNode) => (
    <SortableAgentNode
      key={agent.id}
      agent={agent}
      disabled={agent.isExpanded || isBatchMode}
    >
      <AgentTreeNode
        agent={agent}
        isCurrentAgent={agent.id === currentAgentId}
        isBatchMode={isBatchMode}
        batchAgentId={batchAgentId}
        selectedKeys={selectedKeys}
        showBatchOption
        onToggleExpanded={toggleAgentExpanded}
        onEditAgent={(agent) => {
          onSidebarAction?.('agent_edit', {
            agentType: getAgentType(agent.id),
            isExpanded: agent.isExpanded,
            isPinned: agent.pinned,
          });
          setSettingsAgentId(agent.id);
        }}
        onCreateTask={(agent) => void handleCreateTask(agent)}
        onDeleteAgent={handleDeleteAgent}
        onToggleAgentPin={handleToggleAgentPin}
        onRetryLoadTasks={(agentId) => {
          const targetAgent = agentNodes.find((item) => item.id === agentId);
          onSidebarAction?.('task_list_retry_load', {
            agentType: getAgentType(agentId),
            visibleTaskCount: targetAgent?.tasks.length,
          });
          void retryLoadTasks(agentId);
        }}
        onLoadMoreTasks={(agentId) => {
          const targetAgent = agentNodes.find((item) => item.id === agentId);
          onSidebarAction?.('task_list_expand_more', {
            agentType: getAgentType(agentId),
            visibleTaskCount: targetAgent?.tasks.length,
          });
          void loadMoreTasks(agentId);
        }}
        onCollapseTasks={(agentId) => {
          const targetAgent = agentNodes.find((item) => item.id === agentId);
          onSidebarAction?.('task_list_collapse', {
            agentType: getAgentType(agentId),
            visibleTaskCount: targetAgent?.tasks.length,
          });
          collapseTasks(agentId);
        }}
        onSelectTask={(task) => void handleSelectTask(task)}
        onDeleteTask={handleDeleteTask}
        onShareTask={handleShareTask}
        onToggleTaskPin={handleToggleTaskPin}
        onRenameTask={handleRenameTask}
        onToggleSelection={onToggleSelection}
        onEnterBatchMode={handleEnterBatchMode}
        onSidebarAction={onSidebarAction}
        getTaskActionParams={getTaskActionParams}
      />
    </SortableAgentNode>
  );

  const renderPinnedTask = (item: AgentSidebarActivityItem) => {
    const { agent, task } = item;
    const agentName = getAgentDisplayName(agent);

    return (
      <AgentTaskRow
        key={`pinned:${task.id}`}
        task={task}
        variant={AgentTaskRowVariant.Pinned}
        isBatchMode={false}
        isSelected={false}
        hoverMeta={{
          agentName,
          agentIcon: <AgentAvatar agent={agent} className="h-3.5 w-3.5" />,
          agentWorkingDirectory: agent.workingDirectory,
        }}
        isSelectionDisabled={isBatchMode}
        showBatchOption={false}
        onSelect={() => void handleSelectTask(task)}
        onDelete={() => handleDeleteTask(task)}
        onShare={() => handleShareTask(task)}
        onTogglePin={(pinned) => handleToggleTaskPin(task, pinned)}
        onRename={(title) => handleRenameTask(task, title)}
        onToggleSelection={() => onToggleSelection(createSessionBatchKey(task.id), task.agentId)}
        onEnterBatchMode={() => handleEnterBatchMode(task)}
        onSidebarAction={onSidebarAction}
        analyticsParams={getTaskActionParams(task)}
      />
    );
  };

  const renderActivityTask = (item: AgentSidebarActivityItem) => {
    const { agent, task } = item;
    const agentName = getAgentDisplayName(agent);
    const isBatchAgent = isBatchMode && batchAgentId === agent.id;
    const isOutsideBatchAgent = isBatchMode && batchAgentId !== null && batchAgentId !== agent.id;

    return (
      <AgentTaskRow
        key={task.id}
        task={task}
        variant={AgentTaskRowVariant.Activity}
        isBatchMode={isBatchAgent}
        isSelected={selectedKeys.has(createSessionBatchKey(task.id))}
        contextLabel={agentName}
        contextIcon={<AgentAvatar agent={agent} className="h-3.5 w-3.5" />}
        hoverMeta={{
          agentName,
          agentIcon: <AgentAvatar agent={agent} className="h-3.5 w-3.5" />,
          agentWorkingDirectory: agent.workingDirectory,
        }}
        isSelectionDisabled={isOutsideBatchAgent}
        showBatchOption={!isBatchMode}
        onSelect={() => void handleSelectTask(task)}
        onDelete={() => handleDeleteTask(task)}
        onShare={() => handleShareTask(task)}
        onTogglePin={(pinned) => handleToggleTaskPin(task, pinned)}
        onRename={(title) => handleRenameTask(task, title)}
        onToggleSelection={() => onToggleSelection(createSessionBatchKey(task.id), task.agentId)}
        onEnterBatchMode={() => handleEnterBatchMode(task)}
        onSidebarAction={onSidebarAction}
        analyticsParams={getTaskActionParams(task)}
      />
    );
  };

  const renderSortableAgentGroup = (agents: AgentSidebarAgentNode[]) => (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={(event: DragEndEvent) => {
        const activeId = String(event.active.id);
        const overId = event.over?.id ? String(event.over.id) : '';
        if (!overId) return;
        void handleReorderAgents(activeId, overId, agents);
      }}
    >
      <SortableContext
        items={agents.map((agent) => agent.id)}
        strategy={verticalListSortingStrategy}
      >
        {agents.map(renderAgentNode)}
      </SortableContext>
    </DndContext>
  );

  useEffect(() => {
    if (deletedSessionIds.length === 0) return;
    removeTaskPreviews(deletedSessionIds);
  }, [deletedSessionIds, removeTaskPreviews]);

  useEffect(() => {
    if (!batchAgentId) {
      onBatchSelectableItemsChange([]);
      return;
    }

    const batchAgent = agentNodes.find((agent) => agent.id === batchAgentId);
    if (!batchAgent) {
      onBatchSelectableItemsChange([]);
      return;
    }

    const items = batchAgent.tasks.map((task): AgentSidebarBatchItem => createSessionBatchItem(task.id));
    onBatchSelectableItemsChange(items);
  }, [agentNodes, batchAgentId, onBatchSelectableItemsChange]);

  const renderRecentTask = (task: AgentSidebarTaskNode) => (
    <AgentTaskRow
      key={`recent:${task.id}`}
      task={task}
      variant={AgentTaskRowVariant.Flat}
      isBatchMode={false}
      isSelected={false}
      onSelect={() => void handleSelectTask(task)}
      onDelete={() => handleDeleteTask(task)}
      onShare={() => handleShareTask(task)}
      onTogglePin={(pinned) => handleToggleTaskPin(task, pinned)}
      onRename={(title) => handleRenameTask(task, title)}
      onToggleSelection={() => undefined}
      onEnterBatchMode={() => undefined}
      onSidebarAction={onSidebarAction}
      analyticsParams={getTaskActionParams(task)}
    />
  );

  const renderRecentOverview = () => (
    <div>
      {recentTasks.length > 0 ? (
        <div className="space-y-0.5" role="tree" aria-label={i18nService.t('sidebarRecent')}>
          {recentTasks.map(renderRecentTask)}
        </div>
      ) : (
        <p className="px-2 py-2 text-xs text-secondary">
          {i18nService.t('myAgentSidebarNoTasks')}
        </p>
      )}

      {onOpenTaskSearch && totalTaskCount > 0 && (
        <button
          type="button"
          onClick={onOpenTaskSearch}
          className="mt-0.5 flex min-h-[32px] w-full items-center gap-1 rounded-[8px] pl-8 pr-2 text-left text-[length:var(--lobster-text-sidebarTask)] font-normal text-secondary transition-colors hover:bg-[var(--lobster-sidebar-item-hover)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/35"
        >
          {i18nService.t('sidebarViewMore')}
          <span className="font-normal text-secondary/85">
            {i18nService.t('sidebarTaskCount').replace('{count}', String(totalTaskCount))}
          </span>
        </button>
      )}

      <div className="mx-1 my-2.5 h-px bg-border/70" role="separator" />

      <div className="flex h-7 items-center justify-between px-2.5">
        <span className="text-[length:var(--lobster-text-sidebarCompact)] font-medium text-secondary">
          {i18nService.t('sidebarGroups')}
        </span>
        <button
          type="button"
          onClick={() => void handleAddWorkspace()}
          disabled={projectDialogBusy}
          aria-label={i18nService.t('sidebarNewGroup')}
          title={i18nService.t('sidebarNewGroup')}
          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-secondary transition-colors hover:bg-[var(--lobster-sidebar-item-hover)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 disabled:cursor-default disabled:opacity-40"
        >
          <PlusIcon className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {projects.length === 0 ? (
        <p className="px-2 py-2 text-xs text-secondary">
          {i18nService.t('sidebarGroupEmpty')}
        </p>
      ) : (
        <div className="space-y-0.5" role="tree" aria-label={i18nService.t('sidebarGroups')}>
          {projects.map((project) => {
            const expanded = expandedProjectIds.has(project.id);
            const sessions = [...(projectSessions[project.id] ?? [])].sort((left, right) => (
              Number(Boolean(right.projectPinned)) - Number(Boolean(left.projectPinned))
              || (left.projectPinned && right.projectPinned
                ? (right.projectPinOrder ?? 0) - (left.projectPinOrder ?? 0)
                : 0)
              || (right.updatedAt || right.createdAt) - (left.updatedAt || left.createdAt)
              || right.createdAt - left.createdAt
            ));
            const loading = loadingProjectIds.has(project.id);
            const menuOpen = projectActionMenuId === project.id;
            const containsCurrentSession = sessions.some(session => session.id === currentSessionId);
            const sessionPreview = getWorkspaceSessionPreview(
              sessions,
              expandedProjectSessionIds.has(project.id),
              currentSessionId,
            );
            return (
              <div key={project.id} className="relative">
                <div className={`group/group flex h-8 items-center gap-1.5 rounded-[8px] pl-2.5 pr-2 transition-colors hover:bg-[var(--lobster-sidebar-item-hover)] ${
                  menuOpen ? 'bg-[var(--lobster-sidebar-item-hover)]' : ''
                }`}>
                  <button
                    type="button"
                    onClick={() => void toggleProject(project.id)}
                    aria-expanded={expanded}
                    aria-current={containsCurrentSession ? 'true' : undefined}
                    title={project.workingDirectory || undefined}
                    className="flex h-full min-w-0 flex-1 items-center gap-1.5 rounded-[8px] text-left text-sm font-normal text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
                  >
                    <span className={`relative inline-flex h-4 w-4 shrink-0 items-center justify-center ${
                      containsCurrentSession ? 'text-primary' : 'text-secondary/80'
                    }`}>
                      <FolderOpenIcon
                        className={`${expanded ? 'block' : 'hidden'} h-4 w-4 group-hover/group:hidden`}
                        aria-hidden="true"
                      />
                      <FolderIcon
                        className={`${expanded ? 'hidden' : 'block'} h-4 w-4 group-hover/group:hidden`}
                        aria-hidden="true"
                      />
                      {expanded
                        ? <ChevronDownIcon className="hidden h-3 w-3 group-hover/group:block" aria-hidden="true" />
                        : <ChevronRightIcon className="hidden h-3 w-3 group-hover/group:block" aria-hidden="true" />}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{project.name}</span>
                  </button>
                  <div className={`flex shrink-0 items-center gap-1 transition-opacity ${
                    menuOpen
                      ? 'pointer-events-auto opacity-100'
                      : 'pointer-events-none opacity-0 group-hover/group:pointer-events-auto group-hover/group:opacity-100 group-focus-within/group:pointer-events-auto group-focus-within/group:opacity-100'
                  }`}>
                    <button
                      type="button"
                      aria-label={`${i18nService.t('sidebarGroupMoreActions')} ${project.name}`}
                      aria-haspopup="menu"
                      aria-expanded={menuOpen}
                      onClick={() => setProjectActionMenuId(current => current === project.id ? null : project.id)}
                      className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-secondary transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 ${
                        menuOpen ? 'bg-surface text-foreground' : ''
                      }`}
                    >
                      <EllipsisHorizontalIcon className="h-4 w-4" aria-hidden="true" />
                    </button>
                    {onStartProjectTask && (
                      <button
                        type="button"
                        aria-label={`${i18nService.t('sidebarStartNewChatInGroup')} ${project.name}`}
                        title={i18nService.t('sidebarStartNewChatInGroup')}
                        onClick={(event) => {
                          event.stopPropagation();
                          setProjectActionMenuId(null);
                          onStartProjectTask(project);
                        }}
                        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-secondary transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
                      >
                        <PlusCircleIcon className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
                {menuOpen && (
                  <>
                    <button
                      type="button"
                      aria-label={i18nService.t('close')}
                      tabIndex={-1}
                      className="fixed inset-0 z-20 cursor-default"
                      onClick={() => setProjectActionMenuId(null)}
                    />
                    <div
                      role="menu"
                      className="absolute right-1 top-8 z-30 w-44 overflow-hidden rounded-xl border border-border bg-surface p-1 shadow-popover"
                    >
                      {project.workingDirectory && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => void openProjectFolder(project)}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-foreground transition-colors hover:bg-surface-raised"
                        >
                          <FolderOpenIcon className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                          {i18nService.t('sidebarGroupOpenFolder')}
                        </button>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => openRenameProjectDialog(project)}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-foreground transition-colors hover:bg-surface-raised"
                      >
                        <PencilSquareIcon className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                        {i18nService.t('sidebarGroupRename')}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => openDeleteProjectDialog(project)}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-destructive transition-colors hover:bg-destructive/10"
                      >
                        <TrashIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        {i18nService.t('sidebarGroupDelete')}
                      </button>
                    </div>
                  </>
                )}
                {expanded && (
                  <div role="group" className="space-y-0.5 pb-1">
                    {loading && sessions.length === 0 ? (
                      <p className="pl-8 pr-2 py-1.5 text-[length:var(--lobster-text-sidebarMeta)] text-secondary">
                        {i18nService.t('sidebarGroupLoading')}
                      </p>
                    ) : sessions.length > 0 ? (
                      <>
                        {sessionPreview.visibleSessions.map((session) => {
                          const task = buildProjectTaskNode(session, project);
                          return (
                            <div key={`project:${session.id}`} data-project-session-id={session.id}>
                              <AgentTaskRow
                                task={task}
                                variant={AgentTaskRowVariant.Flat}
                                pinScope={AgentTaskPinScope.Project}
                                isBatchMode={false}
                                isSelected={false}
                                onSelect={() => void openProjectTask(session.id, project)}
                                onDelete={() => handleDeleteProjectTask(task)}
                                onShare={() => handleShareProjectTask(task, project)}
                                onTogglePin={(pinned) => handleToggleProjectTaskPin(project.id, task, pinned)}
                                onRename={(title) => handleRenameProjectTask(task, title)}
                                onToggleSelection={() => undefined}
                                onEnterBatchMode={() => undefined}
                                onSidebarAction={onSidebarAction}
                                analyticsParams={getTaskActionParams(task)}
                              />
                            </div>
                          );
                        })}
                        {sessionPreview.canToggle && (
                          <button
                            type="button"
                            onClick={() => {
                              setExpandedProjectSessionIds((current) => {
                                const next = new Set(current);
                                if (next.has(project.id)) next.delete(project.id);
                                else next.add(project.id);
                                return next;
                              });
                            }}
                            className="flex min-h-[32px] w-full items-center rounded-[8px] pl-8 pr-2 text-left text-[length:var(--lobster-text-sidebarTask)] text-secondary transition-colors hover:bg-[var(--lobster-sidebar-item-hover)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/35"
                          >
                            {sessionPreview.showAll
                              ? i18nService.t('sidebarWorkspaceShowFewerSessions')
                              : i18nService
                                .t('sidebarWorkspaceShowMoreSessions')
                                .replace('{count}', String(sessionPreview.remainingCount))}
                          </button>
                        )}
                      </>
                    ) : (
                      <p className="pl-8 pr-2 py-1.5 text-[length:var(--lobster-text-sidebarMeta)] text-secondary">
                        {i18nService.t('myAgentSidebarNoTasks')}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className="pb-3">
      {isBatchMode && pinnedTaskItems.length > 0 && (
        <PinnedTasksSection
          items={pinnedTaskItems}
          isCollapsed={isPinnedSectionCollapsed}
          sortMode={pinnedTaskSortMode}
          isBatchMode={isBatchMode}
          onToggleCollapsed={togglePinnedSectionCollapsed}
          onSortModeChange={setPinnedTaskSortMode}
          onReorder={handleReorderPinnedTasks}
          renderTask={renderPinnedTask}
        />
      )}

      <MyAgentSidebarHeader
        taskFilter={taskFilter}
        taskStatusCounts={taskStatusCounts}
        onTaskFilterChange={onTaskFilterChange}
        onSearch={onOpenTaskSearch}
      />

      {isTaskFilterActive ? (
        <AgentSidebarFilteredView
          filter={taskFilter}
          items={filteredItems}
          isLoading={filterResults.isLoading}
          hasError={filterResults.hasError}
          onClear={onClearTaskFilter}
          renderTask={renderActivityTask}
        />
      ) : !isBatchMode ? (
        <>
          {pinnedTaskItems.length > 0 && (
            <PinnedTasksSection
              items={pinnedTaskItems}
              isCollapsed={isPinnedSectionCollapsed}
              sortMode={pinnedTaskSortMode}
              isBatchMode={false}
              onToggleCollapsed={togglePinnedSectionCollapsed}
              onSortModeChange={setPinnedTaskSortMode}
              onReorder={handleReorderPinnedTasks}
              renderTask={renderPinnedTask}
            />
          )}
          {renderRecentOverview()}
        </>
      ) : (
        <div role="tree" aria-label={i18nService.t('myAgents')}>
          {hasPinnedAgents && (
            <div className="mb-1.5 space-y-0.5">
              {renderSortableAgentGroup(pinnedAgentNodes)}
              {projectAgentNodes.length > 0 && (
                <div className="mx-2.5 !mt-1.5 border-t border-border/60" role="separator" />
              )}
            </div>
          )}

          {agentNodes.length === 0 ? (
            <div className="px-3 py-6 text-center">
              <p className="text-xs font-medium text-secondary">
                {i18nService.t('myAgentSidebarNoAgents')}
              </p>
              <button
                type="button"
                onClick={() => {
                  setCreateAgentSource('home_agent_sidebar_empty');
                  setIsCreateOpen(true);
                }}
                className="mt-3 rounded-lg bg-action px-3 py-1.5 text-xs font-medium text-action-foreground transition-colors hover:bg-action-hover"
              >
                {i18nService.t('createNewAgent')}
              </button>
            </div>
          ) : projectAgentNodes.length > 0 ? (
            <div className="space-y-0.5 px-0">
              {renderSortableAgentGroup(projectAgentNodes)}
            </div>
          ) : null}
        </div>
      )}

      <AgentCreateModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        source={createAgentSource}
      />
      <AgentSettingsPanel
        agentId={settingsAgentId}
        onClose={() => setSettingsAgentId(null)}
      />
      {projectDialog && (
        <Modal
          onClose={closeProjectDialog}
          className="mx-4 w-full max-w-[400px] overflow-hidden rounded-2xl border border-border bg-surface shadow-modal"
        >
          <div className="px-5 pb-2 pt-5">
            <h2 className="text-base font-semibold text-foreground">
              {i18nService.t(
                projectDialog.mode === 'rename'
                  ? 'sidebarGroupRename'
                  : 'sidebarGroupDelete',
              )}
            </h2>
            {projectDialog.mode === 'delete' ? (
              <p className="mt-2 text-sm leading-6 text-secondary">
                {i18nService
                  .t('sidebarGroupDeleteConfirm')
                  .replace('{name}', projectDialog.project?.name ?? '')}
              </p>
            ) : (
              <>
                <label className="mt-4 block">
                  <span className="mb-1.5 block text-xs font-medium text-secondary">
                    {i18nService.t('sidebarGroupName')}
                  </span>
                  <input
                    type="text"
                    value={projectName}
                    onChange={event => setProjectName(event.target.value)}
                    onKeyDown={event => {
                      if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                        event.preventDefault();
                        void submitProjectDialog();
                      }
                    }}
                    placeholder={i18nService.t('sidebarGroupNamePlaceholder')}
                    className="h-9 w-full rounded-lg border border-border-input bg-surface px-3 text-sm text-foreground outline-none transition-colors placeholder:text-secondary/45 focus:border-foreground/30 focus:ring-2 focus:ring-foreground/[0.06]"
                    autoFocus
                  />
                </label>
                {projectDialog.project?.workingDirectory && (
                  <p
                    title={projectDialog.project.workingDirectory}
                    className="mt-2 truncate font-mono text-[11px] text-secondary"
                  >
                    {projectDialog.project.workingDirectory}
                  </p>
                )}
              </>
            )}
          </div>
          <div className="flex items-center justify-end gap-2 px-5 py-4">
            <button
              type="button"
              onClick={closeProjectDialog}
              disabled={projectDialogBusy}
              className="h-8 rounded-lg border border-border bg-surface px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-raised disabled:opacity-50"
            >
              {i18nService.t('cancel')}
            </button>
            <button
              type="button"
              onClick={() => void submitProjectDialog()}
              disabled={
                projectDialogBusy
                || (projectDialog.mode !== 'delete' && !projectName.trim())
              }
              className={`h-8 rounded-lg px-3.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                projectDialog.mode === 'delete'
                  ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90'
                  : 'bg-action text-action-foreground hover:bg-action-hover'
              }`}
            >
              {projectDialogBusy
                ? i18nService.t('saving')
                : i18nService.t(
                  projectDialog.mode === 'delete'
                    ? 'delete'
                    : 'save',
                )}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default MyAgentSidebarTree;

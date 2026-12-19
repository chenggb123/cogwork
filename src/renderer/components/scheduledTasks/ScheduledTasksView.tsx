import {
  EllipsisHorizontalIcon,
  PauseIcon,
  PlayIcon,
  TrashIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { i18nService } from '../../services/i18n';
import { scheduledTaskService } from '../../services/scheduledTask';
import { RootState } from '../../store';
import { selectTask, setViewMode } from '../../store/slices/scheduledTaskSlice';
import Modal from '../common/Modal';
import ComposeIcon from '../icons/ComposeIcon';
import SidebarToggleIcon from '../icons/SidebarToggleIcon';
import { MODAL_OVERLAY_CLASS, MODAL_SURFACE_CLASS } from '../ui/overlayStyles';
import { MAC_TRAFFIC_LIGHT_INSET_CLASS } from '../window/windowZoom';
import { getTaskAnalyticsParams, reportScheduledTaskAction } from './analytics';
import DeleteConfirmModal from './DeleteConfirmModal';
import TaskDetail from './TaskDetail';
import TaskForm from './TaskForm';
import TaskList from './TaskList';
import type { ScheduledTaskTemplate } from './taskTemplates';

interface ScheduledTasksViewProps {
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
  onNewChat?: () => void;
  onOpenLinkedSession?: (sessionId: string) => void;
  updateBadge?: React.ReactNode;
}

type DeleteTaskInfo = {
  id: string;
  name: string;
  source: string;
  analyticsParams: Record<string, string | number | boolean | null | undefined>;
};

const ScheduledTasksView: React.FC<ScheduledTasksViewProps> = ({
  isSidebarCollapsed,
  onToggleSidebar,
  onNewChat,
  onOpenLinkedSession,
  updateBadge,
}) => {
  const dispatch = useDispatch();
  const isMac = window.electron.platform === 'darwin';
  const isWindows = window.electron.platform === 'win32';
  const viewMode = useSelector((state: RootState) => state.scheduledTask.viewMode);
  const selectedTaskId = useSelector((state: RootState) => state.scheduledTask.selectedTaskId);
  const tasks = useSelector((state: RootState) => state.scheduledTask.tasks);
  const availableModels = useSelector((state: RootState) => state.model.availableModels);
  const selectedTask = selectedTaskId
    ? (tasks.find(task => task.id === selectedTaskId) ?? null)
    : null;
  const [createTemplate, setCreateTemplate] = useState<ScheduledTaskTemplate | null>(null);
  const [deleteTaskInfo, setDeleteTaskInfo] = useState<DeleteTaskInfo | null>(null);
  const [detailInitialTab, setDetailInitialTab] = useState<'rule' | 'records'>('rule');
  const [editMenuOpen, setEditMenuOpen] = useState(false);
  const editMenuRef = useRef<HTMLDivElement>(null);
  const isFormDirtyRef = useRef(false);
  const [isFormDirty, setIsFormDirty] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const pendingBackActionRef = useRef<(() => void) | null>(null);

  const handleFormDirtyChange = useCallback((dirty: boolean) => {
    isFormDirtyRef.current = dirty;
    setIsFormDirty(dirty);
  }, []);

  const handleRequestDelete = useCallback(
    (taskId: string, taskName: string, source = 'scheduled_tasks_view') => {
      const task = tasks.find(item => item.id === taskId);
      const analyticsParams = task ? getTaskAnalyticsParams(task, availableModels) : {};
      reportScheduledTaskAction('delete_confirm_open', {
        source,
        viewMode,
        ...analyticsParams,
      });
      setDeleteTaskInfo({ id: taskId, name: taskName, source, analyticsParams });
    },
    [availableModels, tasks, viewMode],
  );

  const handleConfirmDelete = useCallback(async () => {
    if (!deleteTaskInfo) return;
    const taskId = deleteTaskInfo.id;
    const { analyticsParams, source } = deleteTaskInfo;
    setDeleteTaskInfo(null);
    try {
      await scheduledTaskService.deleteTask(taskId);
      reportScheduledTaskAction('delete_success', {
        source,
        viewMode,
        result: 'success',
        ...analyticsParams,
      });
      if (selectedTaskId === taskId) {
        dispatch(selectTask(null));
        dispatch(setViewMode('list'));
      }
    } catch (error) {
      reportScheduledTaskAction('delete_failed', {
        source,
        viewMode,
        result: 'failed',
        errorCode: 'delete_failed',
        ...analyticsParams,
      });
      throw error;
    }
  }, [deleteTaskInfo, dispatch, selectedTaskId, viewMode]);

  const handleCancelDelete = useCallback(() => {
    if (deleteTaskInfo) {
      reportScheduledTaskAction('delete_confirm_cancel', {
        source: deleteTaskInfo.source,
        viewMode,
        ...deleteTaskInfo.analyticsParams,
      });
    }
    setDeleteTaskInfo(null);
  }, [deleteTaskInfo, viewMode]);

  useEffect(() => {
    scheduledTaskService.loadTasks();
  }, []);

  useEffect(() => {
    if (!editMenuOpen) return undefined;
    const handleClickOutside = (event: MouseEvent) => {
      if (editMenuRef.current && !editMenuRef.current.contains(event.target as Node)) {
        setEditMenuOpen(false);
      }
    };
    const closeMenu = () => setEditMenuOpen(false);
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('resize', closeMenu);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('resize', closeMenu);
    };
  }, [editMenuOpen]);

  const requestLeave = useCallback(
    (action: () => void) => {
      if (isFormDirtyRef.current) {
        reportScheduledTaskAction('form_unsaved_confirm_open', {
          source: 'scheduled_tasks_view',
          viewMode,
        });
        pendingBackActionRef.current = () => {
          isFormDirtyRef.current = false;
          setIsFormDirty(false);
          action();
        };
        setShowLeaveConfirm(true);
      } else {
        action();
      }
    },
    [viewMode],
  );

  const closePanel = useCallback(() => {
    const action = () => {
      setCreateTemplate(null);
      setEditMenuOpen(false);
      setDetailInitialTab('rule');
      dispatch(selectTask(null));
      dispatch(setViewMode('list'));
    };
    if (viewMode === 'create' || viewMode === 'edit') {
      requestLeave(action);
    } else {
      action();
    }
  }, [dispatch, requestLeave, viewMode]);

  const handleSelectTask = useCallback(
    (taskId: string) => {
      if (viewMode === 'edit' && selectedTaskId === taskId) return;
      const action = () => {
        setCreateTemplate(null);
        setDetailInitialTab('rule');
        dispatch(selectTask(taskId));
        dispatch(setViewMode('detail'));
      };
      if (viewMode === 'create' || viewMode === 'edit') {
        requestLeave(action);
      } else {
        action();
      }
    },
    [dispatch, requestLeave, selectedTaskId, viewMode],
  );

  const handleCreateNew = useCallback(() => {
    const action = () => {
      reportScheduledTaskAction('new_task', {
        source: 'scheduled_tasks_view',
        viewMode,
      });
      setCreateTemplate(null);
      setDetailInitialTab('rule');
      dispatch(selectTask(null));
      dispatch(setViewMode('create'));
    };
    if (viewMode === 'create' || viewMode === 'edit') {
      requestLeave(action);
    } else {
      action();
    }
  }, [dispatch, requestLeave, viewMode]);

  const handleCreateFromTemplate = useCallback(
    (template: ScheduledTaskTemplate) => {
      const action = () => {
        reportScheduledTaskAction('new_task_from_template', {
          source: 'scheduled_tasks_list',
          templateId: template.id,
          viewMode,
        });
        setCreateTemplate(template);
        dispatch(selectTask(null));
        dispatch(setViewMode('create'));
      };
      if (viewMode === 'create' || viewMode === 'edit') {
        requestLeave(action);
      } else {
        action();
      }
    },
    [dispatch, requestLeave, viewMode],
  );

  const handleEditCancel = useCallback(() => {
    requestLeave(() => {
      setDetailInitialTab('rule');
      dispatch(setViewMode('detail'));
    });
  }, [dispatch, requestLeave]);

  const hasRightPanel =
    viewMode === 'create' || (viewMode === 'edit' && Boolean(selectedTask)) || (
      viewMode === 'detail' && Boolean(selectedTask)
    );

  const handleOpenDetailRecords = useCallback(() => {
    if (!selectedTaskId) return;
    const action = () => {
      setDetailInitialTab('records');
      setEditMenuOpen(false);
      dispatch(selectTask(selectedTaskId));
      dispatch(setViewMode('detail'));
    };
    if (viewMode === 'edit') {
      requestLeave(action);
    } else {
      action();
    }
  }, [dispatch, requestLeave, selectedTaskId, viewMode]);

  const handleToggleEditingTask = useCallback(async () => {
    if (!selectedTask) return;
    setEditMenuOpen(false);
    try {
      await scheduledTaskService.toggleTask(selectedTask.id, !selectedTask.enabled);
    } catch {
      // The service surfaces the failure to the user; keep the editor stable.
    }
  }, [selectedTask]);

  const handleRunEditingTask = useCallback(async () => {
    if (!selectedTask) return;
    setEditMenuOpen(false);
    try {
      await scheduledTaskService.runManually(selectedTask.id);
    } catch {
      // The service surfaces the failure to the user; keep the editor stable.
    }
  }, [selectedTask]);

  return (
    <div
      data-skin-management-page="true"
      className="relative z-10 flex h-full min-h-0 flex-col overflow-hidden bg-background"
    >
      {!isWindows && (
        <div className="draggable flex h-12 shrink-0 items-center border-b border-border px-4">
          {isSidebarCollapsed && (
            <div
              className={`non-draggable flex items-center gap-1 ${
                isMac ? MAC_TRAFFIC_LIGHT_INSET_CLASS : ''
              }`}
            >
              <button
                type="button"
                onClick={onToggleSidebar}
                aria-label={i18nService.t('expand')}
                title={i18nService.t('expand')}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
              >
                <SidebarToggleIcon className="h-4 w-4" isCollapsed={true} />
              </button>
              <button
                type="button"
                onClick={onNewChat}
                aria-label={i18nService.t('newChat')}
                title={i18nService.t('newChat')}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
              >
                <ComposeIcon className="h-4 w-4" />
              </button>
              {updateBadge}
            </div>
          )}
        </div>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <section
          className={`min-h-0 min-w-0 flex-1 overflow-hidden ${
            hasRightPanel ? 'max-[760px]:hidden' : ''
          }`}
          aria-label={i18nService.t('scheduledTasksTabTasks')}
        >
          <div className="h-full min-h-0 overflow-y-auto [scrollbar-gutter:stable]">
            <TaskList
              selectedTaskId={viewMode === 'detail' || viewMode === 'edit' ? selectedTaskId : null}
              onSelectTask={handleSelectTask}
              onCreateNew={handleCreateNew}
              onCreateFromTemplate={handleCreateFromTemplate}
            />
          </div>
        </section>

        {(viewMode === 'create' || viewMode === 'edit') && hasRightPanel && (
          <aside className="cog-motion-drawer flex min-h-0 min-w-0 flex-[0_0_47%] flex-col overflow-hidden border-l border-border bg-background max-[760px]:flex-[1_1_100%] max-[760px]:border-l-0">
            <div className="flex h-11 min-h-11 shrink-0 items-center justify-between gap-4 border-b border-border px-5">
              {viewMode === 'edit' && selectedTask ? (
                <div
                  role="tablist"
                  aria-label={i18nService.t('scheduledTasksDetail')}
                  className="flex h-full min-w-0 flex-1 items-center gap-7"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected="true"
                    className="relative h-full shrink-0 border-b-2 border-primary px-0 pt-0.5 text-[13px] font-medium leading-4 text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/30"
                  >
                    {i18nService.t('scheduledTasksRuleTab')}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected="false"
                    onClick={handleOpenDetailRecords}
                    className="relative h-full shrink-0 border-b-2 border-transparent px-0 pt-0.5 text-[13px] font-medium leading-4 text-secondary transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/30"
                  >
                    {i18nService.t('scheduledTasksRecordsTab')}
                  </button>
                </div>
              ) : (
                <h2 className="m-0 min-w-0 flex-1 truncate text-[13px] font-medium leading-4 text-foreground">
                  {i18nService.t('scheduledTasksFormCreate')}
                </h2>
              )}
              <div className="flex shrink-0 items-center gap-1">
                {viewMode === 'edit' && selectedTask && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleToggleEditingTask()}
                      disabled={isFormDirty}
                      title={i18nService.t(
                        selectedTask.enabled ? 'scheduledTasksPauseTask' : 'scheduledTasksResumeTask',
                      )}
                      aria-label={i18nService.t(
                        selectedTask.enabled ? 'scheduledTasksPauseTask' : 'scheduledTasksResumeTask',
                      )}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {selectedTask.enabled
                        ? <PauseIcon className="h-4 w-4" />
                        : <PlayIcon className="h-4 w-4" />}
                    </button>
                    <div ref={editMenuRef} className="relative">
                      <button
                        type="button"
                        onClick={() => setEditMenuOpen(open => !open)}
                        title={i18nService.t('scheduledTasksMoreActions')}
                        aria-label={i18nService.t('scheduledTasksMoreActions')}
                        aria-haspopup="menu"
                        aria-expanded={editMenuOpen}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                      >
                        <EllipsisHorizontalIcon className="h-4 w-4" />
                      </button>
                      {editMenuOpen && (
                        <div
                          role="menu"
                          className="absolute right-0 top-[calc(100%+6px)] z-40 w-40 rounded-[10px] border border-border bg-surface p-1 shadow-lg"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            disabled={isFormDirty || Boolean(selectedTask.state.runningAtMs)}
                            onClick={() => void handleRunEditingTask()}
                            className="flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-left text-[13px] text-foreground transition-colors hover:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <PlayIcon className="h-4 w-4 text-secondary" />
                            {i18nService.t('scheduledTasksRun')}
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setEditMenuOpen(false);
                              handleRequestDelete(
                                selectedTask.id,
                                selectedTask.name,
                                'scheduled_task_edit_header',
                              );
                            }}
                            className="flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-left text-[13px] text-red-500 transition-colors hover:bg-red-500/10 dark:text-red-400"
                          >
                            <TrashIcon className="h-4 w-4" />
                            {i18nService.t('scheduledTasksDelete')}
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                )}
                <button
                  type="button"
                  onClick={closePanel}
                  title={i18nService.t('scheduledTasksCloseDetail')}
                  aria-label={i18nService.t('scheduledTasksCloseDetail')}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                >
                  <XMarkIcon className="h-4 w-4" />
                </button>
              </div>
            </div>
            {viewMode === 'create' && (
              <TaskForm
                embedded
                mode="create"
                initialTemplate={createTemplate}
                onOpenLinkedSession={onOpenLinkedSession}
                onCancel={closePanel}
                onSaved={newTaskId => {
                  setCreateTemplate(null);
                  setDetailInitialTab('rule');
                  if (newTaskId) {
                    dispatch(selectTask(newTaskId));
                    dispatch(setViewMode('detail'));
                  } else {
                    dispatch(selectTask(null));
                    dispatch(setViewMode('list'));
                  }
                }}
                onDirtyChange={handleFormDirtyChange}
              />
            )}
            {viewMode === 'edit' && selectedTask && (
              <TaskForm
                embedded
                mode="edit"
                task={selectedTask}
                onOpenLinkedSession={onOpenLinkedSession}
                onCancel={handleEditCancel}
                onSaved={() => {
                  setDetailInitialTab('rule');
                  dispatch(setViewMode('detail'));
                }}
                onDirtyChange={handleFormDirtyChange}
              />
            )}
          </aside>
        )}

        {viewMode === 'detail' && selectedTask && (
          <TaskDetail
            task={selectedTask}
            initialTab={detailInitialTab}
            onOpenSession={onOpenLinkedSession}
            onClose={closePanel}
            onRequestDelete={handleRequestDelete}
          />
        )}
      </div>

      {deleteTaskInfo && (
        <DeleteConfirmModal
          taskName={deleteTaskInfo.name}
          onConfirm={handleConfirmDelete}
          onCancel={handleCancelDelete}
        />
      )}

      {showLeaveConfirm && (
        <Modal
          onClose={() => setShowLeaveConfirm(false)}
          role="alertdialog"
          ariaLabelledby="scheduled-task-leave-title"
          overlayClassName={MODAL_OVERLAY_CLASS}
          className={`modal-content w-full max-w-sm p-5 ${MODAL_SURFACE_CLASS}`}
        >
              <h4 id="scheduled-task-leave-title" className="mb-2 text-sm font-semibold text-foreground">
                {i18nService.t('taskFormUnsavedChanges')}
              </h4>
              <p className="mb-4 text-sm text-secondary">
                {i18nService.t('taskFormLeaveConfirm')}
              </p>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    reportScheduledTaskAction('form_unsaved_confirm_cancel', {
                      source: 'scheduled_tasks_view',
                      viewMode,
                    });
                    setShowLeaveConfirm(false);
                  }}
                  className="rounded-lg border border-border px-4 py-2 text-sm text-secondary transition-colors hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                >
                  {i18nService.t('taskFormStay')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowLeaveConfirm(false);
                    reportScheduledTaskAction('form_unsaved_confirm_submit', {
                      source: 'scheduled_tasks_view',
                      viewMode,
                    });
                    pendingBackActionRef.current?.();
                    pendingBackActionRef.current = null;
                  }}
                  className="rounded-lg bg-red-500 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  {i18nService.t('taskFormLeave')}
                </button>
              </div>
        </Modal>
      )}
    </div>
  );
};

export default ScheduledTasksView;

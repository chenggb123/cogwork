import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import React, { useCallback, useEffect } from 'react';

import { SIDEBAR_HEADER_BUTTON_FOCUS_CLASS_NAME } from '../agentSidebar/sidebarHeaderTooltip';
import SidebarTaskSearchButton from '../agentSidebar/SidebarTaskSearchButton';
import ComposeIcon from '../icons/ComposeIcon';
import SidebarToggleIcon from '../icons/SidebarToggleIcon';
import WindowTitleBar from './WindowTitleBar';

interface WindowsAppTitleBarProps {
  isOverlayActive?: boolean;
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
  onSearch?: () => void;
  onNewChat?: () => void;
  onBack?: () => void;
  onForward?: () => void;
  canGoBack?: boolean;
  canGoForward?: boolean;
  sidebarToggleLabel?: string;
  searchLabel: string;
  newChatLabel?: string;
  backLabel?: string;
  forwardLabel?: string;
  updateBadge?: React.ReactNode;
}

const TITLE_BAR_BUTTON_CLASS_NAME =
  `non-draggable inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-secondary transition-colors hover:bg-[var(--lobster-sidebar-item-hover)] hover:text-foreground disabled:pointer-events-none disabled:opacity-35 ${SIDEBAR_HEADER_BUTTON_FOCUS_CLASS_NAME}`;

const WindowsAppTitleBar: React.FC<WindowsAppTitleBarProps> = ({
  isOverlayActive = false,
  isSidebarCollapsed = false,
  onToggleSidebar,
  onSearch,
  onNewChat,
  onBack,
  onForward,
  canGoBack = false,
  canGoForward = false,
  sidebarToggleLabel,
  searchLabel,
  newChatLabel,
  backLabel,
  forwardLabel,
  updateBadge,
}) => {
  useEffect(() => {
    if (window.electron.platform !== 'win32') return;

    const message = 'Windows app title bar mounted';
    console.debug(`[WindowsAppTitleBar] ${message}`);
    try {
      window.electron?.log?.fromRenderer?.('debug', 'WindowsAppTitleBar', message);
    } catch {
      // Best-effort diagnostic only.
    }
  }, []);

  const handleNewChatClick = useCallback(() => {
    const message = `new chat requested from top bar isSidebarCollapsed=${isSidebarCollapsed}`;
    console.debug(`[WindowsAppTitleBar] ${message}`);
    try {
      window.electron?.log?.fromRenderer?.('debug', 'WindowsAppTitleBar', message);
    } catch {
      // Best-effort diagnostic only.
    }
    onNewChat?.();
  }, [isSidebarCollapsed, onNewChat]);

  if (window.electron.platform !== 'win32') {
    return null;
  }

  return (
    <div
      data-skin-app-titlebar="true"
      className="draggable flex h-9 shrink-0 items-center justify-between bg-[var(--lobster-sidebar-bg)] pl-2"
    >
      <div className="flex h-full min-w-0 flex-1 items-center gap-0.5">
        {onToggleSidebar && (
          <button
            type="button"
            onClick={onToggleSidebar}
            className={TITLE_BAR_BUTTON_CLASS_NAME}
            aria-label={sidebarToggleLabel}
            title={sidebarToggleLabel}
          >
            <SidebarToggleIcon className="h-4 w-4" isCollapsed={isSidebarCollapsed} />
          </button>
        )}
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            disabled={!canGoBack}
            className={TITLE_BAR_BUTTON_CLASS_NAME}
            aria-label={backLabel}
            title={backLabel}
          >
            <ChevronLeftIcon className="h-[18px] w-[18px]" />
          </button>
        )}
        {onForward && (
          <button
            type="button"
            onClick={onForward}
            disabled={!canGoForward}
            className={TITLE_BAR_BUTTON_CLASS_NAME}
            aria-label={forwardLabel}
            title={forwardLabel}
          >
            <ChevronRightIcon className="h-[18px] w-[18px]" />
          </button>
        )}
        {isSidebarCollapsed && onSearch && (
          <SidebarTaskSearchButton
            onClick={onSearch}
            label={searchLabel}
          />
        )}
        {isSidebarCollapsed && onNewChat && (
          <button
            type="button"
            onClick={handleNewChatClick}
            className={TITLE_BAR_BUTTON_CLASS_NAME}
            aria-label={newChatLabel}
            title={newChatLabel}
          >
            <ComposeIcon className="h-4 w-4" />
          </button>
        )}
        {updateBadge}
      </div>
      <WindowTitleBar inline isOverlayActive={isOverlayActive} />
    </div>
  );
};

export default WindowsAppTitleBar;

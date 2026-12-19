import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSelector } from 'react-redux';

import { coworkService } from '../../services/cowork';
import { i18nService } from '../../services/i18n';
import {
  groupRecentDirectories,
  MAX_PINNED_DIRECTORIES,
  movePinnedDirectory,
  partitionRecentDirectories,
  type PinnedDirectoryMoveDirection,
  togglePinnedDirectory,
} from '../../services/recentDirectoryGroups';
import {
  classifyWorkingDirectoryRisk,
  WorkingDirectoryRiskCode,
  WorkingDirectoryRiskLevel,
} from '../../services/workingDirectoryRisk';
import type { RootState } from '../../store';
import { getCompactFolderName } from '../../utils/path';
import { emitErrorToast, emitToast } from '../../utils/toast';
import ChevronRightIcon from '../icons/ChevronRightIcon';
import ClockIcon from '../icons/ClockIcon';
import ExclamationTriangleIcon from '../icons/ExclamationTriangleIcon';
import FolderIcon from '../icons/FolderIcon';
import FolderPlusIcon from '../icons/FolderPlusIcon';
import PushPinIcon from '../icons/PushPinIcon';
import { ToastTone } from '../Toast';

// Custom tooltip for folder paths
interface PathTooltipProps {
  path: string;
  anchorRect: DOMRect | null;
  visible: boolean;
}

const PathTooltip: React.FC<PathTooltipProps> = ({ path, anchorRect, visible }) => {
  if (!visible || !anchorRect) return null;

  // Position tooltip above the item, centered
  const style: React.CSSProperties = {
    position: 'fixed',
    top: anchorRect.top - 8,
    left: anchorRect.left + anchorRect.width / 2,
    transform: 'translate(-50%, -100%)',
    maxWidth: '400px',
    zIndex: 10002,
  };

  return (
    <div
      style={style}
      className="px-3.5 py-2.5 text-[13px] leading-relaxed rounded-xl shadow-xl bg-background text-foreground border-border border break-all pointer-events-none"
    >
      {path}
    </div>
  );
};

interface FolderSelectorPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectFolder: (path: string) => void;
  anchorRef: React.RefObject<HTMLElement>;
  portal?: boolean;
  placement?: 'top' | 'bottom';
  currentDirectory?: string;
  defaultDirectory?: string;
  allowSetAsDefault?: boolean;
}

const POPOVER_WIDTH = 288; // matches w-72
const POPOVER_VIEWPORT_MARGIN = 8;

type DirectoryCheck = Awaited<ReturnType<typeof coworkService.checkWorkingDirectory>>;

const directoryCheckMessage = (check: NonNullable<DirectoryCheck>): string => {
  if (check.ok) return '';
  switch (check.issue) {
    case 'drive_root':
      return i18nService.t('workingDirectoryRiskBlockedDetail');
    case 'not_directory':
      return i18nService.t('workingDirectoryCheckNotDirectory');
    case 'unreadable':
      return i18nService.t('workingDirectoryCheckUnreadable');
    default:
      return i18nService.t('workingDirectoryCheckMissing');
  }
};

const riskCopy = (code: WorkingDirectoryRiskCode): {
  title: string;
  detail: string;
  tone: 'caution' | 'warning' | 'blocked';
} | null => {
  switch (code) {
    case WorkingDirectoryRiskCode.FilesystemRoot:
      return {
        title: i18nService.t('workingDirectoryRiskBlockedTitle'),
        detail: i18nService.t('workingDirectoryRiskBlockedDetail'),
        tone: 'blocked',
      };
    case WorkingDirectoryRiskCode.HomeDirectory:
      return {
        title: i18nService.t('workingDirectoryRiskHomeTitle'),
        detail: i18nService.t('workingDirectoryRiskHomeDetail'),
        tone: 'warning',
      };
    case WorkingDirectoryRiskCode.PersonalFolder:
      return {
        title: i18nService.t('workingDirectoryRiskPersonalTitle'),
        detail: i18nService.t('workingDirectoryRiskPersonalDetail'),
        tone: 'warning',
      };
    case WorkingDirectoryRiskCode.SystemFolder:
      return {
        title: i18nService.t('workingDirectoryRiskSystemTitle'),
        detail: i18nService.t('workingDirectoryRiskSystemDetail'),
        tone: 'warning',
      };
    case WorkingDirectoryRiskCode.SensitiveFolder:
      return {
        title: i18nService.t('workingDirectoryRiskSensitiveTitle'),
        detail: i18nService.t('workingDirectoryRiskSensitiveDetail'),
        tone: 'warning',
      };
    case WorkingDirectoryRiskCode.NetworkShare:
      return {
        title: i18nService.t('workingDirectoryRiskNetworkTitle'),
        detail: i18nService.t('workingDirectoryRiskNetworkDetail'),
        tone: 'caution',
      };
    default:
      return null;
  }
};

const FolderSelectorPopover: React.FC<FolderSelectorPopoverProps> = ({
  isOpen,
  onClose,
  onSelectFolder,
  anchorRef,
  portal = false,
  placement = 'top',
  currentDirectory = '',
  defaultDirectory = '',
  allowSetAsDefault = false,
}) => {
  const pinnedDirectories = useSelector(
    (state: RootState) => state.cowork.config.pinnedDirectories,
  );
  const [recentFolders, setRecentFolders] = useState<string[]>([]);
  const [showRecentSubmenu, setShowRecentSubmenu] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isUpdatingDefault, setIsUpdatingDefault] = useState(false);
  const [updatingPinnedPath, setUpdatingPinnedPath] = useState<string | null>(null);
  const [currentDirectoryCheck, setCurrentDirectoryCheck] = useState<DirectoryCheck>(null);
  const [defaultDirectoryCheck, setDefaultDirectoryCheck] = useState<DirectoryCheck>(null);
  const [submenuPosition, setSubmenuPosition] = useState({ top: 0, left: 0 });
  const [tooltipState, setTooltipState] = useState<{
    visible: boolean;
    path: string;
    rect: DOMRect | null;
  }>({ visible: false, path: '', rect: null });
  const [portalStyle, setPortalStyle] = useState<React.CSSProperties>({});
  const popoverRef = useRef<HTMLDivElement>(null);
  const submenuRef = useRef<HTMLDivElement>(null);
  const recentFoldersRef = useRef<HTMLDivElement>(null);
  const tooltipTimerRef = useRef<NodeJS.Timeout | null>(null);
  const submenuCloseTimerRef = useRef<NodeJS.Timeout | null>(null);

  const updatePortalPosition = useCallback(() => {
    if (!anchorRef.current) return;
    const rect = anchorRef.current.getBoundingClientRect();
    const left = Math.min(
      Math.max(rect.left, POPOVER_VIEWPORT_MARGIN),
      window.innerWidth - POPOVER_WIDTH - POPOVER_VIEWPORT_MARGIN
    );
    const nextStyle: React.CSSProperties = {
      left,
      position: 'fixed',
      width: POPOVER_WIDTH,
      zIndex: 10000,
    };

    if (placement === 'top') {
      nextStyle.bottom = window.innerHeight - rect.top + 8;
    } else {
      nextStyle.top = rect.bottom + 8;
    }

    setPortalStyle(nextStyle);
  }, [anchorRef, placement]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (tooltipTimerRef.current) {
        clearTimeout(tooltipTimerRef.current);
      }
      if (submenuCloseTimerRef.current) {
        clearTimeout(submenuCloseTimerRef.current);
      }
    };
  }, []);

  // Load recent folders when popover opens
  useLayoutEffect(() => {
    if (isOpen && portal) {
      updatePortalPosition();
    }
  }, [isOpen, portal, updatePortalPosition]);

  useEffect(() => {
    if (isOpen) {
      const loadRecentFolders = async () => {
        setIsLoading(true);
        try {
          const folders = await coworkService.getRecentCwds(10);
          setRecentFolders(folders);
        } catch (error) {
          console.error('Failed to load recent folders:', error);
          setRecentFolders([]);
        } finally {
          setIsLoading(false);
        }
      };
      loadRecentFolders();
    } else {
      setShowRecentSubmenu(false);
      // Clear tooltip and submenu timer when popover closes
      setTooltipState({ visible: false, path: '', rect: null });
      if (tooltipTimerRef.current) {
        clearTimeout(tooltipTimerRef.current);
        tooltipTimerRef.current = null;
      }
      if (submenuCloseTimerRef.current) {
        clearTimeout(submenuCloseTimerRef.current);
        submenuCloseTimerRef.current = null;
      }
    }
  }, [isOpen, portal, updatePortalPosition]);

  useEffect(() => {
    if (!isOpen) {
      setCurrentDirectoryCheck(null);
      setDefaultDirectoryCheck(null);
      return undefined;
    }
    let active = true;
    const currentPath = currentDirectory.trim();
    const defaultPath = defaultDirectory.trim();
    void Promise.all([
      currentPath ? coworkService.checkWorkingDirectory(currentPath) : Promise.resolve(null),
      defaultPath ? coworkService.checkWorkingDirectory(defaultPath) : Promise.resolve(null),
    ]).then(([currentCheck, defaultCheck]) => {
      if (!active) return;
      setCurrentDirectoryCheck(currentCheck);
      setDefaultDirectoryCheck(defaultCheck);
    }).catch((error) => {
      console.error('Failed to check working directories:', error);
      if (!active) return;
      setCurrentDirectoryCheck(null);
      setDefaultDirectoryCheck(null);
    });
    return () => {
      active = false;
    };
  }, [currentDirectory, defaultDirectory, isOpen]);

  useEffect(() => {
    if (!isOpen || !portal) return;

    window.addEventListener('resize', updatePortalPosition);
    window.addEventListener('scroll', updatePortalPosition, true);

    return () => {
      window.removeEventListener('resize', updatePortalPosition);
      window.removeEventListener('scroll', updatePortalPosition, true);
    };
  }, [isOpen, portal, updatePortalPosition]);

  // Handle click outside
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const isInsidePopover = popoverRef.current?.contains(target);
      const isInsideSubmenu = submenuRef.current?.contains(target);
      const isInsideAnchor = anchorRef.current?.contains(target);

      if (!isInsidePopover && !isInsideSubmenu && !isInsideAnchor) {
        onClose();
      }
    };

    document.addEventListener('mousedown', handleClickOutside, true);
    return () => document.removeEventListener('mousedown', handleClickOutside, true);
  }, [isOpen, onClose, anchorRef]);

  // Handle escape key
  useEffect(() => {
    if (!isOpen) return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isOpen, onClose]);

  // Calculate submenu position relative to the Recent Folders button
  useEffect(() => {
    if (showRecentSubmenu && recentFoldersRef.current) {
      const rect = recentFoldersRef.current.getBoundingClientRect();
      setSubmenuPosition({
        top: rect.top,
        left: rect.right + 4, // 4px gap
      });
    }
  }, [showRecentSubmenu]);

  const isWindowsDriveRoot = (dirPath: string): boolean => {
    if (window.electron.platform !== 'win32') return false;
    return /^[a-zA-Z]:[/\\]?$/.test(dirPath.trim());
  };

  const normalizedCurrent = currentDirectory.trim().replace(/[\\/]+$/, '');
  const normalizedDefault = defaultDirectory.trim().replace(/[\\/]+$/, '');
  const sameDirectory = Boolean(normalizedCurrent) && (
    window.electron.platform === 'win32'
      ? normalizedCurrent.toLocaleLowerCase() === normalizedDefault.toLocaleLowerCase()
      : normalizedCurrent === normalizedDefault
  );
  const currentDirectoryProblem = currentDirectoryCheck && !currentDirectoryCheck.ok
    ? directoryCheckMessage(currentDirectoryCheck)
    : '';
  const defaultDirectoryProblem = (
    defaultDirectoryCheck
    && !defaultDirectoryCheck.ok
    && normalizedDefault
    && !sameDirectory
  )
    ? directoryCheckMessage(defaultDirectoryCheck)
    : '';
  const safetyRisk = classifyWorkingDirectoryRisk(
    currentDirectory,
    window.electron.platform,
  );
  const safetyCopy = safetyRisk.level === WorkingDirectoryRiskLevel.Normal
    ? null
    : riskCopy(safetyRisk.code);

  const handleSetDefault = async () => {
    if (!currentDirectory.trim() || safetyRisk.level === WorkingDirectoryRiskLevel.Blocked) {
      return;
    }
    setIsUpdatingDefault(true);
    try {
      const updated = await coworkService.updateConfig({
        workingDirectory: currentDirectory.trim(),
      });
      emitToast(
        i18nService.t(
          updated
            ? 'workingDirectoryDefaultUpdated'
            : 'workingDirectoryDefaultFailed',
        ),
        updated ? ToastTone.Success : ToastTone.Error,
      );
      if (updated) onClose();
    } finally {
      setIsUpdatingDefault(false);
    }
  };

  const handleAddFolder = async () => {
    onClose();
    try {
      const result = await window.electron.dialog.selectDirectory();
      if (result.success && result.path) {
        if (isWindowsDriveRoot(result.path)) {
          emitErrorToast(i18nService.t('folderDriveRootNotAllowed'));
          return;
        }
        onSelectFolder(result.path);
      }
    } catch (error) {
      console.error('Failed to select directory:', error);
    }
  };

  const handleSelectRecentFolder = async (path: string) => {
    if (isWindowsDriveRoot(path)) {
      emitErrorToast(i18nService.t('folderDriveRootNotAllowed'));
      return;
    }
    const check = await coworkService.checkWorkingDirectory(path);
    if (check && !check.ok) {
      emitErrorToast(directoryCheckMessage(check));
      return;
    }
    onSelectFolder(path);
    onClose();
  };

  const handleTogglePinned = async (folder: string) => {
    if (updatingPinnedPath) return;
    setUpdatingPinnedPath(folder);
    try {
      const updated = await coworkService.updateConfig({
        pinnedDirectories: togglePinnedDirectory(
          pinnedDirectories,
          folder,
          window.electron.platform,
        ),
      });
      emitToast(
        i18nService.t(
          updated
            ? 'workingDirectoryPinnedUpdated'
            : 'workingDirectoryPinnedFailed',
        ),
        updated ? ToastTone.Success : ToastTone.Error,
      );
    } finally {
      setUpdatingPinnedPath(null);
    }
  };

  const handleMovePinned = async (
    folder: string,
    direction: PinnedDirectoryMoveDirection,
  ) => {
    if (updatingPinnedPath) return;
    setUpdatingPinnedPath(folder);
    try {
      const updated = await coworkService.updateConfig({
        pinnedDirectories: movePinnedDirectory(
          pinnedDirectories,
          folder,
          direction,
          window.electron.platform,
        ),
      });
      emitToast(
        i18nService.t(
          updated
            ? 'workingDirectoryPinnedUpdated'
            : 'workingDirectoryPinnedFailed',
        ),
        updated ? ToastTone.Success : ToastTone.Error,
      );
    } finally {
      setUpdatingPinnedPath(null);
    }
  };

  const handleFolderMouseEnter = useCallback((path: string, event: React.MouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    // Clear any existing timer
    if (tooltipTimerRef.current) {
      clearTimeout(tooltipTimerRef.current);
    }
    // Show tooltip after a short delay
    tooltipTimerRef.current = setTimeout(() => {
      setTooltipState({
        visible: true,
        path: getCompactFolderName(path, 120) || i18nService.t('noFolderSelected'),
        rect,
      });
    }, 300);
  }, []);

  const handleFolderMouseLeave = useCallback(() => {
    if (tooltipTimerRef.current) {
      clearTimeout(tooltipTimerRef.current);
      tooltipTimerRef.current = null;
    }
    setTooltipState({ visible: false, path: '', rect: null });
  }, []);

  const truncatePath = (path: string, maxLength = 40): string => {
    if (!path) return i18nService.t('noFolderSelected');
    return getCompactFolderName(path, maxLength) || i18nService.t('noFolderSelected');
  };

  const handleSubmenuMouseEnter = useCallback(() => {
    if (submenuCloseTimerRef.current) {
      clearTimeout(submenuCloseTimerRef.current);
      submenuCloseTimerRef.current = null;
    }
    setShowRecentSubmenu(true);
  }, []);

  const handleSubmenuMouseLeave = useCallback(() => {
    if (submenuCloseTimerRef.current) {
      clearTimeout(submenuCloseTimerRef.current);
    }
    submenuCloseTimerRef.current = setTimeout(() => {
      setShowRecentSubmenu(false);
      submenuCloseTimerRef.current = null;
    }, 150);
  }, []);

  if (!isOpen) return null;

  const directorySections = partitionRecentDirectories(
    recentFolders,
    pinnedDirectories,
    window.electron.platform,
  );
  const recentFolderGroups = groupRecentDirectories(directorySections.recent);
  const renderFolderRow = (folder: string, isPinned: boolean) => {
    const isBlocked = classifyWorkingDirectoryRisk(
      folder,
      window.electron.platform,
    ).level === WorkingDirectoryRiskLevel.Blocked;
    const pinLimitReached = !isPinned && directorySections.pinned.length >= MAX_PINNED_DIRECTORIES;
    const pinAction = isPinned
      ? i18nService.t('workingDirectoryUnpin')
      : pinLimitReached
        ? i18nService.t('workingDirectoryPinnedLimitReached')
        : i18nService.t('workingDirectoryPin');
    const pinnedIndex = isPinned
      ? directorySections.pinned.indexOf(folder)
      : -1;
    return (
      <div
        key={folder}
        className="flex items-center gap-1 pr-1.5 hover:bg-surface-raised transition-colors"
      >
        <button
          type="button"
          onClick={() => void handleSelectRecentFolder(folder)}
          onMouseEnter={(event) => handleFolderMouseEnter(folder, event)}
          onMouseLeave={handleFolderMouseLeave}
          className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left text-sm text-foreground"
        >
          <FolderIcon className="h-4 w-4 flex-shrink-0 text-secondary" />
          <span className="truncate">{truncatePath(folder)}</span>
        </button>
        {isPinned && (
          <>
            <button
              type="button"
              disabled={Boolean(updatingPinnedPath) || pinnedIndex <= 0}
              aria-label={`${i18nService.t('workingDirectoryMoveUp')}: ${folder}`}
              title={`${i18nService.t('workingDirectoryMoveUp')}: ${folder}`}
              onClick={() => void handleMovePinned(folder, 'up')}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-secondary transition-colors hover:bg-surface hover:text-foreground disabled:cursor-not-allowed disabled:opacity-25"
            >
              <ChevronRightIcon className="h-3 w-3 -rotate-90" />
            </button>
            <button
              type="button"
              disabled={
                Boolean(updatingPinnedPath)
                || pinnedIndex < 0
                || pinnedIndex >= directorySections.pinned.length - 1
              }
              aria-label={`${i18nService.t('workingDirectoryMoveDown')}: ${folder}`}
              title={`${i18nService.t('workingDirectoryMoveDown')}: ${folder}`}
              onClick={() => void handleMovePinned(folder, 'down')}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-secondary transition-colors hover:bg-surface hover:text-foreground disabled:cursor-not-allowed disabled:opacity-25"
            >
              <ChevronRightIcon className="h-3 w-3 rotate-90" />
            </button>
          </>
        )}
        <button
          type="button"
          disabled={Boolean(updatingPinnedPath) || isBlocked || pinLimitReached}
          aria-label={`${pinAction}: ${folder}`}
          aria-pressed={isPinned}
          title={`${pinAction}: ${folder}`}
          onClick={() => void handleTogglePinned(folder)}
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
            isPinned
              ? 'bg-primary/10 text-primary'
              : 'text-secondary hover:bg-surface hover:text-foreground'
          }`}
        >
          <PushPinIcon filled={isPinned} className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  };
  const popoverContent = (
    <>
      {/* Main popover */}
      <div
        ref={popoverRef}
        style={portal ? portalStyle : undefined}
        className={`${portal ? '' : 'absolute bottom-full left-0 mb-2'} w-72 overflow-hidden rounded-lg border border-border bg-surface shadow-lg z-50`}
      >
        {safetyCopy && (
          <div
            className={`mx-2 mt-2 flex items-start gap-2 rounded-lg border px-3 py-2.5 ${
              safetyCopy.tone === 'blocked'
                ? 'border-danger/30 bg-danger/[0.06] text-danger'
                : safetyCopy.tone === 'warning'
                  ? 'border-warning/30 bg-warning/[0.08] text-warning'
                  : 'border-border bg-surface-raised text-secondary'
            }`}
            role={safetyCopy.tone === 'blocked' ? 'alert' : 'status'}
          >
            <ExclamationTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold">{safetyCopy.title}</div>
              <p className="mt-1 text-[11px] leading-relaxed">
                {safetyCopy.detail}
              </p>
            </div>
          </div>
        )}
        {currentDirectoryProblem && (
          <div
            className="mx-2 mt-2 flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/[0.06] px-3 py-2.5 text-danger"
            role="alert"
          >
            <ExclamationTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold">
                {i18nService.t('workingDirectoryUnavailableTitle')}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed">
                {currentDirectoryProblem}
              </p>
            </div>
          </div>
        )}
        {defaultDirectoryProblem && (
          <div
            className="mx-2 mt-2 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/[0.08] text-warning"
            role="status"
          >
            <ExclamationTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold">
                {i18nService.t('workingDirectoryDefaultUnavailableTitle')}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed">
                {defaultDirectoryProblem}
              </p>
            </div>
          </div>
        )}
        {currentDirectory && allowSetAsDefault && (
          <div className="border-b border-border px-2 py-2">
            {normalizedDefault && !sameDirectory && (
              <button
                type="button"
                disabled={Boolean(defaultDirectoryProblem)}
                onClick={() => {
                  onSelectFolder(defaultDirectory);
                  onClose();
                }}
                className="flex min-h-10 w-full items-center rounded-lg px-3 text-left text-sm text-foreground hover:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-50"
              >
                {i18nService.t('workingDirectoryUseDefault')}
              </button>
            )}
            {sameDirectory ? (
              <div className="flex min-h-10 items-center rounded-lg bg-surface-raised px-3 text-xs text-secondary">
                {i18nService.t('workingDirectoryAlreadyDefault')}
              </div>
            ) : (
              <button
                type="button"
                disabled={
                  isUpdatingDefault
                  || safetyRisk.level === WorkingDirectoryRiskLevel.Blocked
                  || Boolean(currentDirectoryProblem)
                }
                onClick={() => void handleSetDefault()}
                className="flex min-h-10 w-full items-center rounded-lg px-3 text-left text-sm text-foreground hover:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isUpdatingDefault
                  ? i18nService.t('loading')
                  : i18nService.t('workingDirectorySetDefault')}
              </button>
            )}
          </div>
        )}
        {/* Add Folder option */}
        <button
          onClick={handleAddFolder}
          className="w-full flex items-center gap-3 px-3 py-2.5 text-sm text-foreground hover:bg-surface-raised transition-colors rounded-t-lg"
        >
          <FolderPlusIcon className="h-4 w-4 text-secondary" />
          <span>{i18nService.t('addFolder')}</span>
        </button>

        {/* Recent Folders option */}
        <div
          ref={recentFoldersRef}
          className="relative"
          onMouseEnter={handleSubmenuMouseEnter}
          onMouseLeave={handleSubmenuMouseLeave}
        >
          <button
            className="w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm text-foreground hover:bg-surface-raised transition-colors rounded-b-lg"
          >
            <div className="flex items-center gap-3">
              <ClockIcon className="h-4 w-4 text-secondary" />
              <span>{i18nService.t('recentFolders')}</span>
            </div>
            <ChevronRightIcon className="h-3 w-3 text-secondary" />
          </button>
        </div>
      </div>

      {/* Recent folders submenu - rendered as a portal-like fixed element */}
      {showRecentSubmenu && (
        <div
          ref={submenuRef}
          className="fixed w-64 max-h-80 overflow-y-auto rounded-lg border border-border bg-surface shadow-lg z-[10001]"
          style={{ top: submenuPosition.top, left: submenuPosition.left }}
          onMouseEnter={handleSubmenuMouseEnter}
          onMouseLeave={handleSubmenuMouseLeave}
        >
          {isLoading ? (
            <div className="px-3 py-2.5 text-sm text-secondary">
              {i18nService.t('loading')}
            </div>
          ) : directorySections.pinned.length === 0 && directorySections.recent.length === 0 ? (
            <div className="px-3 py-2.5 text-sm text-secondary">
              {i18nService.t('noRecentFolders')}
            </div>
          ) : (
            <>
              {directorySections.pinned.length > 0 && (
                <div className="border-b border-border pb-1">
                  <div className="flex items-center gap-1.5 bg-surface-raised px-3 py-1 text-[11px] font-medium text-secondary">
                    <PushPinIcon filled className="h-3 w-3" />
                    {i18nService.t('workingDirectoryPinned')}
                  </div>
                  {directorySections.pinned.map(folder => renderFolderRow(folder, true))}
                </div>
              )}
              {recentFolderGroups.map(group => (
                <div key={group.parentPath || group.label}>
                  {(directorySections.pinned.length > 0 || recentFolderGroups.length > 1) && (
                    <div className="bg-surface-raised px-3 py-1 text-[11px] font-medium text-secondary">
                      {recentFolderGroups.length > 1
                        ? group.label
                        : i18nService.t('recentFolders')}
                    </div>
                  )}
                  {group.folders.map(folder => renderFolderRow(folder, false))}
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {/* Path tooltip */}
      <PathTooltip
        path={tooltipState.path}
        anchorRect={tooltipState.rect}
        visible={tooltipState.visible}
      />
    </>
  );

  return portal ? createPortal(popoverContent, document.body) : popoverContent;
};

export default FolderSelectorPopover;

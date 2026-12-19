import {
  ArrowPathIcon,
  ArrowTopRightOnSquareIcon,
  ExclamationTriangleIcon,
  GlobeAltIcon,
} from '@heroicons/react/24/outline';
import React, { useCallback, useEffect, useRef, useState } from 'react';

import {
  type EnterpriseCustomNavigationMenu,
  getEnterpriseCustomMenuPartition,
  isSafeEnterpriseCustomMenuLoginUrl,
  resolveEnterpriseCustomMenuLabel,
} from '../../shared/enterpriseAccount/navigation';
import { i18nService } from '../services/i18n';
import ComposeIcon from './icons/ComposeIcon';
import SidebarToggleIcon from './icons/SidebarToggleIcon';
import { MAC_TRAFFIC_LIGHT_INSET_CLASS } from './window/windowZoom';

interface CustomMenuWebviewElement extends HTMLElement {
  reload?: () => void;
}

interface CustomMenuFailLoadEvent extends Event {
  errorCode?: number;
  errorDescription?: string;
  isMainFrame?: boolean;
}

interface EnterpriseCustomMenuViewProps {
  menu: EnterpriseCustomNavigationMenu;
  isSidebarCollapsed: boolean;
  isWindows: boolean;
  isMac: boolean;
  onToggleSidebar: () => void;
  onNewChat: () => void;
}

type CustomMenuErrorKind = 'page' | 'signin';

interface CustomMenuError {
  kind: CustomMenuErrorKind;
  message: string;
}

const EnterpriseCustomMenuView: React.FC<EnterpriseCustomMenuViewProps> = ({
  menu,
  isSidebarCollapsed,
  isWindows,
  isMac,
  onToggleSidebar,
  onNewChat,
}) => {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<CustomMenuError | null>(null);
  const [webviewTarget, setWebviewTarget] = useState<{
    menuId: string;
    url: string;
  } | null>(() => (
    menu.applicationId ? null : { menuId: menu.id, url: menu.url }
  ));
  const [signInRequest, setSignInRequest] = useState(0);
  const webviewRef = useRef<CustomMenuWebviewElement | null>(null);
  const webviewNodeRef = useRef<CustomMenuWebviewElement | null>(null);
  const language = i18nService.getLanguage() === 'en' ? 'en' : 'zh';
  const title = resolveEnterpriseCustomMenuLabel(menu, language);
  const webviewSrc = menu.applicationId
    ? (webviewTarget?.menuId === menu.id ? webviewTarget.url : null)
    : menu.url;

  const handleWebviewRef = useCallback((node: CustomMenuWebviewElement | null) => {
    webviewRef.current = node;
    webviewNodeRef.current = node;
  }, []);

  useEffect(() => {
    const node = webviewNodeRef.current;
    if (!node) return undefined;
    const handleReady = () => {
      setLoading(false);
      setLoadError(null);
    };
    const handleFail = (event: Event) => {
      const failEvent = event as CustomMenuFailLoadEvent;
      if (failEvent.errorCode === -3 || failEvent.isMainFrame === false) return;
      setLoading(false);
      setLoadError({
        kind: 'page',
        message: failEvent.errorDescription || i18nService.t('enterpriseCustomMenuLoadFailed'),
      });
    };
    node.addEventListener('dom-ready', handleReady);
    node.addEventListener('did-fail-load', handleFail);
    return () => {
      node.removeEventListener('dom-ready', handleReady);
      node.removeEventListener('did-fail-load', handleFail);
    };
  }, [menu.id, webviewSrc]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    if (!menu.applicationId) {
      setWebviewTarget({ menuId: menu.id, url: menu.url });
      return () => {
        active = false;
      };
    }
    setWebviewTarget(null);
    const requestLoginUrl = window.electron?.enterpriseAccount?.getCustomMenuLoginUrl;
    if (typeof requestLoginUrl !== 'function') {
      setLoading(false);
      setLoadError({
        kind: 'signin',
        message: i18nService.t('enterpriseCustomMenuSignInFailed'),
      });
      return () => {
        active = false;
      };
    }
    void requestLoginUrl(menu.id).then((result) => {
      if (!active) return;
      if (
        !result.success
        || !result.url
        || !isSafeEnterpriseCustomMenuLoginUrl(result.url, menu.url)
      ) {
        setLoading(false);
        setWebviewTarget(null);
        setLoadError({
          kind: 'signin',
          message: result.error || i18nService.t('enterpriseCustomMenuSignInFailed'),
        });
        return;
      }
      setWebviewTarget({ menuId: menu.id, url: result.url });
    }).catch(() => {
      if (!active) return;
      setLoading(false);
      setWebviewTarget(null);
      setLoadError({
        kind: 'signin',
        message: i18nService.t('enterpriseCustomMenuSignInFailed'),
      });
    });
    return () => {
      active = false;
    };
  }, [menu.applicationId, menu.id, menu.url, signInRequest]);

  const reload = () => {
    setLoadError(null);
    setLoading(true);
    if (menu.applicationId) {
      setWebviewTarget(null);
      setSignInRequest(current => current + 1);
      return;
    }
    webviewRef.current?.reload?.();
  };

  const openExternal = () => {
    void window.electron?.shell?.openExternal(menu.url);
  };

  return (
    <div data-enterprise-custom-menu-view={menu.id} className="relative z-10 flex h-full flex-col bg-background">
      <header className="draggable flex h-12 shrink-0 items-center justify-between border-b border-border px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          {isSidebarCollapsed && !isWindows && (
            <div className={`non-draggable flex items-center gap-1 ${isMac ? MAC_TRAFFIC_LIGHT_INSET_CLASS : ''}`}>
              <button
                type="button"
                onClick={onToggleSidebar}
                aria-label={i18nService.t('expand')}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-surface-raised"
              >
                <SidebarToggleIcon className="h-4 w-4" isCollapsed={true} />
              </button>
              <button
                type="button"
                onClick={onNewChat}
                aria-label={i18nService.t('newChat')}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-surface-raised"
              >
                <ComposeIcon className="h-4 w-4" />
              </button>
            </div>
          )}
          <div className="flex min-w-0 items-center gap-2">
            {menu.icon
              ? <img src={menu.icon} alt="" className="h-[18px] w-[18px] shrink-0 rounded object-contain" />
              : <GlobeAltIcon className="h-[18px] w-[18px] shrink-0 text-secondary" />}
            <h1 className="truncate text-sm font-semibold text-foreground">{title}</h1>
          </div>
        </div>
        <div className="non-draggable flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={reload}
            aria-label={i18nService.t('enterpriseCustomMenuReload')}
            title={i18nService.t('enterpriseCustomMenuReload')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
          >
            <ArrowPathIcon className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={openExternal}
            aria-label={i18nService.t('enterpriseCustomMenuOpenExternal')}
            title={i18nService.t('enterpriseCustomMenuOpenExternal')}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs text-secondary transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
          >
            <ArrowTopRightOnSquareIcon className="h-4 w-4" />
            <span className="hidden sm:inline">{i18nService.t('enterpriseCustomMenuOpenExternal')}</span>
          </button>
        </div>
      </header>

      {menu.description && (
        <div className="shrink-0 border-b border-border bg-surface-muted px-4 py-1.5 text-[11px] text-secondary">
          {menu.description}
        </div>
      )}

      <div className="relative min-h-0 flex-1 bg-background">
        {webviewSrc && !loadError && React.createElement('webview', {
          key: `${menu.id}:${webviewSrc}`,
          ref: handleWebviewRef,
          src: webviewSrc,
          partition: getEnterpriseCustomMenuPartition(menu.id),
          className: 'h-full w-full',
          allowpopups: 'true',
        })}
        {loading && !loadError && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background">
            <div className="flex items-center gap-2 text-xs text-secondary">
              <ArrowPathIcon className="h-4 w-4 animate-spin" />
              {i18nService.t('enterpriseCustomMenuLoading')}
            </div>
          </div>
        )}
        {loadError && (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-amber-400/15 text-amber-600 dark:text-amber-400">
              <ExclamationTriangleIcon className="h-5 w-5" />
            </span>
            <h2 className="mt-3 text-sm font-medium text-foreground">
              {loadError.kind === 'signin'
                ? i18nService.t('enterpriseCustomMenuSignInFailed')
                : i18nService.t('enterpriseCustomMenuLoadFailed')}
            </h2>
            <p className="mt-1 max-w-md text-xs text-secondary">{loadError.message}</p>
            {loadError.kind === 'signin' && (
              <p className="mt-1 max-w-md text-[11px] text-tertiary">
                {i18nService.t('enterpriseCustomMenuSignInHelp')}
              </p>
            )}
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={reload}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-action px-3 text-xs font-medium text-action-foreground"
              >
                <ArrowPathIcon className="h-3.5 w-3.5" />
                {i18nService.t('enterpriseCustomMenuRetry')}
              </button>
              <button
                type="button"
                onClick={openExternal}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-xs text-secondary"
              >
                <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />
                {i18nService.t('enterpriseCustomMenuOpenExternal')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default EnterpriseCustomMenuView;

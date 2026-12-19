import { ArrowPathIcon, ChevronRightIcon, QuestionMarkCircleIcon } from '@heroicons/react/24/outline';
import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useSelector } from 'react-redux';

import { FeedbackUiEvent } from '../../shared/feedback/constants';
import logoutIconUrl from '../assets/icons/logout.svg';
import usageOverviewIconUrl from '../assets/icons/usage-overview.svg';
import { EnterpriseAccountMenu } from '../features/enterpriseAccount/components/EnterpriseAccountMenu';
import { selectEnterpriseAccountContext } from '../features/enterpriseAccount/selectors';
import {
  type AccountMenuMoreLink,
  accountMenuMoreStore,
  getAccountMenuMoreNodes,
} from '../services/accountMenuMore';
import { authService } from '../services/auth';
import { BrowserLoginStatus } from '../services/browserLoginSession';
import { getEnterpriseConsoleRouteUrl } from '../services/enterpriseConsole';
import { i18nService } from '../services/i18n';
import { LogReporterAction, reportYdAnalyzer } from '../services/logReporter';
import type { RootState } from '../store';
import AccountAvatar from './AccountAvatar';
import { AccountConnectionNotice } from './AccountConnectionNotice';
import { AccountConnectionState, getAccountConnectionState } from './accountConnectionState';
import { AccountMenuMoreEntry } from './AccountMenuMoreEntry';
import { type AccountPlanAnalyticsContext, getAccountMenuDisplayName } from './accountMenuState';
import UserAvatarIcon from './icons/UserAvatarIcon';
import BrowserLoginStatusCard from './login/BrowserLoginStatusCard';
import { useBrowserLoginSession } from './login/useBrowserLoginSession';
import LogoutConfirmDialog from './LogoutConfirmDialog';

const ACCOUNT_MENU_ANALYTICS_SOURCE = 'home_account_menu';

const reportAccountMenuAction = (
  actionType: string,
  options: {
    accountMode?: AccountPlanAnalyticsContext['accountMode'];
    errorCode?: string;
    hasCredits?: boolean;
    isLoggedIn?: boolean;
    result?: 'success' | 'failed';
  } = {},
): void => {
  console.debug('[LoginButton] reporting account menu analytics');
  void reportYdAnalyzer({
    action: LogReporterAction.AccountMenuAction,
    source: ACCOUNT_MENU_ANALYTICS_SOURCE,
    actionType,
    accountMode: options.accountMode,
    errorCode: options.errorCode,
    result: options.result,
    isLoggedIn: options.isLoggedIn ?? true,
    hasCredits: options.hasCredits,
  });
};

const formatCredits = (value: number): string => (
  new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value)
);

interface AccountMenuActionProps {
  icon: React.ReactNode;
  label: string;
  trailing?: React.ReactNode;
  title?: string;
  onClick: () => void;
}

const AccountMenuAction: React.FC<AccountMenuActionProps> = ({
  icon,
  label,
  trailing,
  title,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    title={title}
    className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-[13px] text-foreground transition-colors hover:bg-surface-raised"
  >
    <span className="flex h-4 w-4 shrink-0 items-center justify-center">{icon}</span>
    <span className="min-w-0 flex-1 truncate">{label}</span>
    {trailing}
  </button>
);

const AccountMenuSeparator: React.FC = () => <div className="my-1 border-t border-border" />;

const PortalMenuIcon: React.FC<{ src: string }> = ({ src }) => (
  <img src={src} alt="" className="h-4 w-4 shrink-0 dark:invert" aria-hidden="true" />
);

const PointsStackIcon: React.FC = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="3 3 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    className="h-4 w-4 shrink-0 text-foreground"
    aria-hidden="true"
  >
    <ellipse cx="12" cy="7.75" rx="5.75" ry="2.5" />
    <path d="M6.25 7.75V12.25C6.25 13.63 8.82 14.75 12 14.75C15.18 14.75 17.75 13.63 17.75 12.25V7.75" />
    <path d="M6.25 12.25V16.25C6.25 17.63 8.82 18.75 12 18.75C15.18 18.75 17.75 17.63 17.75 16.25V12.25" />
  </svg>
);

interface UserMenuProps {
  onClose: () => void;
}

const UserMenu: React.FC<UserMenuProps> = ({ onClose }) => {
  const user = useSelector((state: RootState) => state.auth.user);
  const profileSummary = useSelector((state: RootState) => state.auth.profileSummary);
  const accessState = useSelector((state: RootState) => state.auth.accessState);
  const connectionState = useSelector((state: RootState) => getAccountConnectionState(state.auth));
  const isEn = i18nService.getLanguage() === 'en';
  const [summaryLoading, setSummaryLoading] = useState(!connectionState);
  const [moreMenuState, setMoreMenuState] = useState(() => accountMenuMoreStore.getCached());
  const [moreMenuLoading, setMoreMenuLoading] = useState(() => !accountMenuMoreStore.hasLoaded());
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const refreshProfileSummary = useCallback(async () => {
    setSummaryLoading(true);
    try {
      await authService.recoverAccount();
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!connectionState) void refreshProfileSummary();
  }, [connectionState, refreshProfileSummary]);

  useEffect(() => {
    let cancelled = false;
    void accountMenuMoreStore.load().then((state) => {
      if (cancelled) return;
      setMoreMenuState(state);
      setMoreMenuLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const openPortalUrl = async (url: string) => {
    await window.electron.shell.openExternal(url);
    onClose();
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await authService.logout();
      reportAccountMenuAction('logout', { result: 'success' });
      onClose();
    } catch (error) {
      reportAccountMenuAction('logout', { result: 'failed' });
      throw error;
    } finally {
      setLoggingOut(false);
      setLogoutConfirmOpen(false);
    }
  };

  const handleCreditsDetail = async () => {
    if (!profileSummary) {
      if (summaryLoading) return;
      reportAccountMenuAction('retry_profile_summary');
      await refreshProfileSummary();
      return;
    }
    const url = await getEnterpriseConsoleRouteUrl('usage');
    if (!url) return;
    await openPortalUrl(url);
    reportAccountMenuAction('open_credits_detail', { result: 'success' });
  };

  const handleUsageOverview = async () => {
    const url = await getEnterpriseConsoleRouteUrl('usage');
    if (!url) return;
    await openPortalUrl(url);
    reportAccountMenuAction('open_usage_overview', { result: 'success' });
  };

  const handleMoreLink = async (link: AccountMenuMoreLink) => {
    const actionType = `open_more_${link.key}`;
    try {
      const result = await window.electron.shell.openExternal(link.url);
      if (!result.success) {
        reportAccountMenuAction(actionType, {
          errorCode: 'open_external_failed',
          result: 'failed',
        });
        return;
      }
      onClose();
      reportAccountMenuAction(actionType, { result: 'success' });
    } catch {
      reportAccountMenuAction(actionType, { errorCode: 'unknown', result: 'failed' });
    }
  };

  const totalCredits = profileSummary?.totalCreditsRemaining ?? 0;
  const creditsUnavailable = !profileSummary && (!summaryLoading || Boolean(connectionState));
  const creditsTrailingContent = profileSummary ? (
    <>
      {formatCredits(totalCredits)}
      <ChevronRightIcon className="h-3.5 w-3.5 text-secondary" />
    </>
  ) : summaryLoading && !connectionState ? (
    <ArrowPathIcon className="h-3.5 w-3.5 animate-spin text-secondary" />
  ) : (
    <>
      <span className="text-secondary">--</span>
      <ArrowPathIcon className="h-3.5 w-3.5 text-secondary" />
    </>
  );
  const accountName = getAccountMenuDisplayName({
    fallback: i18nService.t('myAccount'),
    profileNickname: profileSummary?.nickname,
    userNickname: user?.nickname,
    userDisplayName: user?.displayName,
    userName: user?.name,
    userPhone: user?.phone,
  });
  const departmentName = user?.departmentName?.trim()
    || i18nService.t('directoryUnassignedDepartment');
  const moreMenuNodes = getAccountMenuMoreNodes(moreMenuState, isEn);

  return (
    <div className="absolute bottom-full left-[-0.5rem] z-50 mb-1 max-h-[calc(100vh-4rem)] w-[14.5rem] overflow-x-hidden overflow-y-auto rounded-xl border border-border bg-surface shadow-popover popover-enter">
      <div className="border-b border-border px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <AccountAvatar
            name={accountName}
            src={user?.avatarUrl}
            className="h-8 w-8 text-xs"
          />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium text-foreground">{accountName}</div>
            {user && (
              <div className="mt-0.5 truncate text-xs text-secondary">{departmentName}</div>
            )}
          </div>
        </div>
        {connectionState && (
          <AccountConnectionNotice state={connectionState} className="mt-2 w-full text-xs" />
        )}
      </div>

      <div className="py-1">
        <AccountMenuAction
          icon={<PointsStackIcon />}
          label={i18nService.t('authCreditsRemaining')}
          title={creditsUnavailable ? i18nService.t('authCreditsUnavailableRetry') : undefined}
          trailing={(
            <span className="ml-auto flex shrink-0 items-center gap-1 text-xs font-medium text-foreground">
              {creditsTrailingContent}
            </span>
          )}
          onClick={() => void handleCreditsDetail()}
        />
        <AccountMenuAction
          icon={<PortalMenuIcon src={usageOverviewIconUrl} />}
          label={i18nService.t('authUsageOverview')}
          onClick={() => void handleUsageOverview()}
        />
        <AccountMenuAction
          icon={(
            <QuestionMarkCircleIcon
              className="h-4 w-4 shrink-0 text-foreground"
              aria-hidden="true"
            />
          )}
          label={i18nService.t('feedbackTitle')}
          onClick={() => {
            onClose();
            window.dispatchEvent(new Event(FeedbackUiEvent.Open));
          }}
        />
        <AccountMenuMoreEntry
          title={i18nService.t('authMoreMenu')}
          emptyText={i18nService.t('authMoreMenuEmpty')}
          nodes={moreMenuNodes}
          loading={moreMenuLoading}
          onOpenLink={handleMoreLink}
        />
      </div>

      <AccountMenuSeparator />

      <div className="py-1">
        <AccountMenuAction
          icon={<PortalMenuIcon src={logoutIconUrl} />}
          label={i18nService.t('authLogout')}
          onClick={() => setLogoutConfirmOpen(true)}
        />
      </div>
      {logoutConfirmOpen && (
        <LogoutConfirmDialog
          isLoggingOut={loggingOut}
          loginRequired={Boolean(accessState?.loginRequired)}
          onCancel={() => setLogoutConfirmOpen(false)}
          onConfirm={() => void handleLogout()}
        />
      )}
    </div>
  );
};

interface LoginButtonProps {
  onActivate?: () => void;
  dismissMenu?: boolean;
}

const LoginButton: React.FC<LoginButtonProps> = ({
  onActivate,
  dismissMenu = false,
}) => {
  const {
    accountGeneration,
    isLoggedIn,
    isLoading,
    ownerAccountKey,
    sessionStatus,
    user,
  } = useSelector((state: RootState) => state.auth);
  const profileSummary = useSelector((state: RootState) => state.auth.profileSummary);
  const connectionState = getAccountConnectionState({ isLoading, isLoggedIn, sessionStatus });
  const enterpriseAccountContext = useSelector(selectEnterpriseAccountContext);
  const [showMenu, setShowMenu] = useState(false);
  const [loginStarting, setLoginStarting] = useState(false);
  const loginStartingRef = useRef(false);
  const loginSession = useBrowserLoginSession();
  const containerRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    if (!dismissMenu) return;
    setShowMenu(false);
  }, [dismissMenu]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setShowMenu(false);
  }, [accountGeneration, isLoggedIn, ownerAccountKey]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target;
      const isEnterpriseAccountFlyout = target instanceof Element
        && target.closest('[data-enterprise-account-flyout="true"]') !== null;
      const isAccountMenuFlyout = target instanceof Element
        && target.closest('[data-account-menu-flyout="true"]') !== null;
      const isInsideModal = target instanceof Element
        && target.closest('[data-app-modal]') !== null;
      if (
        containerRef.current
        && !containerRef.current.contains(target as Node)
        && !isEnterpriseAccountFlyout
        && !isAccountMenuFlyout
        && !isInsideModal
      ) {
        setShowMenu(false);
      }
    };
    if (!showMenu) return undefined;
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showMenu]);

  const prefetchMenu = useCallback(() => {
    if (isLoggedIn && !enterpriseAccountContext) accountMenuMoreStore.prefetch();
  }, [enterpriseAccountContext, isLoggedIn]);

  const handleLogin = async () => {
    if (loginStartingRef.current) return;
    loginStartingRef.current = true;
    setLoginStarting(true);
    try {
      const result = await authService.login();
      reportAccountMenuAction('login', {
        isLoggedIn: false,
        result: result.success ? 'success' : 'failed',
        errorCode: result.success ? undefined : (result.reason ?? 'unknown'),
      });
    } catch {
      reportAccountMenuAction('login', { isLoggedIn: false, result: 'failed' });
      throw new Error('Login failed');
    } finally {
      loginStartingRef.current = false;
      if (mountedRef.current) setLoginStarting(false);
    }
  };

  const handleClick = async () => {
    if (isLoading) return;
    onActivate?.();
    if (connectionState || isLoggedIn) {
      setShowMenu(current => !current);
      if (isLoggedIn) {
        reportAccountMenuAction(showMenu ? 'close_menu' : 'open_menu', {
          hasCredits: Boolean(user),
        });
      }
      return;
    }
    setShowMenu(false);
    await handleLogin();
  };

  const loginSessionActive = !isLoggedIn && !connectionState && loginSession !== null;
  const loginOpening = loginStarting || (loginSessionActive && (
    loginSession.status === BrowserLoginStatus.Opening
    || loginSession.status === BrowserLoginStatus.Verifying
  ));
  const loginInProgress = loginOpening
    || (loginSessionActive && loginSession.status === BrowserLoginStatus.Waiting);
  const loginStatusCardVisible = loginSessionActive
    && (loginSession.status !== BrowserLoginStatus.Opening || loginSession.url !== null);
  const loginButtonTitle = (() => {
    if (connectionState) {
      return i18nService.t(isLoading ? 'authRestoringSession' : 'authConnectionUnavailable');
    }
    if (loginOpening) return i18nService.t('loginStarting');
    if (loginInProgress) return i18nService.t('browserLoginWaitingTitle');
    return undefined;
  })();
  const accountName = getAccountMenuDisplayName({
    fallback: i18nService.t('myAccount'),
    profileNickname: profileSummary?.nickname,
    userNickname: user?.nickname,
    userDisplayName: user?.displayName,
    userName: user?.name,
    userPhone: user?.phone,
  });
  const departmentName = user?.departmentName?.trim()
    || i18nService.t('directoryUnassignedDepartment');

  return (
    <div ref={containerRef} className="relative w-full min-w-0">
      <button
        type="button"
        onClick={() => void handleClick()}
        onFocus={prefetchMenu}
        onPointerEnter={prefetchMenu}
        disabled={isLoading || loginOpening}
        aria-busy={isLoading || loginInProgress}
        title={loginButtonTitle}
        className="lobster-sidebar-account inline-flex h-11 w-full min-w-0 cursor-pointer items-center justify-start gap-2.5 rounded-[10px] px-2 py-1.5 text-left text-[length:var(--lobster-text-sidebarCompact)] font-medium text-foreground/90 transition-colors hover:text-foreground"
      >
        {isLoggedIn || connectionState ? (
          <>
            <AccountAvatar
              name={accountName}
              src={user?.avatarUrl}
              className="h-7 w-7 text-xs"
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold leading-4 text-foreground">
                {accountName}
              </span>
              {user && (
                <span className="mt-0.5 block truncate text-[11px] font-normal leading-4 text-secondary">
                  {departmentName}
                </span>
              )}
            </span>
            {connectionState === AccountConnectionState.Restoring && (
              <ArrowPathIcon className="ml-auto h-3.5 w-3.5 shrink-0 animate-spin text-secondary" />
            )}
          </>
        ) : (
          <>
            {loginInProgress ? (
              <ArrowPathIcon className="h-4 w-4 shrink-0 animate-spin text-secondary" />
            ) : (
              <UserAvatarIcon className="h-4 w-4 shrink-0" />
            )}
            {i18nService.t(loginInProgress ? 'browserLoginWaitingLabel' : 'login')}
          </>
        )}
      </button>
      {loginStatusCardVisible && (
        <BrowserLoginStatusCard
          session={loginSession}
          onRetry={() => void handleLogin()}
          onDismiss={() => {
            void authService.cancelLogin();
          }}
        />
      )}
      {showMenu && !isLoggedIn && connectionState && (
        <div className="absolute bottom-full left-0 z-50 mb-1 w-64 rounded-xl border border-border bg-surface p-3 shadow-popover">
          <AccountConnectionNotice state={connectionState} className="w-full text-xs" />
        </div>
      )}
      {showMenu && isLoggedIn && (
        enterpriseAccountContext ? (
          <EnterpriseAccountMenu
            context={enterpriseAccountContext}
            onClose={() => setShowMenu(false)}
          />
        ) : (
          <UserMenu onClose={() => setShowMenu(false)} />
        )
      )}
    </div>
  );
};

export default LoginButton;

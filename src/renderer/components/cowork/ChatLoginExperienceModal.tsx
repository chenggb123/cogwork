import '../login/loginIntroduction.css';

import { ExclamationTriangleIcon, XMarkIcon } from '@heroicons/react/24/outline';
import React, { useEffect, useId, useRef } from 'react';

import { BrowserLoginStatus } from '../../services/browserLoginSession';
import { i18nService } from '../../services/i18n';
import Modal from '../common/Modal';
import LoginShowcase from '../login/LoginShowcase';
import { useBrowserLoginSession, useCopyLoginLink } from '../login/useBrowserLoginSession';

interface ChatLoginExperienceModalProps {
  loginPending: boolean;
  onClose: () => void;
  onStart: () => void;
  children?: React.ReactNode;
  showcasePaused?: boolean;
  hideClose?: boolean;
  dismissOnBackdrop?: boolean;
  allowEscape?: boolean;
}

const ChatLoginExperienceModal: React.FC<ChatLoginExperienceModalProps> = ({
  loginPending,
  onClose,
  onStart,
  children,
  showcasePaused = false,
  hideClose = false,
  dismissOnBackdrop = true,
  allowEscape = true,
}) => {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const loginSession = useBrowserLoginSession();
  const { copied, copy } = useCopyLoginLink('login_introduction');
  // A successful handoff closes this modal; only a failed one stays here.
  const openFailedUrl = loginSession?.status === BrowserLoginStatus.OpenFailed ? loginSession.url : null;

  // A state transition can remove the focused action. Keep keyboard navigation
  // in the dialog when that happens, without moving focus from another modal.
  useEffect(() => {
    if (document.activeElement === document.body) dialogRef.current?.focus();
  }, [children, hideClose, loginPending]);

  return (
    <Modal
      onClose={() => { if (dismissOnBackdrop) onClose(); }}
      onEscape={onClose}
      escapeDisabled={!allowEscape}
      ariaLabelledby={children ? undefined : titleId}
      ariaLabel={children ? i18nService.t('welcomeTitle') : undefined}
      overlayClassName="login-introduction-overlay draggable fixed inset-0 z-[10050] flex items-center justify-center pt-6"
      className="login-introduction-card non-draggable relative overflow-hidden rounded-[20px] bg-surface text-foreground"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="login-introduction-content grid h-full outline-none"
      >
        <LoginShowcase paused={showcasePaused} />
        <div className={`login-introduction-welcome flex min-w-0 flex-col justify-between${children ? ' login-introduction-first-run' : ''}`}>
          {children ?? <>
            <div className="relative isolate">
              <div className="login-introduction-glow" aria-hidden="true" />
              <h1 id={titleId} className="login-introduction-heading font-semibold leading-[1.3]">
                <span className="block">{i18nService.t('chatLoginExperienceTitlePrefix')}</span>
                <span className="login-introduction-brand mt-3.5 flex items-center gap-2 font-bold tracking-[-1px]">
                  <img
                    src="logo.png"
                    alt=""
                    width={28}
                    height={28}
                    className="shrink-0 select-none rounded-lg"
                    draggable={false}
                  />
                  Cogwork
                </span>
              </h1>
            </div>
            <div className="relative">
              <p className="mb-4 text-[17px] font-medium leading-[1.5] text-primary">
                {i18nService.t('loginIntroductionPromo')}
              </p>
              <button
                type="button"
                onClick={onStart}
                disabled={loginPending}
                className="inline-flex h-12 w-full items-center justify-center rounded-[10px] border border-action bg-action px-4 text-base font-semibold text-action-foreground transition-colors hover:bg-action-hover disabled:cursor-wait disabled:opacity-60 motion-reduce:transition-none"
              >
                {i18nService.t(loginPending ? 'chatLoginExperienceStarting' : 'sidebarLoginNow')}
              </button>
              {openFailedUrl && !loginPending && (
                <p role="status" className="absolute inset-x-0 top-full mt-3 flex items-center justify-center gap-1.5 text-[13px] leading-5 text-muted">
                  <ExclamationTriangleIcon className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                  <span>
                    {i18nService.t('browserLoginOpenFailedInline')}
                    <button
                      type="button"
                      onClick={() => void copy(openFailedUrl)}
                      className="font-medium text-foreground underline decoration-border underline-offset-[3px] transition-colors hover:decoration-foreground"
                    >
                      {i18nService.t(copied ? 'copied' : 'browserLoginCopyLoginLink')}
                    </button>
                  </span>
                </p>
              )}
            </div>
          </>}
        </div>
        {!hideClose && <button
          type="button"
          onClick={onClose}
          aria-label={i18nService.t('loginIntroductionSkip')}
          title={i18nService.t('loginIntroductionSkip')}
          className="absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-[10px] text-secondary transition-colors hover:bg-surface-raised hover:text-foreground motion-reduce:transition-none"
        >
          <XMarkIcon className="h-5 w-5" aria-hidden="true" />
        </button>}
      </div>
    </Modal>
  );
};

export default ChatLoginExperienceModal;

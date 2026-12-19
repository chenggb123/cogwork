import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import React, { useId } from 'react';

import { i18nService } from '../services/i18n';
import Modal from './common/Modal';
import { MODAL_OVERLAY_CONFIRM_CLASS, MODAL_SURFACE_CLASS } from './ui/overlayStyles';

interface LogoutConfirmDialogProps {
  isLoggingOut: boolean;
  loginRequired?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

const LogoutConfirmDialog: React.FC<LogoutConfirmDialogProps> = ({
  isLoggingOut,
  loginRequired = false,
  onCancel,
  onConfirm,
}) => {
  const titleId = useId();
  const descriptionId = useId();
  const handleCancel = () => {
    if (!isLoggingOut) onCancel();
  };

  return (
    <Modal
      onClose={handleCancel}
      onEscape={handleCancel}
      escapeDisabled={isLoggingOut}
      role="alertdialog"
      ariaLabelledby={titleId}
      ariaDescribedby={descriptionId}
      overlayClassName={MODAL_OVERLAY_CONFIRM_CLASS}
      className={`modal-content w-full max-w-sm overflow-hidden ${MODAL_SURFACE_CLASS}`}
    >
      <div>
        <div className="flex items-start gap-3 px-5 py-4">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-raised text-warning">
            <ExclamationTriangleIcon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-semibold text-foreground">
              {i18nService.t('authLogoutConfirmTitle')}
            </h2>
            <p id={descriptionId} className="mt-1.5 text-sm leading-5 text-secondary">
              {i18nService.t(
                loginRequired ? 'authLogoutConfirmMessageForced' : 'authLogoutConfirmMessage',
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-4">
          <button
            type="button"
            autoFocus
            onClick={handleCancel}
            disabled={isLoggingOut}
            className="rounded-lg px-4 py-2 text-sm font-medium text-secondary transition-colors hover:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-50"
          >
            {i18nService.t('cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isLoggingOut}
            className="rounded-lg bg-destructive px-4 py-2 text-sm font-medium text-destructive-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {i18nService.t('authLogout')}
          </button>
        </div>
      </div>
    </Modal>
  );
};

export default LogoutConfirmDialog;

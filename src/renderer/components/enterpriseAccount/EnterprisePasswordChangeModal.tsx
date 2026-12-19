import { KeyIcon, ShieldCheckIcon } from '@heroicons/react/24/outline';
import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';

import { authService } from '../../services/auth';
import { i18nService } from '../../services/i18n';
import {
  PasswordChangeValidationCode,
  validatePasswordChangeForm,
} from '../../services/passwordChangeValidation';
import type { RootState } from '../../store';
import Modal from '../common/Modal';
import {
  INLINE_ERROR_CLASS,
  MODAL_OVERLAY_CRITICAL_CLASS,
  MODAL_SURFACE_CLASS,
} from '../ui/overlayStyles';

const validationKeys: Record<PasswordChangeValidationCode, string> = {
  current_required: 'enterprisePasswordChangeCurrentRequired',
  too_short: 'enterprisePasswordChangeTooShort',
  too_long: 'enterprisePasswordChangeTooLong',
  same_as_current: 'enterprisePasswordChangeSame',
  too_weak: 'enterprisePasswordChangeWeak',
  confirm_mismatch: 'enterprisePasswordChangeMismatch',
};

interface EnterprisePasswordChangeModalProps {
  open?: boolean;
  onClose?: () => void;
}

const EnterprisePasswordChangeModal: React.FC<EnterprisePasswordChangeModalProps> = ({
  open = false,
  onClose,
}) => {
  const user = useSelector((state: RootState) => state.auth.user);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const mandatory = Boolean(user?.passwordChangeRequired);
  const visible = mandatory || open;

  useEffect(() => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setError('');
    setSubmitting(false);
    setSigningOut(false);
  }, [user?.id, visible]);

  if (!visible) return null;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting || signingOut) return;
    const validation = validatePasswordChangeForm({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    if (validation) {
      setError(i18nService.t(validationKeys[validation]));
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const result = await authService.changePassword(currentPassword, newPassword);
      if (!result.success) {
        setError(
          result.error?.toLowerCase().includes('current password')
            ? i18nService.t('enterprisePasswordChangeCurrentIncorrect')
            : result.error || i18nService.t('enterprisePasswordChangeFailed'),
        );
      } else if (!mandatory) {
        onClose?.();
      }
    } catch {
      setError(i18nService.t('enterprisePasswordChangeFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    if (submitting || signingOut) return;
    setSigningOut(true);
    try {
      await authService.logout();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <Modal
      onClose={() => {
        if (!mandatory) onClose?.();
      }}
      onEscape={() => {
        if (!mandatory) onClose?.();
      }}
      escapeDisabled={mandatory || submitting || signingOut}
      ariaLabelledby="enterprise-password-change-title"
      overlayClassName={MODAL_OVERLAY_CRITICAL_CLASS}
      className={`modal-content w-full max-w-md overflow-hidden ${MODAL_SURFACE_CLASS}`}
    >
      <form onSubmit={event => void handleSubmit(event)}>
        <div className="flex items-center gap-3 border-b border-border px-5 py-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
            <ShieldCheckIcon className="h-5 w-5" />
          </div>
          <div>
            <h2 id="enterprise-password-change-title" className="text-base font-semibold text-foreground">
              {i18nService.t(
                mandatory
                  ? 'enterprisePasswordChangeTitle'
                  : 'enterprisePasswordChangeOptionalTitle',
              )}
            </h2>
            <p className="mt-0.5 text-xs leading-5 text-secondary">
              {i18nService.t(
                mandatory
                  ? 'enterprisePasswordChangeDescription'
                  : 'enterprisePasswordChangeOptionalDescription',
              )}
            </p>
          </div>
        </div>

        <div className="space-y-4 px-5 py-5">
          <div className="flex gap-2.5 rounded-xl border border-border bg-surface-raised/60 px-3 py-2.5 text-xs leading-5 text-secondary">
            <KeyIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{i18nService.t('enterprisePasswordChangeHint')}</span>
          </div>
          <label className="block text-xs font-medium text-secondary">
            {i18nService.t('enterprisePasswordChangeCurrent')}
            <input
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={event => setCurrentPassword(event.target.value)}
              disabled={submitting || signingOut}
              className="mt-1.5 h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm text-foreground outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/25"
              required
              autoFocus
            />
          </label>
          <label className="block text-xs font-medium text-secondary">
            {i18nService.t('enterprisePasswordChangeNew')}
            <input
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={event => setNewPassword(event.target.value)}
              disabled={submitting || signingOut}
              className="mt-1.5 h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm text-foreground outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/25"
              required
            />
          </label>
          <label className="block text-xs font-medium text-secondary">
            {i18nService.t('enterprisePasswordChangeConfirm')}
            <input
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={event => setConfirmPassword(event.target.value)}
              disabled={submitting || signingOut}
              className="mt-1.5 h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm text-foreground outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/25"
              required
            />
          </label>
          {error && (
            <div role="alert" className={INLINE_ERROR_CLASS}>
              {error}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-4">
          <div className="flex items-center gap-2">
            {mandatory ? (
              <button
                type="button"
                onClick={() => void handleLogout()}
                disabled={submitting || signingOut}
                className="rounded-xl px-3 py-2 text-sm font-medium text-secondary transition-colors hover:bg-surface-raised hover:text-foreground disabled:opacity-50"
              >
                {i18nService.t('enterprisePasswordChangeLogout')}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onClose?.()}
                disabled={submitting || signingOut}
                className="rounded-xl px-3 py-2 text-sm font-medium text-secondary transition-colors hover:bg-surface-raised hover:text-foreground disabled:opacity-50"
              >
                {i18nService.t('cancel')}
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={submitting || signingOut}
            className="rounded-xl bg-action px-4 py-2 text-sm font-medium text-action-foreground transition-colors hover:bg-action-hover disabled:opacity-50"
          >
            {i18nService.t(
              submitting
                ? 'enterprisePasswordChangeSubmitting'
                : 'enterprisePasswordChangeSubmit',
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
};

export default EnterprisePasswordChangeModal;

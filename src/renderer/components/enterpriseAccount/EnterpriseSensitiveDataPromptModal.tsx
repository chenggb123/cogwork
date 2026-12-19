import { ShieldExclamationIcon, XMarkIcon } from '@heroicons/react/24/outline';
import React, { useSyncExternalStore } from 'react';

import {
  SensitiveDataAction,
} from '../../../shared/enterpriseAccount/sensitiveDataPolicy';
import {
  getEnterpriseSensitiveDataPrompt,
  resolveEnterpriseSensitiveDataPrompt,
  subscribeEnterpriseSensitiveDataPrompt,
} from '../../services/enterpriseSensitiveDataPrompt';
import { i18nService } from '../../services/i18n';
import Modal from '../common/Modal';

const EnterpriseSensitiveDataPromptModal: React.FC = () => {
  const challenge = useSyncExternalStore(
    subscribeEnterpriseSensitiveDataPrompt,
    getEnterpriseSensitiveDataPrompt,
    getEnterpriseSensitiveDataPrompt,
  );
  if (!challenge) return null;

  const canAllow = challenge.allowedActions.includes(SensitiveDataAction.Allow);
  const canRedact = challenge.allowedActions.includes(SensitiveDataAction.Redact);
  const cancel = () => resolveEnterpriseSensitiveDataPrompt(null);

  return (
    <Modal
      onClose={cancel}
      onEscape={cancel}
      className="flex max-h-[82vh] w-[min(560px,calc(100vw-32px))] flex-col overflow-hidden rounded-2xl border border-border bg-surface text-foreground shadow-popover"
    >
      <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 flex-none items-center justify-center rounded-xl bg-warning/10 text-warning">
            <ShieldExclamationIcon className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-foreground">
              {i18nService.t('enterpriseSensitiveDataModalTitle')}
            </h2>
            <p className="mt-1 text-xs leading-5 text-secondary">
              {i18nService.t('enterpriseSensitiveDataModalDescription')}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={cancel}
          aria-label={i18nService.t('close')}
          className="rounded-lg p-1.5 text-secondary transition-colors hover:bg-surface-raised hover:text-foreground"
        >
          <XMarkIcon className="h-5 w-5" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <p className="text-xs font-medium text-secondary">
          {i18nService.t('enterpriseSensitiveDataMatchedRules')}
        </p>
        <div className="mt-2 divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface-raised/45">
          {challenge.matches.map(match => (
            <div className="flex items-center justify-between gap-3 px-3 py-2.5" key={match.ruleId}>
              <span className="min-w-0 truncate text-sm font-medium text-foreground">
                {match.displayName}
              </span>
              <span className="flex-none rounded-full bg-warning/10 px-2 py-0.5 text-[11px] font-medium text-warning">
                {i18nService.t('enterpriseSensitiveDataMatchCount')
                  .replace('{count}', String(match.count))}
              </span>
            </div>
          ))}
        </div>
        <p className="mt-4 rounded-xl border border-border bg-surface-raised/45 px-3 py-2.5 text-xs leading-5 text-secondary">
          {canAllow
            ? i18nService.t('enterpriseSensitiveDataChoiceDescription')
            : i18nService.t('enterpriseSensitiveDataRedactOnlyDescription')}
        </p>
        <p className="mt-2 text-[11px] leading-5 text-secondary">
          {i18nService.t('enterpriseSensitiveDataPrivacyHint')}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3">
        <button
          type="button"
          onClick={cancel}
          className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-raised"
        >
          {i18nService.t('enterpriseSensitiveDataCancelSend')}
        </button>
        {canAllow && (
          <button
            type="button"
            autoFocus={!canRedact}
            onClick={() => resolveEnterpriseSensitiveDataPrompt(SensitiveDataAction.Allow)}
            className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-raised"
          >
            {i18nService.t('enterpriseSensitiveDataSendAnyway')}
          </button>
        )}
        {canRedact && (
          <button
            type="button"
            autoFocus
            onClick={() => resolveEnterpriseSensitiveDataPrompt(SensitiveDataAction.Redact)}
            className="rounded-lg bg-action px-3 py-1.5 text-xs font-semibold text-action-foreground transition-colors hover:bg-action-hover"
          >
            {i18nService.t('enterpriseSensitiveDataRedactAndSend')}
          </button>
        )}
      </div>
    </Modal>
  );
};

export default EnterpriseSensitiveDataPromptModal;

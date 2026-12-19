import type { MigrationV2Report } from '@shared/migration/constants';
import React, { useEffect, useState } from 'react';

import { i18nService } from '@/services/i18n';
import { migrationV2Service } from '@/services/migrationV2';

import Modal from '../common/Modal';
import { MODAL_OVERLAY_CLASS, MODAL_SURFACE_CLASS } from '../ui/overlayStyles';

export const MigrationReportModal: React.FC = () => {
  const t = (key: string) => i18nService.t(key);
  const [report, setReport] = useState<MigrationV2Report | null>(null);

  useEffect(() => {
    let active = true;
    void migrationV2Service.getPendingReport().then((pending) => {
      if (active && pending) setReport(pending);
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  if (!report) return null;

  const handleDismiss = async () => {
    await migrationV2Service.dismissReport();
    setReport(null);
  };

  return (
    <Modal
      onClose={() => undefined}
      escapeDisabled
      ariaLabelledby="migration-report-title"
      overlayClassName={`${MODAL_OVERLAY_CLASS} backdrop-blur-sm`}
      className={`modal-content w-full max-w-lg p-6 ${MODAL_SURFACE_CLASS}`}
    >
        <h2 id="migration-report-title" className="text-lg font-semibold text-foreground">{t('migrationV2Title')}</h2>
        <p className="mt-1.5 text-xs text-secondary">{t('migrationV2Subtitle')}</p>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <div className="rounded-xl border border-border bg-surface-raised/40 p-2.5 text-center">
            <div className="text-lg font-semibold text-foreground">{report.summary.workspacesMigrated}</div>
            <div className="text-[11px] text-secondary">{t('migrationV2SummaryWorkspaces')}</div>
          </div>
          <div className="rounded-xl border border-border bg-surface-raised/40 p-2.5 text-center">
            <div className="text-lg font-semibold text-foreground">{report.summary.scheduledTasksMigrated}</div>
            <div className="text-[11px] text-secondary">{t('migrationV2SummaryTasks')}</div>
          </div>
          <div className="rounded-xl border border-border bg-surface-raised/40 p-2.5 text-center">
            <div className="text-lg font-semibold text-foreground">
              {(report.summary.sessionsPreSeeded ?? 0) + report.summary.sessionsPreservedForLazyBridge}
            </div>
            <div className="text-[11px] text-secondary">{t('migrationV2SummarySessions')}</div>
          </div>
        </div>

        {report.archivedModules.length > 0 && (
          <div className="mt-4">
            <h3 className="text-xs font-medium text-secondary">{t('migrationV2ArchivedTitle')}</h3>
            <ul className="mt-1.5 space-y-1 rounded-xl border border-border bg-surface-raised/30 p-2.5 text-xs text-foreground">
              {report.archivedModules.map((item, idx) => (
                <li key={`${item.category}-${idx}`} className="flex items-center justify-between gap-2">
                  <span>{item.label}</span>
                  {item.count !== undefined && (
                    <span className="font-mono text-secondary">×{item.count}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {report.reauthRequired.length > 0 && (
          <div className="mt-4">
            <h3 className="text-xs font-medium text-amber-600 dark:text-amber-400">
              {t('migrationV2ReauthTitle')}
            </h3>
            <ul className="mt-1.5 space-y-1 rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-foreground">
              {report.reauthRequired.map((item) => (
                <li key={`${item.kind}-${item.id}`}>{item.label}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => void migrationV2Service.openBackupDir()}
            className="rounded-xl border border-border px-3.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-raised"
          >
            {t('migrationV2OpenBackupBtn')}
          </button>
          <button
            type="button"
            onClick={() => void handleDismiss()}
            className="rounded-xl bg-action px-4 py-2 text-xs font-medium text-action-foreground transition-colors hover:bg-action-hover"
          >
            {t('migrationV2ConfirmBtn')}
          </button>
        </div>
    </Modal>
  );
};

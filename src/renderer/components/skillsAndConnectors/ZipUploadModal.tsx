import {
  ArrowPathIcon,
  DocumentTextIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import React, { useState } from 'react';

import { i18nService } from '../../services/i18n';
import Modal from '../common/Modal';
import {
  MODAL_OVERLAY_CONFIRM_CLASS,
  MODAL_SURFACE_CLASS,
} from '../ui/overlayStyles';

interface ZipUploadResult {
  success: boolean;
  error?: string;
}

interface ZipUploadModalProps {
  title: string;
  description: string;
  bullets: readonly string[];
  busyLabel: string;
  onClose: () => void;
  onSelect: (filePath: string) => Promise<ZipUploadResult>;
}

const ZipUploadModal: React.FC<ZipUploadModalProps> = ({
  title,
  description,
  bullets,
  busyLabel,
  onClose,
  onSelect,
}) => {
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const titleId = 'zip-upload-modal-title';

  const submitPath = async (filePath: string) => {
    const normalized = filePath.trim();
    if (!normalized) {
      setError(i18nService.t('creationUploadFileUnavailable'));
      return;
    }
    if (!normalized.toLowerCase().endsWith('.zip')) {
      setError(i18nService.t('creationUploadZipOnly'));
      return;
    }
    setError('');
    setBusy(true);
    try {
      const result = await onSelect(normalized);
      if (!result.success) {
        setError(result.error || i18nService.t('creationUploadFailed'));
        return;
      }
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : i18nService.t('creationUploadFailed'));
    } finally {
      setBusy(false);
    }
  };

  const chooseFile = async () => {
    if (busy) return;
    setError('');
    const result = await window.electron.dialog.selectFile({
      title,
      filters: [{ name: 'ZIP', extensions: ['zip'] }],
    });
    if (result.success && result.path) {
      await submitPath(result.path);
    }
  };

  return (
    <Modal
      onClose={onClose}
      escapeDisabled={busy}
      ariaLabelledby={titleId}
      overlayClassName={MODAL_OVERLAY_CONFIRM_CLASS}
      className={`w-[min(440px,calc(100vw-32px))] overflow-hidden rounded-[16px] ${MODAL_SURFACE_CLASS}`}
      ariaBusy={busy}
    >
      <div className="flex items-center justify-between px-5 pb-3 pt-5">
        <h2 id={titleId} className="m-0 text-[16px] font-semibold text-foreground">
          {title}
        </h2>
        <button
          type="button"
          disabled={busy}
          onClick={onClose}
          aria-label={i18nService.t('pluginManagerClose')}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-surface-raised hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
        >
          <XMarkIcon className="h-4 w-4" />
        </button>
      </div>

      <div className="px-5">
        <button
          type="button"
          disabled={busy}
          onClick={() => { void chooseFile(); }}
          onDragEnter={(event) => {
            event.preventDefault();
            if (!busy) setDragging(true);
          }}
          onDragOver={(event) => {
            event.preventDefault();
            if (!busy) event.dataTransfer.dropEffect = 'copy';
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              setDragging(false);
            }
          }}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            if (busy) return;
            const files = Array.from(event.dataTransfer.files);
            if (files.length !== 1) {
              setError(i18nService.t('creationUploadSingleFile'));
              return;
            }
            const file = files[0] as File & { path?: string };
            const filePath = window.electron.dialog.getPathForFile?.(file) ?? file.path ?? '';
            void submitPath(filePath);
          }}
          className={`flex min-h-[180px] w-full flex-col items-center justify-center gap-3 rounded-[14px] border border-dashed px-5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 disabled:cursor-wait ${
            dragging
              ? 'border-primary bg-primary-muted/70'
              : 'border-border-strong bg-surface hover:border-primary/40 hover:bg-surface-raised'
          }`}
        >
          {busy ? (
            <>
              <ArrowPathIcon className="h-8 w-8 animate-spin text-primary" />
              <span className="text-[13px] font-medium text-foreground">{busyLabel}</span>
            </>
          ) : (
            <>
              <DocumentTextIcon className="h-9 w-9 text-secondary" />
              <span className="text-[13px] leading-6 text-foreground">
                {description}
                <span className="ml-2 font-semibold text-primary">
                  {i18nService.t('creationUploadChooseFile')}
                </span>
              </span>
            </>
          )}
        </button>

        {error && (
          <div
            role="alert"
            className="mt-3 rounded-[10px] border border-red-500/25 bg-red-500/10 px-3 py-2 text-[12px] leading-5 text-red-700 dark:text-red-300"
          >
            {error}
          </div>
        )}
      </div>

      <ul className="m-0 grid gap-1 px-5 pb-5 pt-3 text-[12px] leading-5 text-secondary">
        {bullets.map(bullet => (
          <li key={bullet} className="flex items-start gap-2">
            <span aria-hidden="true" className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-secondary" />
            <span>{bullet}</span>
          </li>
        ))}
      </ul>
    </Modal>
  );
};

export default ZipUploadModal;

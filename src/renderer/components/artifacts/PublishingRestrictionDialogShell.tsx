import { XMarkIcon } from '@heroicons/react/24/outline';
import React, { type RefObject, useEffect, useRef } from 'react';

import Modal from '@/components/common/Modal';
import { MODAL_OVERLAY_NESTED_CLASS, MODAL_SURFACE_CLASS } from '@/components/ui/overlayStyles';
import { i18nService } from '@/services/i18n';

interface PublishingRestrictionDialogShellProps {
  titleId: string;
  descriptionId?: string;
  onClose: () => void;
  initialFocusRef?: RefObject<HTMLElement>;
  maxWidthClassName?: string;
  children: React.ReactNode;
}

/**
 * Visual and interaction shell shared only by publishing entitlement/quota
 * restrictions. Keeping it feature-scoped prevents unrelated app dialogs from
 * inheriting publishing-specific sizing or dismissal behavior.
 */
const PublishingRestrictionDialogShell: React.FC<PublishingRestrictionDialogShellProps> = ({
  titleId,
  descriptionId,
  onClose,
  initialFocusRef,
  maxWidthClassName = 'max-w-[448px]',
  children,
}) => {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const frameId = window.requestAnimationFrame(() => {
      (initialFocusRef?.current ?? closeButtonRef.current)?.focus();
    });
    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [initialFocusRef]);

  return (
    <Modal
      onClose={onClose}
      onEscape={onClose}
      ariaLabelledby={titleId}
      ariaDescribedby={descriptionId}
      overlayClassName={MODAL_OVERLAY_NESTED_CLASS}
      className={`modal-content w-full ${maxWidthClassName}`}
    >
      <div
        className={`relative max-h-[calc(100vh-2rem)] w-full overflow-y-auto ${MODAL_SURFACE_CLASS}`}
      >
        <button
          ref={closeButtonRef}
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 z-10 inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
          aria-label={i18nService.t('close')}
          title={i18nService.t('close')}
        >
          <XMarkIcon className="h-5 w-5" aria-hidden="true" />
        </button>
        {children}
      </div>
    </Modal>
  );
};

export default PublishingRestrictionDialogShell;

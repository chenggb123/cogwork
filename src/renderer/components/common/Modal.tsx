import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

import {
  createModalEscapeLayerId,
  isDismissEscapeEvent,
  isTopModalEscapeLayer,
  registerModalEscapeLayer,
  unregisterModalEscapeLayer,
} from './modalEscape';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'object',
  'embed',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

let modalScrollLockCount = 0;
let previousBodyOverflow = '';

const lockDocumentScroll = (): (() => void) => {
  if (typeof document === 'undefined') return () => undefined;
  if (modalScrollLockCount === 0) {
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  modalScrollLockCount += 1;
  return () => {
    modalScrollLockCount = Math.max(0, modalScrollLockCount - 1);
    if (modalScrollLockCount === 0) {
      document.body.style.overflow = previousBodyOverflow;
    }
  };
};

const getFocusableElements = (container: HTMLElement): HTMLElement[] => (
  Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
    .filter(element => (
      !element.hasAttribute('disabled')
      && element.getAttribute('aria-hidden') !== 'true'
      && element.getClientRects().length > 0
    ))
);

interface ModalProps {
  isOpen?: boolean;
  onClose: () => void;
  /**
   * Escape handler override. Defaults to `onClose` and runs only while this
   * modal is the topmost one, so a dialog opened inside another modal
   * dismisses itself without closing the modal behind it.
   */
  onEscape?: () => void;
  /** Keep Escape disabled for a busy or guarded state while preserving the default close behavior. */
  escapeDisabled?: boolean;
  role?: 'dialog' | 'alertdialog';
  ariaLabel?: string;
  ariaLabelledby?: string;
  ariaDescribedby?: string;
  ariaBusy?: boolean;
  className?: string;
  overlayClassName?: string;
  onClick?: React.MouseEventHandler<HTMLDivElement>;
  onKeyDown?: React.KeyboardEventHandler<HTMLDivElement>;
  children: React.ReactNode;
}

/**
 * Modal — A base modal overlay component with correct close-on-backdrop behavior.
 *
 * Only closes when the user clicks the backdrop directly (mousedown + mouseup both on backdrop).
 * Dragging text from inside the modal to outside will NOT close the modal.
 */
const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  onEscape,
  escapeDisabled = false,
  role = 'dialog',
  ariaLabel,
  ariaLabelledby,
  ariaDescribedby,
  ariaBusy,
  className,
  overlayClassName,
  onClick,
  onKeyDown,
  children,
}) => {
  const mouseDownOnBackdropRef = useRef(false);
  const dialogContentRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const wasVisibleRef = useRef(false);
  const layerIdRef = useRef<number | null>(null);
  if (layerIdRef.current === null) {
    layerIdRef.current = createModalEscapeLayerId();
  }
  const layerId = layerIdRef.current;
  const onEscapeRef = useRef<(() => void) | undefined>(onEscape ?? onClose);
  const escapeEnabled = !escapeDisabled;
  const isVisible = isOpen !== false;

  // Capture the opener before React commits an autoFocus child inside the
  // dialog. Doing this in the open effect would capture that child instead and
  // lose the trigger when the modal closes.
  if (isVisible && !wasVisibleRef.current && typeof document !== 'undefined') {
    const activeElement = document.activeElement;
    openerRef.current = activeElement instanceof HTMLElement && activeElement !== document.body
      ? activeElement
      : null;
  }
  wasVisibleRef.current = isVisible;

  useEffect(() => {
    onEscapeRef.current = onEscape ?? onClose;
  }, [onClose, onEscape]);

  useEffect(() => {
    if (!isVisible) return undefined;
    registerModalEscapeLayer(layerId);
    return () => unregisterModalEscapeLayer(layerId);
  }, [isVisible, layerId]);

  useEffect(() => {
    if (!isVisible || !escapeEnabled) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isDismissEscapeEvent(event)) return;
      if (!isTopModalEscapeLayer(layerId)) return;
      // Mark the press as handled so outer listeners keep their overlays open.
      event.preventDefault();
      onEscapeRef.current?.();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isVisible, escapeEnabled, layerId]);

  useEffect(() => {
    if (!isVisible) return undefined;
    const dialog = dialogContentRef.current;
    if (!dialog) return undefined;

    const activeElement = document.activeElement;
    if (
      activeElement instanceof HTMLElement
      && activeElement !== document.body
      && !dialog.contains(activeElement)
    ) {
      openerRef.current = activeElement;
    }
    const releaseScrollLock = lockDocumentScroll();

    if (!ariaLabel && !ariaLabelledby) {
      const heading = dialog.querySelector<HTMLElement>('h1, h2, h3, h4, [role="heading"]');
      if (heading) {
        if (!heading.id) heading.id = `app-modal-title-${layerId}`;
        dialog.setAttribute('aria-labelledby', heading.id);
      }
    }

    const focusFrame = window.requestAnimationFrame(() => {
      if (dialog.contains(document.activeElement)) return;
      const initial = dialog.querySelector<HTMLElement>(
        '[autofocus], [data-autofocus], [data-modal-autofocus]',
      ) ?? getFocusableElements(dialog)[0];
      (initial ?? dialog).focus({ preventScroll: true });
    });

    const handleTabTrap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const focusable = getFocusableElements(dialog);
      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus({ preventScroll: true });
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !dialog.contains(active)) {
          event.preventDefault();
          last.focus({ preventScroll: true });
        }
      } else if (active === last || !dialog.contains(active)) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    };
    dialog.addEventListener('keydown', handleTabTrap);

    return () => {
      window.cancelAnimationFrame(focusFrame);
      dialog.removeEventListener('keydown', handleTabTrap);
      releaseScrollLock();
      const opener = openerRef.current;
      if (opener?.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [ariaLabel, ariaLabelledby, isVisible, layerId]);

  if (!isVisible) return null;

  const modal = (
    <div
      data-app-modal
      className={overlayClassName ?? 'modal-backdrop fixed inset-0 z-50 flex items-center justify-center px-4'}
      onMouseDown={(e) => {
        // Record whether mousedown started on the backdrop (not on modal content)
        mouseDownOnBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        // Only close if both mousedown and click ended on the backdrop
        if (e.target === e.currentTarget && mouseDownOnBackdropRef.current) {
          mouseDownOnBackdropRef.current = false;
          onClose();
        }
      }}
    >
      <div
        ref={dialogContentRef}
        role={role}
        aria-modal="true"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledby}
        aria-describedby={ariaDescribedby}
        aria-busy={ariaBusy || undefined}
        tabIndex={-1}
        className={`non-draggable ${className ?? ''}`}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => { e.stopPropagation(); onClick?.(e); }}
        onKeyDown={onKeyDown}
      >
        {children}
      </div>
    </div>
  );

  if (typeof document === 'undefined') {
    return modal;
  }

  return createPortal(modal, document.body);
};

export default Modal;

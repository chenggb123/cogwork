import React from 'react';

import { i18nService } from '../../services/i18n';
import {
  clampComposerWidth,
  clearStoredComposerWidth,
  COMPOSER_WIDTH_KEYBOARD_STEP,
  DEFAULT_COMPOSER_WIDTH,
  getComposerWidthRange,
  readStoredComposerWidth,
  writeStoredComposerWidth,
} from './composerWidth';

interface ResizableComposerFrameProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  disabled?: boolean;
  contentWidthTargetRef?: React.RefObject<HTMLElement | null>;
  contentWidthVariable?: string;
}

type ResizeSide = 'left' | 'right';

const readParentContentWidth = (parent: HTMLElement): number => {
  const style = window.getComputedStyle(parent);
  const horizontalPadding = (Number.parseFloat(style.paddingLeft) || 0)
    + (Number.parseFloat(style.paddingRight) || 0);
  return Math.max(0, parent.clientWidth - horizontalPadding);
};

const ResizableComposerFrame = React.forwardRef<HTMLDivElement, ResizableComposerFrameProps>(({
  children,
  className = '',
  disabled = false,
  contentWidthTargetRef,
  contentWidthVariable = '--cowork-detail-content-width',
  ...props
}, forwardedRef) => {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const [preferredWidth, setPreferredWidth] = React.useState(readStoredComposerWidth);
  const [availableWidth, setAvailableWidth] = React.useState<number | undefined>(undefined);
  const [resizingSide, setResizingSide] = React.useState<ResizeSide | null>(null);
  const range = getComposerWidthRange(availableWidth);
  const width = clampComposerWidth(preferredWidth, availableWidth);
  const resizeHint = i18nService.t('coworkResizeComposerHint');

  const syncContentWidth = React.useCallback((nextWidth: number) => {
    const target = contentWidthTargetRef?.current;
    if (!target) return;
    target.style.setProperty(contentWidthVariable, `${nextWidth}px`);
  }, [contentWidthTargetRef, contentWidthVariable]);

  React.useEffect(() => {
    syncContentWidth(width);
  }, [syncContentWidth, width]);

  const setContainerRef = React.useCallback((node: HTMLDivElement | null) => {
    containerRef.current = node;
    if (typeof forwardedRef === 'function') {
      forwardedRef(node);
    } else if (forwardedRef) {
      forwardedRef.current = node;
    }
  }, [forwardedRef]);

  React.useEffect(() => {
    const container = containerRef.current;
    const parent = container?.parentElement;
    if (!parent) return undefined;
    const updateAvailableWidth = () => setAvailableWidth(readParentContentWidth(parent));
    updateAvailableWidth();
    const observer = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(updateAvailableWidth)
      : null;
    observer?.observe(parent);
    window.addEventListener('resize', updateAvailableWidth);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateAvailableWidth);
    };
  }, []);

  const applyWidth = React.useCallback((nextWidth: number, persist = true) => {
    const next = clampComposerWidth(nextWidth, availableWidth);
    setPreferredWidth(next);
    if (persist) writeStoredComposerWidth(next);
  }, [availableWidth]);

  const resetWidth = React.useCallback(() => {
    clearStoredComposerWidth();
    setPreferredWidth(DEFAULT_COMPOSER_WIDTH);
  }, []);

  const beginResize = React.useCallback((
    side: ResizeSide,
    event: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (disabled || event.button !== 0) return;
    const parent = containerRef.current?.parentElement;
    if (!parent) return;
    event.preventDefault();
    event.stopPropagation();

    const parentRect = parent.getBoundingClientRect();
    const parentStyle = window.getComputedStyle(parent);
    const paddingLeft = Number.parseFloat(parentStyle.paddingLeft) || 0;
    const available = readParentContentWidth(parent);
    const parentCenter = parentRect.left + paddingLeft + available / 2;
    const dragRange = getComposerWidthRange(available);
    const previousCursor = document.body.style.cursor;
    const previousUserSelect = document.body.style.userSelect;
    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';
    setResizingSide(side);

    let latestWidth = width;
    const handleMove = (moveEvent: PointerEvent) => {
      const next = clampComposerWidth(
        Math.abs(moveEvent.clientX - parentCenter) * 2,
        available,
      );
      latestWidth = Math.max(dragRange.min, Math.min(dragRange.max, next));
      setPreferredWidth(latestWidth);
      syncContentWidth(latestWidth);
    };
    const finish = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousUserSelect;
      setResizingSide(null);
      writeStoredComposerWidth(latestWidth);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  }, [disabled, syncContentWidth, width]);

  const handleKeyDown = React.useCallback((
    event: React.KeyboardEvent<HTMLDivElement>,
  ) => {
    if (disabled) return;
    let next: number | null = null;
    if (event.key === 'ArrowLeft') next = width - COMPOSER_WIDTH_KEYBOARD_STEP;
    else if (event.key === 'ArrowRight') next = width + COMPOSER_WIDTH_KEYBOARD_STEP;
    else if (event.key === 'Home') next = range.min;
    else if (event.key === 'End') next = range.max;
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    applyWidth(next);
  }, [applyWidth, disabled, range.max, range.min, width]);

  const renderHandle = (side: ResizeSide) => {
    if (disabled) return null;
    const isLeft = side === 'left';
    const isResizing = resizingSide === side;
    return (
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={resizeHint}
        aria-valuemin={range.min}
        aria-valuemax={range.max}
        aria-valuenow={width}
        tabIndex={0}
        title={resizeHint}
        data-composer-resize-handle={side}
        onPointerDown={(event) => beginResize(side, event)}
        onDoubleClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          resetWidth();
        }}
        onKeyDown={handleKeyDown}
        className={`group absolute top-1/2 z-20 flex h-16 w-4 -translate-y-1/2 cursor-ew-resize touch-none select-none items-center justify-center rounded-full outline-none ${
          isLeft ? '-left-2' : '-right-2'
        }`}
      >
        <span
          aria-hidden="true"
          className={`h-7 w-1 scale-y-90 rounded-full border border-border/80 bg-surface opacity-0 shadow-sm transition-all duration-150 group-hover:scale-y-100 group-hover:bg-surface-raised group-hover:opacity-100 group-focus-visible:scale-y-100 group-focus-visible:opacity-100 group-focus-visible:ring-2 group-focus-visible:ring-primary/35 ${
            isResizing ? 'h-10 scale-y-100 bg-primary/70 opacity-100' : ''
          }`}
        />
      </div>
    );
  };

  return (
    <div
      ref={setContainerRef}
      {...props}
      data-resizable-composer-frame="true"
      className={`relative mx-auto min-w-0 ${className}`.trim()}
      style={{ width: `${width}px`, maxWidth: '100%', ...props.style }}
    >
      {children}
      {renderHandle('left')}
      {renderHandle('right')}
    </div>
  );
});

ResizableComposerFrame.displayName = 'ResizableComposerFrame';

export default ResizableComposerFrame;

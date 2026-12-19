import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PauseIcon,
  PlayIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  type EnterpriseOperationInternalView,
  type EnterpriseOperationSlotPolicy,
  EnterpriseOperationTargetType,
  getEnterpriseOperationSlotDismissKey,
  isEnterpriseOperationSlotActive,
  resolveEnterpriseOperationSlideCopy,
  toLocalDateKey,
} from '../../shared/enterpriseAccount/operationSlot';
import { i18nService } from '../services/i18n';

interface EnterpriseSidebarOperationSlotProps {
  policy: EnterpriseOperationSlotPolicy;
  enterpriseId: number;
  hidden?: boolean;
  onVisibleChange?: (visible: boolean) => void;
  onNavigate: (view: EnterpriseOperationInternalView) => void;
}

const ROTATION_INTERVAL_MS = 5000;

const useReducedMotion = (): boolean => {
  const [reduced, setReduced] = useState(() => (
    typeof window !== 'undefined'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ));
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return reduced;
};

const EnterpriseSidebarOperationSlot: React.FC<EnterpriseSidebarOperationSlotProps> = ({
  policy,
  enterpriseId,
  hidden = false,
  onVisibleChange,
  onNavigate,
}) => {
  const [, forceLanguageRefresh] = useState(0);
  const [dateKey, setDateKey] = useState(toLocalDateKey);
  const dismissStorageKey = getEnterpriseOperationSlotDismissKey(enterpriseId, dateKey);
  const [dismissedKey, setDismissedKey] = useState<string | null>(() => {
    try {
      const initialKey = getEnterpriseOperationSlotDismissKey(enterpriseId, toLocalDateKey());
      return localStorage.getItem(initialKey) === '1' ? initialKey : null;
    } catch {
      return null;
    }
  });
  const [activeIndex, setActiveIndex] = useState(0);
  const [pausedByUser, setPausedByUser] = useState(false);
  const [interactionPaused, setInteractionPaused] = useState(false);
  const cardRef = useRef<HTMLElement | null>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => i18nService.subscribe(() => {
    forceLanguageRefresh(value => value + 1);
  }), []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setDateKey(current => {
        const next = toLocalDateKey();
        return current === next ? current : next;
      });
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      setDismissedKey(localStorage.getItem(dismissStorageKey) === '1' ? dismissStorageKey : null);
    } catch {
      setDismissedKey(null);
    }
  }, [dismissStorageKey]);

  const slideIds = useMemo(
    () => policy.slides.map(slide => slide.id).join('|'),
    [policy.slides],
  );

  useEffect(() => {
    setActiveIndex(current => (
      policy.slides.length === 0 ? 0 : Math.min(current, policy.slides.length - 1)
    ));
  }, [policy.slides.length, slideIds]);

  const active = isEnterpriseOperationSlotActive(policy, dateKey)
    && dismissedKey !== dismissStorageKey;
  const displayed = !hidden && active;
  const activeSlide = active ? policy.slides[activeIndex] ?? policy.slides[0] : null;

  useLayoutEffect(() => {
    onVisibleChange?.(displayed);
    return () => onVisibleChange?.(false);
  }, [displayed, onVisibleChange]);

  const changeSlide = useCallback((offset: number) => {
    setActiveIndex(current => {
      const count = policy.slides.length;
      if (count === 0) return 0;
      return (current + offset + count) % count;
    });
  }, [policy.slides.length]);

  useEffect(() => {
    if (
      !displayed
      || policy.slides.length <= 1
      || pausedByUser
      || interactionPaused
      || reducedMotion
    ) {
      return undefined;
    }
    const timer = window.setInterval(() => changeSlide(1), ROTATION_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [
    changeSlide,
    displayed,
    interactionPaused,
    pausedByUser,
    policy.slides.length,
    reducedMotion,
  ]);

  if (!activeSlide || !active) return null;

  const language = i18nService.getLanguage() === 'en' ? 'en' : 'zh';
  const copy = resolveEnterpriseOperationSlideCopy(activeSlide, language);
  const dismissToday = () => {
    try {
      localStorage.setItem(dismissStorageKey, '1');
    } catch {
      // The current session still hides the slot after local state updates.
    }
    setDismissedKey(dismissStorageKey);
  };

  const openActiveSlide = async () => {
    if (activeSlide.targetType === EnterpriseOperationTargetType.External) {
      await window.electron?.shell?.openExternal(activeSlide.target);
      return;
    }
    onNavigate(activeSlide.target as EnterpriseOperationInternalView);
  };

  return (
    <div
      aria-hidden={hidden || undefined}
      className={`pointer-events-none absolute inset-x-0 bottom-0 z-40 px-2.5 pb-1 transition-[opacity,transform] motion-reduce:transition-none ${
        hidden
          ? 'translate-y-2 opacity-0 duration-0'
          : 'translate-y-0 opacity-100 duration-200 ease-out'
      }`}
    >
      <section
        ref={cardRef}
        aria-roledescription="carousel"
        aria-label={i18nService.t('enterpriseOperationSlotLabel')}
        className="pointer-events-auto relative overflow-hidden rounded-xl border border-border bg-surface px-3 pb-3 pt-3 text-foreground shadow-popover"
        onMouseEnter={() => setInteractionPaused(true)}
        onMouseLeave={() => setInteractionPaused(false)}
        onFocus={() => setInteractionPaused(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setInteractionPaused(false);
          }
        }}
      >
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-primary via-primary/60 to-transparent"
        />
        <button
          type="button"
          aria-label={i18nService.t('close')}
          onClick={dismissToday}
          className="absolute right-2 top-2 inline-flex h-6 w-6 items-center justify-center rounded-md text-secondary transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
        >
          <XMarkIcon className="h-3.5 w-3.5" />
        </button>
        <div className="flex items-center justify-between gap-2 pr-6 text-[10px] font-semibold text-secondary">
          <span className="truncate">{i18nService.t('enterpriseOperationSlotLabel')}</span>
          <span className="shrink-0 tabular-nums">{activeIndex + 1} / {policy.slides.length}</span>
        </div>
        <div
          aria-live={pausedByUser || interactionPaused ? 'polite' : 'off'}
          aria-atomic="true"
        >
          <h3 className="mt-2 text-sm font-semibold leading-5 text-foreground">{copy.title}</h3>
          {copy.body && (
            <p className="mt-1 text-xs leading-[18px] text-secondary">{copy.body}</p>
          )}
        </div>
        <div className="mt-3 flex min-w-0 items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void openActiveSlide()}
            className="inline-flex min-h-7 min-w-0 items-center justify-center rounded-full bg-action px-3 text-xs font-medium text-action-foreground transition-colors hover:bg-action-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
          >
            <span className="truncate">{copy.buttonLabel}</span>
          </button>
          {policy.slides.length > 1 && (
            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                aria-label={i18nService.t('sidebarCarouselPrevious')}
                onClick={() => changeSlide(-1)}
                className="inline-flex h-6 w-6 items-center justify-center rounded-full text-secondary transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
              >
                <ChevronLeftIcon className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-pressed={pausedByUser}
                aria-label={i18nService.t(pausedByUser
                  ? 'enterpriseOperationSlotResume'
                  : 'enterpriseOperationSlotPause')}
                onClick={() => setPausedByUser(value => !value)}
                className="inline-flex h-6 w-6 items-center justify-center rounded-full text-secondary transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
              >
                {pausedByUser
                  ? <PlayIcon className="h-3 w-3" />
                  : <PauseIcon className="h-3 w-3" />}
              </button>
              <button
                type="button"
                aria-label={i18nService.t('sidebarCarouselNext')}
                onClick={() => changeSlide(1)}
                className="inline-flex h-6 w-6 items-center justify-center rounded-full text-secondary transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
              >
                <ChevronRightIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

export default EnterpriseSidebarOperationSlot;

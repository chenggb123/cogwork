import { ArrowPathIcon } from '@heroicons/react/24/outline';
import React, { useEffect, useMemo, useState } from 'react';

import { i18nService } from '../../services/i18n';
import type { LocalizedQuickAction } from '../../types/quickAction';
import { QuickActionChip, QuickActionIcon } from '../quick-actions';
import { buildDesktopHomeExamplePages } from './desktopHomeExampleData';

interface DesktopHomeExamplesProps {
  actions: LocalizedQuickAction[];
  onDraftReady: (prompt: string) => void;
}

const DesktopHomeExamples: React.FC<DesktopHomeExamplesProps> = ({
  actions,
  onDraftReady,
}) => {
  const pages = useMemo(() => buildDesktopHomeExamplePages(actions), [actions]);
  const [pageIndex, setPageIndex] = useState(0);

  useEffect(() => {
    if (pages.length === 0) {
      setPageIndex(0);
      return;
    }
    setPageIndex(current => current % pages.length);
  }, [pages.length]);

  if (pages.length === 0) return null;

  const visibleExamples = pages[pageIndex] ?? pages[0];

  return (
    <div
      data-desktop-home-examples="true"
      className="mt-[18px] flex w-full max-w-[900px] flex-wrap items-center justify-center gap-[9px]"
      aria-label={i18nService.t('desktopHomeStartTitle')}
    >
      {visibleExamples.map(example => (
        <QuickActionChip
          key={example.id}
          appearance="suggestion"
          icon={(
            <QuickActionIcon
              icon={example.icon}
              className="h-4 w-4"
            />
          )}
          iconAccentClassName="text-primary"
          label={example.label}
          onClick={() => onDraftReady(example.prompt)}
          title={example.prompt}
        />
      ))}
      {pages.length > 1 && (
        <button
          type="button"
          onClick={() => setPageIndex(current => (current + 1) % pages.length)}
          className="inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium text-secondary transition-colors hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
          aria-label={i18nService.t('desktopHomeShuffle')}
          title={i18nService.t('desktopHomeShuffle')}
        >
          <ArrowPathIcon aria-hidden="true" className="h-3.5 w-3.5" />
          {i18nService.t('desktopHomeShuffle')}
        </button>
      )}
    </div>
  );
};

export default DesktopHomeExamples;

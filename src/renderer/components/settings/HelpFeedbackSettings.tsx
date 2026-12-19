import { BookOpenIcon, ChatBubbleLeftRightIcon } from '@heroicons/react/24/outline';
import React from 'react';

import { i18nService } from '../../services/i18n';

interface HelpFeedbackSettingsProps {
  helpCenterUrl: string | null;
  onOpenHelpCenter: () => void;
  onOpenFeedback: () => void;
}

const guideSections = [
  ['helpGuideStartTitle', 'helpGuideStartBody'],
  ['helpGuideConversationTitle', 'helpGuideConversationBody'],
  ['helpGuideArtifactsTitle', 'helpGuideArtifactsBody'],
  ['helpGuideResourcesTitle', 'helpGuideResourcesBody'],
  ['helpGuidePermissionsTitle', 'helpGuidePermissionsBody'],
] as const;

const HelpFeedbackSettings: React.FC<HelpFeedbackSettingsProps> = ({
  helpCenterUrl,
  onOpenHelpCenter,
  onOpenFeedback,
}) => (
  <div className="mx-auto w-full max-w-[860px] space-y-5">
    <section className="rounded-2xl border border-border bg-surface p-5 shadow-subtle">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-tertiary">
            <BookOpenIcon className="h-4 w-4" aria-hidden="true" />
            <span>{i18nService.t('helpGuideEyebrow')}</span>
          </div>
          <h2 className="mt-2 text-xl font-semibold tracking-[-0.02em] text-foreground">
            {i18nService.t('helpGuideTitle')}
          </h2>
          <p className="mt-2 max-w-[620px] text-sm leading-6 text-secondary">
            {i18nService.t('helpGuideIntro')}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="button"
            disabled={!helpCenterUrl}
            onClick={onOpenHelpCenter}
            className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-action px-3.5 text-xs font-medium text-action-foreground transition-colors hover:bg-action-hover disabled:cursor-not-allowed disabled:opacity-40"
          >
            <BookOpenIcon className="h-4 w-4" aria-hidden="true" />
            {i18nService.t('helpGuideOpenHelpCenter')}
          </button>
          <button
            type="button"
            onClick={onOpenFeedback}
            className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-border bg-background px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-raised"
          >
            <ChatBubbleLeftRightIcon className="h-4 w-4" aria-hidden="true" />
            {i18nService.t('helpGuideFeedbackAction')}
          </button>
        </div>
      </div>
    </section>

    <div className="grid gap-3 md:grid-cols-2">
      {guideSections.map(([titleKey, bodyKey], index) => (
        <article key={titleKey} className="rounded-2xl border border-border bg-surface p-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-surface-raised text-[11px] font-semibold tabular-nums text-secondary">
              {index + 1}
            </span>
            <h3 className="min-w-0 text-sm font-semibold text-foreground">
              {i18nService.t(titleKey)}
            </h3>
          </div>
          <p className="mt-2.5 text-xs leading-5 text-secondary">
            {i18nService.t(bodyKey)}
          </p>
        </article>
      ))}
    </div>

    <section className="flex flex-col gap-3 rounded-2xl border border-border bg-surface-raised/50 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-foreground">
          {i18nService.t('helpGuideFeedbackTitle')}
        </h3>
        <p className="mt-1 text-xs leading-5 text-secondary">
          {i18nService.t('helpGuideFeedbackBody')}
        </p>
      </div>
      <button
        type="button"
        onClick={onOpenFeedback}
        className="inline-flex h-8 shrink-0 items-center justify-center rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface"
      >
        {i18nService.t('helpGuideFeedbackAction')}
      </button>
    </section>
  </div>
);

export default HelpFeedbackSettings;

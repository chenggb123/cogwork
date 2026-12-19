import React from 'react';

import { i18nService } from '../../services/i18n';
import { themeService } from '../../services/theme';
import type { ThemeDefinition } from '../../theme';

interface AppearanceThemeSettingsProps {
  theme: 'light' | 'dark' | 'system';
  themeId: string;
  activeSkin: boolean;
  isChanging: boolean;
  onSelectMode: (mode: 'light' | 'dark' | 'system') => void;
  onSelectTheme: (themeId: string) => void;
}

const MODES = ['light', 'dark', 'system'] as const;

const FAMILY_LABEL_KEY = {
  classic: 'themeFamilyClassic',
  still: 'themeFamilyStill',
  forestline: 'themeFamilyForestline',
} as const;

const FAMILY_ORDER = ['classic', 'still', 'forestline'] as const;

export const AppearanceThemeSettings: React.FC<AppearanceThemeSettingsProps> = ({
  theme,
  themeId,
  activeSkin,
  isChanging,
  onSelectMode,
  onSelectTheme,
}) => {
  const themes = themeService.getAllThemes();
  const selectedDefinition = themes.find(definition => definition.meta.id === themeId);
  const appearance = selectedDefinition?.meta.appearance
    ?? (theme === 'dark' ? 'dark' : 'light');
  const familyThemes = FAMILY_ORDER.flatMap((family) => {
    const definitions = themes.filter(definition => definition.meta.family === family);
    const definition = definitions.find(item => item.meta.appearance === appearance)
      ?? definitions[0];
    return definition ? [{ family, definition }] : [];
  });

  const renderTile = (family: (typeof FAMILY_ORDER)[number], definition: ThemeDefinition) => {
    const selected = !activeSkin && selectedDefinition?.meta.family === family;
    const [background, surface, line, accent] = definition.meta.preview;
    const radius = definition.meta.family === 'forestline' ? 0 : 3;
    const lineRadius = definition.meta.family === 'forestline' ? 0 : 2;
    return (
      <button
        key={definition.meta.id}
        type="button"
        onClick={() => onSelectTheme(definition.meta.id)}
        disabled={isChanging}
        className="min-w-0 rounded-lg border p-2 text-left transition-colors cursor-pointer disabled:cursor-wait disabled:opacity-60"
        style={{
          borderColor: selected ? 'var(--lobster-action)' : 'var(--lobster-border)',
          backgroundColor: selected ? 'var(--lobster-surface-raised)' : undefined,
        }}
      >
        <svg
          viewBox="0 0 80 44"
          className="mb-1.5 h-auto w-full overflow-hidden rounded-md"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <rect width="80" height="44" fill={background} />
          <rect x="4" y="5" width="19" height="34" rx={radius} fill={surface} opacity="0.85" />
          <rect x="27" y="5" width="49" height="34" rx={radius} fill={surface} opacity="0.42" />
          <rect x="32" y="12" width="28" height="4" rx={lineRadius} fill={accent} opacity="0.72" />
          <rect x="32" y="20" width="36" height="3" rx={lineRadius} fill={line} opacity="0.85" />
          <rect x="32" y="27" width="24" height="3" rx={lineRadius} fill={accent} opacity="0.4" />
        </svg>
        <span className="block truncate text-xs font-medium text-foreground">
          {i18nService.t(FAMILY_LABEL_KEY[family])}
        </span>
        <span className="mt-0.5 block truncate text-[10px] leading-3 text-secondary">
          {i18nService.t(appearance)}
        </span>
      </button>
    );
  };

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-4">
        <h4 className="text-sm font-medium text-foreground">
          {i18nService.t('appearance')}
        </h4>
        <div
          role="group"
          aria-label={i18nService.t('appearance')}
          className="inline-flex shrink-0 items-center rounded-lg border border-border bg-surface p-0.5"
        >
          {MODES.map((mode) => {
            const selected = !activeSkin && theme === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => onSelectMode(mode)}
                disabled={isChanging}
                aria-pressed={selected}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer disabled:cursor-wait disabled:opacity-60 ${
                  selected
                    ? 'bg-action text-action-foreground shadow-sm'
                    : 'text-secondary hover:text-foreground'
                }`}
              >
                {i18nService.t(mode)}
              </button>
            );
          })}
        </div>
      </div>

      <h4 className="mb-2 text-sm font-medium text-foreground">
        {i18nService.t('themeColor')}
      </h4>
      <div className="grid max-w-2xl grid-cols-1 gap-2 sm:grid-cols-3">
        {familyThemes.map(({ family, definition }) => (
          <React.Fragment key={family}>
            {renderTile(family, definition)}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};

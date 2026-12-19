import React, { useState } from 'react';

import {
  SkinAssetSlot,
  SkinBackdropVisibility,
} from '../../../shared/skin/constants';
import { resolveSkinBackdropVisibility } from '../../../shared/skin/presentation';
import { useSkin } from '../../providers/SkinProvider';
import { i18nService } from '../../services/i18n';
import { buildSkinAssetUrl } from '../../services/skin';
import TrashIcon from '../icons/TrashIcon';
import SkinDeleteConfirmDialog from './SkinDeleteConfirmDialog';

const SkinActionErrorKind = {
  Apply: 'apply',
  Delete: 'delete',
  Restore: 'restore',
  Visibility: 'visibility',
} as const;

type SkinActionError = typeof SkinActionErrorKind[keyof typeof SkinActionErrorKind] | null;

const SkinActionErrorI18nKey = {
  [SkinActionErrorKind.Apply]: 'aiSkinApplyFailed',
  [SkinActionErrorKind.Delete]: 'aiSkinDeleteFailed',
  [SkinActionErrorKind.Restore]: 'aiSkinRestoreFailed',
  [SkinActionErrorKind.Visibility]: 'aiSkinBackdropVisibilityFailed',
} as const;

const BACKDROP_VISIBILITY_OPTIONS = [
  { value: SkinBackdropVisibility.Subtle, labelKey: 'aiSkinBackdropVisibilitySubtle' },
  { value: SkinBackdropVisibility.Balanced, labelKey: 'aiSkinBackdropVisibilityBalanced' },
  { value: SkinBackdropVisibility.Vivid, labelKey: 'aiSkinBackdropVisibilityVivid' },
] as const;

interface PendingSkinDeletion {
  id: string;
  label: string;
  isActive: boolean;
}

const SkinSettingsSection: React.FC = () => {
  const {
    activeSkin,
    apply,
    deactivate,
    deleteSkin,
    isAppearanceChanging,
    isLoading,
    refreshVersion,
    savedSkins,
    setBackdropVisibility,
  } = useSkin();
  const [applyingSkinId, setApplyingSkinId] = useState<string | null>(null);
  const [deletingSkinId, setDeletingSkinId] = useState<string | null>(null);
  const [isRestoringDefault, setIsRestoringDefault] = useState(false);
  const [isUpdatingVisibility, setIsUpdatingVisibility] = useState(false);
  const [actionError, setActionError] = useState<SkinActionError>(null);
  const [pendingDeletion, setPendingDeletion] = useState<PendingSkinDeletion | null>(null);

  const handleApply = async (skinId: string) => {
    if (skinId === activeSkin?.id) return;
    setActionError(null);
    setApplyingSkinId(skinId);
    try {
      await apply(skinId);
    } catch (error) {
      console.error('[Skin] Failed to apply a saved skin', error);
      setActionError(SkinActionErrorKind.Apply);
    } finally {
      setApplyingSkinId(null);
    }
  };

  const handleRestoreDefault = async () => {
    if (!activeSkin) return;
    setActionError(null);
    setIsRestoringDefault(true);
    try {
      await deactivate();
    } catch (error) {
      console.error('[Skin] Failed to restore the default appearance', error);
      setActionError(SkinActionErrorKind.Restore);
    } finally {
      setIsRestoringDefault(false);
    }
  };

  const handleDelete = async () => {
    if (!pendingDeletion) return;
    setActionError(null);
    setDeletingSkinId(pendingDeletion.id);
    try {
      await deleteSkin(pendingDeletion.id);
      setPendingDeletion(null);
    } catch (error) {
      console.error('[Skin] Failed to delete a saved skin', error);
      setActionError(SkinActionErrorKind.Delete);
      setPendingDeletion(null);
    } finally {
      setDeletingSkinId(null);
    }
  };

  const handleBackdropVisibilityChange = async (visibility: SkinBackdropVisibility) => {
    if (!activeSkin?.presentation) return;
    if (resolveSkinBackdropVisibility(activeSkin.presentation) === visibility) return;
    setActionError(null);
    setIsUpdatingVisibility(true);
    try {
      await setBackdropVisibility(activeSkin.id, visibility);
    } catch (error) {
      console.error('[Skin] Failed to update backdrop visibility', error);
      setActionError(SkinActionErrorKind.Visibility);
    } finally {
      setIsUpdatingVisibility(false);
    }
  };

  const isMutating = applyingSkinId !== null
    || deletingSkinId !== null
    || isRestoringDefault
    || isUpdatingVisibility
    || isAppearanceChanging;
  const activeVisibility = activeSkin?.presentation
    ? resolveSkinBackdropVisibility(activeSkin.presentation)
    : null;

  if (!isLoading && !activeSkin && savedSkins.length === 0) return null;

  return (
    <section className="mt-4 rounded-xl border border-border bg-surface px-3.5 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-sm font-medium text-foreground">
            {i18nService.t('aiSkin')}
          </h4>
          <p className="mt-0.5 text-[11px] leading-4 text-secondary">
            {i18nService.t('aiSkinCreationGuide')}
          </p>
        </div>
        {activeSkin && (
          <button
            type="button"
            onClick={() => void handleRestoreDefault()}
            disabled={isLoading || isMutating}
            className="shrink-0 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-secondary transition-colors hover:bg-surface-raised hover:text-foreground disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isRestoringDefault
              ? i18nService.t('aiSkinRestoring')
              : i18nService.t('aiSkinRestoreDefault')}
          </button>
        )}
      </div>

      {actionError && (
        <p className="mt-2 text-xs text-red-600 dark:text-red-400">
          {i18nService.t(SkinActionErrorI18nKey[actionError])}
        </p>
      )}

      {activeSkin?.presentation && activeVisibility && (
        <div className="mt-2.5 flex items-center justify-between gap-3">
          <span className="text-xs text-secondary">
            {i18nService.t('aiSkinBackdropVisibility')}
          </span>
          <div
            role="group"
            aria-label={i18nService.t('aiSkinBackdropVisibility')}
            className="inline-flex shrink-0 items-center rounded-lg border border-border bg-surface p-0.5"
          >
            {BACKDROP_VISIBILITY_OPTIONS.map((option) => {
              const selected = activeVisibility === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => void handleBackdropVisibilityChange(option.value)}
                  disabled={isLoading || isMutating}
                  aria-pressed={selected}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                    selected
                      ? 'bg-action text-action-foreground'
                      : 'text-secondary hover:text-foreground'
                  }`}
                >
                  {i18nService.t(option.labelKey)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {savedSkins.length > 0 && (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {savedSkins.map((skin) => {
            const isActive = skin.id === activeSkin?.id;
            const isApplying = applyingSkinId === skin.id;
            const backdropUrl = buildSkinAssetUrl(
              skin.assets[SkinAssetSlot.WorkspaceBackdrop],
              refreshVersion,
            );
            const label = skin.name ?? skin.id;

            return (
              <article
                key={skin.id}
                className={`relative h-20 overflow-hidden rounded-lg border bg-background ${
                  isActive ? 'border-action ring-1 ring-action/20' : 'border-border'
                }`}
              >
                {backdropUrl && (
                  <img
                    src={backdropUrl}
                    alt=""
                    draggable={false}
                    className="absolute inset-0 h-full w-full object-cover object-center"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
                <button
                  type="button"
                  onClick={() => void handleApply(skin.id)}
                  disabled={isLoading || isMutating}
                  aria-pressed={isActive}
                  aria-busy={isApplying}
                  aria-label={`${isActive
                    ? i18nService.t('aiSkinCurrent')
                    : i18nService.t('aiSkinApply')}: ${label}`}
                  className={`absolute inset-0 z-10 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary disabled:cursor-wait ${
                    isActive ? 'cursor-default' : 'cursor-pointer hover:bg-white/[0.05]'
                  }`}
                />
                <span className="pointer-events-none absolute bottom-2 left-2 right-8 z-20 truncate text-xs font-medium text-white">
                  {isApplying ? i18nService.t('aiSkinApplying') : label}
                </span>
                {isActive && (
                  <span className="pointer-events-none absolute right-2 top-2 z-20 h-1.5 w-1.5 rounded-full bg-white shadow-sm" />
                )}
                <button
                  type="button"
                  onClick={() => setPendingDeletion({ id: skin.id, label, isActive })}
                  disabled={isLoading || isMutating}
                  title={i18nService.t('aiSkinDelete')}
                  aria-label={i18nService.t('aiSkinDeleteLabel').replace('{name}', label)}
                  className="absolute bottom-2 right-2 z-20 flex h-6 w-6 items-center justify-center rounded-md bg-black/45 text-white transition-colors hover:bg-black/65 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <TrashIcon className="h-3 w-3" />
                </button>
              </article>
            );
          })}
        </div>
      )}

      {pendingDeletion && (
        <SkinDeleteConfirmDialog
          skinName={pendingDeletion.label}
          isActive={pendingDeletion.isActive}
          isDeleting={deletingSkinId === pendingDeletion.id}
          onCancel={() => setPendingDeletion(null)}
          onConfirm={() => void handleDelete()}
        />
      )}
    </section>
  );
};

export default SkinSettingsSection;

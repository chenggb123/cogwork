import { ArrowPathIcon } from '@heroicons/react/20/solid';
import { ChatBubbleOvalLeftEllipsisIcon } from '@heroicons/react/24/outline';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { i18nService } from '../../services/i18n';
import {
  compareVersions,
  resolveLocalizedText,
  skillService,
} from '../../services/skill';
import type { RootState } from '../../store';
import { setSkills } from '../../store/slices/skillSlice';
import type { MarketplaceSkill, Skill } from '../../types/skill';
import { emitToast } from '../../utils/toast';
import ErrorMessage from '../ErrorMessage';
import { ToastTone } from '../Toast';
import {
  BUNDLED_SKILL_DISPLAY_NAMES,
  LEGACY_BUNDLED_SKILL_DISPLAY_NAMES,
} from './bundledSkillNames';
import SkillIconTile from './SkillIconTile';
import SkillSecurityReport, { type SkillSecurityReport as SecurityReport } from './SkillSecurityReport';
import { canCheckSkillUpdates } from './skillUpdateEligibility';
import { useLocalSkillInstances } from './useLocalSkillInstances';

interface SkillsWorkspaceProps {
  searchQuery?: string;
  readOnly?: boolean;
  customSkillManagementDisabled?: boolean;
  onUseSkill?: (skillId: string) => void;
}

interface SkillGridItem {
  id: string;
  name: string;
  description: string;
  icon?: string;
  installed: Skill | null;
  marketplace: MarketplaceSkill | null;
  usageCount: number;
  hasUpdate: boolean;
}

const formatUsageCount = (value: number): string => {
  const language = i18nService.getLanguage();
  if (language === 'zh' && value >= 10000) {
    const wan = value / 10000;
    const formatted = wan >= 100
      ? String(Math.round(wan))
      : wan.toFixed(1).replace(/\.0$/u, '');
    return `${formatted}万`;
  }
  return new Intl.NumberFormat(language, {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
};

const SkillsWorkspace: React.FC<SkillsWorkspaceProps> = ({
  searchQuery = '',
  readOnly = false,
  onUseSkill,
}) => {
  const dispatch = useDispatch();
  const installedSkills = useSelector((state: RootState) => state.skill.skills);
  const { instances: localSkillInstances } = useLocalSkillInstances();
  const [marketplaceSkills, setMarketplaceSkills] = useState<MarketplaceSkill[]>([]);
  const [loading, setLoading] = useState(true);
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [securityReport, setSecurityReport] = useState<SecurityReport | null>(null);
  const [pendingInstallId, setPendingInstallId] = useState<string | null>(null);
  const [blockedByPolicy, setBlockedByPolicy] = useState(false);
  const [confirmingInstall, setConfirmingInstall] = useState(false);

  const reloadInstalledSkills = useCallback(async () => {
    const loaded = await skillService.loadSkills();
    dispatch(setSkills(loaded));
  }, [dispatch]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      reloadInstalledSkills(),
      skillService.fetchMarketplaceSkills(),
    ]).then(([, marketplace]) => {
      if (!active) return;
      setMarketplaceSkills(marketplace.skills);
    }).catch(caught => {
      if (!active) return;
      setError(caught instanceof Error ? caught.message : i18nService.t('skillLoadFailed'));
    }).finally(() => {
      if (active) setLoading(false);
    });
    const unsubscribe = skillService.onSkillsChanged(() => {
      void reloadInstalledSkills();
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [reloadInstalledSkills]);

  const items = useMemo<SkillGridItem[]>(() => {
    const installedById = new Map(installedSkills.map(skill => [skill.id, skill]));
    const marketplaceById = new Map(marketplaceSkills.map(skill => [skill.id, skill]));
    const entries = new Map<string, SkillGridItem>();
    const addItem = (id: string, installed: Skill | null, marketplace: MarketplaceSkill | null) => {
      if (entries.has(id)) return;
      const installedName = installed
        ? skillService.getLocalizedSkillName(installed.id, installed.name)
        : resolveLocalizedText(marketplace?.displayName ?? marketplace?.name ?? id);
      const bundledName = BUNDLED_SKILL_DISPLAY_NAMES[id]
        ?? LEGACY_BUNDLED_SKILL_DISPLAY_NAMES[id];
      const name = installed?.isBuiltIn
        && bundledName
        && installedName.trim().toLowerCase() === id.toLowerCase()
        ? resolveLocalizedText(bundledName)
        : installedName;
      const description = installed
        ? skillService.getLocalizedSkillDescription(
          installed.id,
          installed.name,
          installed.description,
        )
        : resolveLocalizedText(marketplace?.description ?? '');
      entries.set(id, {
        id,
        name,
        description,
        icon: skillService.getSkillIcon(id) ?? marketplace?.icon,
        installed,
        marketplace,
        usageCount: typeof marketplace?.downloadCount === 'number'
          && Number.isFinite(marketplace.downloadCount)
          ? Math.max(0, marketplace.downloadCount)
          : 0,
        hasUpdate: Boolean(
          installed
          && canCheckSkillUpdates(installed, localSkillInstances[id])
          && marketplace?.version
          && compareVersions(marketplace.version, installed.version || '0.0.0') > 0,
        ),
      });
    };
    marketplaceSkills.forEach(skill => {
      addItem(skill.id, installedById.get(skill.id) ?? null, skill);
    });
    installedSkills.forEach(skill => {
      addItem(skill.id, skill, marketplaceById.get(skill.id) ?? null);
    });
    return [...entries.values()].sort((left, right) => (
      Number(Boolean(right.installed)) - Number(Boolean(left.installed))
    ));
  }, [installedSkills, localSkillInstances, marketplaceSkills]);

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return items.filter(item => {
      if (!query) return true;
      return `${item.id} ${item.name} ${item.description}`
        .toLowerCase()
        .includes(query);
    });
  }, [items, searchQuery]);

  const installSkill = async (item: SkillGridItem) => {
    if (
      installingId
      || readOnly
      || !item.marketplace?.url
    ) return;
    setInstallingId(item.id);
    setError('');
    const wasInstalled = Boolean(item.installed);
    try {
      const result = await skillService.downloadSkill(item.marketplace.url, 'enterprise');
      if (!result.success) {
        setError(result.error || i18nService.t('skillInstallFailed'));
        return;
      }
      if (result.auditReport && result.pendingInstallId) {
        setSecurityReport(result.auditReport as SecurityReport);
        setBlockedByPolicy(Boolean(result.highRiskInstallBlockedByPolicy));
        setPendingInstallId(result.pendingInstallId);
        return;
      }
      if (result.skills) {
        dispatch(setSkills(result.skills));
        emitToast(
          i18nService.t(wasInstalled ? 'pluginUpdatedToast' : 'pluginInstalledToast')
            .replace('{name}', item.name),
          ToastTone.Success,
        );
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : i18nService.t('skillInstallFailed'));
    } finally {
      setInstallingId(null);
    }
  };

  const handleSecurityAction = async (action: 'install' | 'installDisabled' | 'cancel') => {
    if (!pendingInstallId || (blockedByPolicy && action !== 'cancel')) return;
    setConfirmingInstall(true);
    try {
      const result = await skillService.confirmInstall(pendingInstallId, action);
      if (!result.success && result.error) {
        setError(result.error);
      }
      if (result.success && result.skills) {
        dispatch(setSkills(result.skills));
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : i18nService.t('skillInstallFailed'));
    } finally {
      setPendingInstallId(null);
      setSecurityReport(null);
      setBlockedByPolicy(false);
      setConfirmingInstall(false);
    }
  };

  return (
    <div className="space-y-5">
      {error && <ErrorMessage message={error} onClose={() => setError('')} />}

      {loading && items.length === 0 ? (
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {[0, 1, 2, 3, 4, 5].map(index => (
            <div key={index} className="flex h-[92px] animate-pulse items-center gap-3 rounded-[14px] px-2.5 py-3">
              <div className="h-11 w-11 rounded-[12px] bg-surface-raised" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-2/5 rounded bg-surface-raised" />
                <div className="h-3 w-full rounded bg-surface-raised" />
                <div className="h-3 w-3/4 rounded bg-surface-raised" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="flex min-h-[220px] flex-col items-center justify-center rounded-[16px] border border-dashed border-border px-6 text-center">
          <h3 className="mb-1 text-[15px] font-semibold text-foreground">
            {i18nService.t('skillFilterEmptyTitle')}
          </h3>
          <p className="mb-3 max-w-[380px] text-[13px] leading-6 text-secondary">
            {i18nService.t('skillFilterEmptyDescription')}
          </p>
        </div>
      ) : (
        <section>
          <div className="mb-2 flex items-baseline gap-2">
            <h2 className="m-0 text-[16px] font-semibold tracking-[-0.015em] text-foreground">
              {i18nService.t(searchQuery.trim() ? 'skillFilteredResults' : 'skills')}
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-x-4 gap-y-1 md:grid-cols-2">
            {filteredItems.map(item => {
              const installed = item.installed;
              const operating = installingId === item.id;
              const cannotInstall = readOnly;
              const installedEnabled = installed?.enabled !== false;
              return (
                <article
                  key={item.id}
                  className="grid min-h-[96px] grid-cols-[48px_minmax(0,1fr)_auto] items-center gap-3.5 rounded-[14px] border border-transparent px-3 py-3 transition-colors hover:border-primary/10 hover:bg-surface-raised"
                >
                  <SkillIconTile
                    icon={item.icon}
                    seed={item.id}
                    className="h-12 w-12 rounded-[13px]"
                    iconClassName="h-7 w-7"
                  />
                  <div className="min-w-0">
                    <div className="mb-0.5 flex min-w-0 items-center gap-1.5">
                      <h3 className="truncate text-[14px] font-semibold text-foreground">{item.name}</h3>
                      {item.hasUpdate && (
                        <span className="shrink-0 rounded-[6px] bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                          {i18nService.t('pluginUpdateAvailable')}
                        </span>
                      )}
                    </div>
                    <p className="mb-1.5 line-clamp-2 min-h-[38px] text-[12.5px] leading-[1.5] text-secondary">
                      {item.description || i18nService.t('pluginSkillComponentHint')}
                    </p>
                    <div className="truncate text-[11.5px] text-secondary/85">
                      {item.usageCount > 0
                        ? i18nService.t('skillUsageCount').replace(
                          '{count}',
                          formatUsageCount(item.usageCount),
                        )
                        : `${i18nService.t(
                          installed?.isBuiltIn ? 'skillOriginBuiltIn' : 'skillOriginMine',
                        )} · ${i18nService.t('skills')}`}
                    </div>
                  </div>
                  {installed ? (
                    <button
                      type="button"
                      disabled={!installedEnabled || !onUseSkill}
                      onClick={() => onUseSkill?.(installed.id)}
                      aria-label={i18nService.t('pluginActionGoToChat')}
                      title={i18nService.t('pluginActionGoToChat')}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] border border-primary/25 bg-surface text-primary transition-colors hover:border-primary/40 hover:bg-primary-muted disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <ChatBubbleOvalLeftEllipsisIcon className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={operating || cannotInstall || !item.marketplace?.url}
                      onClick={() => { void installSkill(item); }}
                      className="inline-flex h-8 min-w-[62px] shrink-0 items-center justify-center gap-1 rounded-[9px] border border-border bg-surface px-3.5 text-[12.5px] font-semibold text-foreground transition-colors hover:border-primary/25 hover:bg-primary-muted hover:text-primary disabled:cursor-not-allowed disabled:opacity-55"
                    >
                      {operating && <ArrowPathIcon className="h-3.5 w-3.5 animate-spin" />}
                      {i18nService.t(operating ? 'skillActionInstalling' : 'skillActionInstall')}
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {securityReport && (
        <SkillSecurityReport
          report={securityReport}
          blockedByPolicy={blockedByPolicy}
          isLoading={confirmingInstall}
          onAction={action => { void handleSecurityAction(action); }}
        />
      )}

    </div>
  );
};

export default SkillsWorkspace;

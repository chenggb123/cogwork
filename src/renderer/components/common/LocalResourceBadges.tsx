import React from 'react';

import type { LocalResourceInstance } from '../../../shared/resources/localInstances';
import { i18nService } from '../../services/i18n';
import {
  type LocalResourceCardBadge,
  localResourceCardBadges,
} from '../../services/localResources';

const BADGE_LABEL_KEYS: Partial<Record<LocalResourceCardBadge, string>> = {
  origin_builtin: 'localResourceOriginBuiltin',
  origin_store: 'localResourceOriginStore',
  origin_personal: 'localResourceOriginPersonal',
  forked_store: 'localResourceForkedFromStore',
  security_safe: 'localResourceSecuritySafe',
  security_pending: 'localResourceSecurityPending',
  security_warning: 'localResourceSecurityWarning',
  security_blocked: 'localResourceSecurityBlocked',
  update_available: 'skillUpgradeAvailable',
  blocked: 'localResourceBlocked',
  local_modified: 'localResourceLocalModified',
  route_local: 'localResourceLocalConnection',
  route_enterprise: 'localResourceEnterpriseConnection',
  route_platform: 'localResourceEnterpriseConnection',
};

const BADGE_CLASS_NAMES: Partial<Record<LocalResourceCardBadge, string>> = {
  origin_builtin: 'bg-surface-raised text-secondary',
  origin_store: 'bg-primary-muted text-primary',
  origin_personal: 'bg-primary-muted text-primary',
  forked_store: 'bg-violet-500/10 text-violet-700 dark:text-violet-300',
  security_safe: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  security_pending: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
  security_warning: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  security_blocked: 'bg-red-500/10 text-red-700 dark:text-red-300',
  update_available: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  blocked: 'bg-red-500/10 text-red-700 dark:text-red-300',
  local_modified: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  route_local: 'bg-surface-raised text-secondary',
  route_enterprise: 'bg-primary-muted text-primary',
  route_platform: 'bg-primary-muted text-primary',
};

interface LocalResourceBadgesProps {
  instance?: LocalResourceInstance | null;
  isBuiltIn?: boolean;
  showRoute?: boolean;
  hideOrigin?: boolean;
  className?: string;
}

/** Shared compact status chips for skill, connector and agent cards. */
const LocalResourceBadges: React.FC<LocalResourceBadgesProps> = ({
  instance,
  isBuiltIn = false,
  showRoute = true,
  hideOrigin = false,
  className = '',
}) => {
  if (!instance && !isBuiltIn) return null;
  const badges = (instance
    ? localResourceCardBadges(instance, isBuiltIn)
    : (isBuiltIn ? ['origin_builtin' as const] : []))
    .filter((badge) => {
      if (hideOrigin && (badge === 'origin_builtin' || badge === 'origin_store' || badge === 'origin_personal' || badge === 'forked_store')) {
        return false;
      }
      if (!showRoute && (badge === 'route_local' || badge === 'route_enterprise' || badge === 'route_platform')) {
        return false;
      }
      return true;
    });
  if (badges.length === 0) return null;
  return (
    <span className={`inline-flex flex-wrap items-center gap-1 ${className}`}>
      {badges.map((badge) => {
        const labelKey = BADGE_LABEL_KEYS[badge];
        return labelKey ? (
          <span
            key={badge}
            className={`rounded-[7px] px-2 py-0.5 text-[11px] font-medium ${BADGE_CLASS_NAMES[badge] ?? 'bg-surface-muted text-foreground'}`}
          >
            {i18nService.t(labelKey)}
          </span>
        ) : null;
      })}
    </span>
  );
};

export default LocalResourceBadges;

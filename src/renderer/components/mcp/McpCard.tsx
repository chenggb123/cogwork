import { ArrowPathIcon, ChatBubbleLeftIcon } from '@heroicons/react/24/outline';
import React, { useState } from 'react';

import type { LocalResourceInstance } from '../../../shared/resources/localInstances';
import { i18nService } from '../../services/i18n';
import LocalResourceBadges from '../common/LocalResourceBadges';
import { MANAGEMENT_BODY_TEXT, MANAGEMENT_META_TEXT, MANAGEMENT_TITLE_TEXT } from '../common/managementTypography';
import ConnectorIcon from '../icons/ConnectorIcon';
import Tooltip, { TOOLTIP_DARK_BUBBLE_CLASS_NAME, TooltipPosition } from '../ui/Tooltip';
import { canRenderMcpIconAsset, normalizeMcpIconSource } from './mcpCardIcon';

interface McpIconTileProps {
  /** Icon URL from marketplace data. Falls back to the default connector glyph. */
  icon?: string;
  className?: string;
  iconClassName?: string;
}

const brandIconStyles = new Map([
  ['connector-icons/connector-github.png', 'bg-[#242a2f] object-contain p-[5px]'],
  ['connector-icons/netease-mail.png', 'object-contain'],
  ['connector-icons/notion-oauth.png', 'border border-black/5 bg-white object-contain p-[7px]'],
]);

/**
 * Icon shown for an MCP entry: the marketplace image when there is one, and
 * otherwise the connector glyph on a muted tile, so the name stays the thing
 * you read first.
 */
export const McpIconTile: React.FC<McpIconTileProps> = ({
  icon,
  className = 'h-12 w-12 rounded-2xl',
  iconClassName = 'h-5 w-5',
}) => {
  const [imageFailed, setImageFailed] = useState(false);
  const normalizedIcon = icon?.trim();
  const normalizedLocalIcon = normalizedIcon ? normalizeMcpIconSource(normalizedIcon) : undefined;

  if (normalizedIcon && !imageFailed && canRenderMcpIconAsset(normalizedIcon)) {
    const imageStyle = brandIconStyles.get(normalizedLocalIcon ?? normalizedIcon) ?? 'bg-surface-raised object-contain p-2';
    return (
      <img
        alt=""
        className={`${className} shrink-0 ${imageStyle}`}
        draggable={false}
        src={normalizedIcon}
        onError={() => setImageFailed(true)}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${className} inline-flex shrink-0 items-center justify-center border border-border/70 bg-surface-raised text-secondary`}
    >
      <ConnectorIcon className={iconClassName} />
    </span>
  );
};

interface McpCardProps {
  title: string;
  description: string;
  icon?: string;
  /** Capsule / overflow menu rendered next to the title. */
  actions?: React.ReactNode;
  /** Badge row pinned to the bottom of the card. */
  meta?: React.ReactNode;
  /** Opens the detail dialog; the card becomes a button when provided. */
  onOpenDetail?: () => void;
  onTry?: () => void;
  checking?: boolean;
  onReauthorize?: () => void;
  onRetryCheck?: () => void;
  localInstance?: LocalResourceInstance | null;
}

/**
 * Compact connector tile. Installed connectors can also show runtime actions.
 */
const McpCard: React.FC<McpCardProps> = ({
  title,
  description,
  icon,
  actions,
  meta,
  onOpenDetail,
  onTry,
  checking,
  onReauthorize,
  onRetryCheck,
  localInstance,
}) => (
  <div
    role={onOpenDetail && !onTry ? 'button' : undefined}
    tabIndex={onOpenDetail && !onTry ? 0 : undefined}
    onClick={onTry ? undefined : onOpenDetail}
    onKeyDown={onOpenDetail && !onTry ? ((event) => {
      if (event.target !== event.currentTarget) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onOpenDetail();
      }
    }) : undefined}
    className={`group relative flex min-h-[188px] min-w-0 flex-col rounded-[16px] border border-border bg-surface p-5 shadow-subtle transition-all duration-200 hover:border-primary/25 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 ${
      onOpenDetail ? 'cursor-pointer' : ''
    }`}
  >
    {onTry && onOpenDetail && (
      <button type="button" aria-label={title} onClick={onOpenDetail} className="absolute inset-0 rounded-[14px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30" />
    )}
    <div className="flex items-start gap-3">
      <McpIconTile icon={icon} className="h-11 w-11 rounded-[12px]" iconClassName="h-[19px] w-[19px]" />
      <div className="min-w-0 flex-1">
        <div className="flex min-h-7 items-start gap-2">
          <div className={`min-w-0 flex-1 truncate pt-0.5 ${MANAGEMENT_TITLE_TEXT} font-semibold leading-[1.4] text-foreground`}>{title}</div>
          {(onTry || checking || onReauthorize || onRetryCheck || actions) && (
            <div className="relative flex shrink-0 flex-wrap items-center justify-end gap-1">
              {onReauthorize && (
                <button type="button" className="text-xs font-medium text-amber-700 hover:underline dark:text-amber-400"
                  onClick={event => { event.stopPropagation(); onReauthorize(); }}>
                  {i18nService.t('wecomReauthorize')}
                </button>
              )}
              {onRetryCheck && (
                <button type="button" className="text-xs font-medium text-primary hover:underline"
                  title={i18nService.t('wecomCheckUnavailable')}
                  onClick={event => { event.stopPropagation(); onRetryCheck(); }}>
                  {i18nService.t('mcpRetryConnectionCheck')}
                </button>
              )}
              {checking && !onTry && (
                <span role="status" className="flex h-6 w-6 items-center justify-center text-secondary" title={i18nService.t('mcpCheckingConnection')}>
                  <ArrowPathIcon aria-hidden="true" className="h-4 w-4 motion-safe:animate-spin" />
                  <span className="sr-only">{i18nService.t('mcpCheckingConnection')}</span>
                </span>
              )}
              {onTry && (
                <>
                  <Tooltip content={i18nService.t('mcpConnected')} position={TooltipPosition.Top} bubbleClassName={TOOLTIP_DARK_BUBBLE_CLASS_NAME}>
                    <span role="img" aria-label={i18nService.t('mcpConnected')} className="flex h-6 w-5 items-center justify-center">
                      <span className="h-2 w-2 rounded-full bg-green-500" />
                    </span>
                  </Tooltip>
                  <Tooltip content={i18nService.t('mcpTryConnector')} position={TooltipPosition.Top} bubbleClassName={TOOLTIP_DARK_BUBBLE_CLASS_NAME}>
                    <button type="button" aria-label={i18nService.t('mcpTryConnector')} onClick={event => { event.stopPropagation(); onTry(); }}
                      className="flex h-6 w-6 items-center justify-center rounded-md text-foreground hover:bg-border focus-visible:ring-2 focus-visible:ring-primary">
                      <ChatBubbleLeftIcon className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </Tooltip>
                </>
              )}
              {actions}
            </div>
          )}
        </div>
      </div>
    </div>
    <p title={description} className={`mt-3 line-clamp-2 min-h-[2.7em] ${MANAGEMENT_BODY_TEXT} leading-[1.65] text-secondary`}>{description}</p>

    {(meta || onTry || checking || localInstance) && (
      <div className={`relative mt-auto flex min-w-0 flex-wrap items-center gap-1.5 border-t border-border-subtle pt-2.5 empty:hidden ${MANAGEMENT_META_TEXT} text-muted`}>
        {localInstance && <LocalResourceBadges instance={localInstance} hideOrigin />}
        {meta}
      </div>
    )}
  </div>
);

export default McpCard;

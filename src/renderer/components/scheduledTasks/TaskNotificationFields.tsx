import {
  BellSlashIcon,
  CheckIcon,
  ChevronDownIcon,
} from '@heroicons/react/24/outline';
import { isPopoGroupDelivery } from '@shared/im/popoMentions';
import { isWeixinChannel } from '@shared/im/weixin';
import { PlatformRegistry } from '@shared/platform';
import React, { useEffect, useRef, useState } from 'react';

import type {
  ScheduledTaskChannelOption,
  ScheduledTaskConversationOption,
} from '../../../scheduledTask/types';
import { i18nService } from '../../services/i18n';
import { TaskFormCard, TaskFormRow } from './TaskFormControls';
import {
  channelOptionMatchesSelection,
  conversationOptionMatchesValue,
  formatChannelOptionLabel,
  formatConversationOptionLabel,
  formatDeliveryTarget,
} from './utils';

export interface TaskNotificationValue {
  notifyChannel: string;
  notifyTo: string;
  popoMentions: string;
  notifyAccountId: string | undefined;
}

interface TaskNotificationFieldsProps {
  value: TaskNotificationValue;
  noneChannelValue: string;
  channelOptions: ScheduledTaskChannelOption[];
  conversations: ScheduledTaskConversationOption[];
  conversationsLoading: boolean;
  errors: Record<string, string>;
  onChange: (patch: Partial<TaskNotificationValue>) => void;
  onClearError: (key: 'notifyTo') => void;
}

const getChannelLogo = (channelValue: string): string | null => {
  const platform = PlatformRegistry.platformOfChannel(channelValue);
  return platform ? PlatformRegistry.logo(platform) : null;
};

const TaskNotificationFields: React.FC<TaskNotificationFieldsProps> = ({
  value,
  noneChannelValue,
  channelOptions,
  conversations,
  conversationsLoading,
  errors,
  onChange,
  onClearError,
}) => {
  const [channelDropdownOpen, setChannelDropdownOpen] = useState(false);
  const [conversationDropdownOpen, setConversationDropdownOpen] = useState(false);
  const channelDropdownRef = useRef<HTMLDivElement>(null);
  const conversationDropdownRef = useRef<HTMLDivElement>(null);
  const selectedLogo = getChannelLogo(value.notifyChannel);
  const selectedConversation = conversations.find(conversation => (
    conversationOptionMatchesValue(
      value.notifyChannel,
      conversation.conversationId,
      value.notifyTo,
    )
  ));
  const resolvedTargetLabel = selectedConversation
    ? formatConversationOptionLabel(selectedConversation)
    : value.notifyTo
      ? formatDeliveryTarget(value.notifyTo)
      : '';
  const showConversationSelector = Boolean(value.notifyChannel)
    && value.notifyChannel !== noneChannelValue
    && PlatformRegistry.isIMChannel(value.notifyChannel);
  const showPopoMentions = showConversationSelector
    && isPopoGroupDelivery(value.notifyChannel, value.notifyTo);
  const selectedChannel = channelOptions.find(option => (
    channelOptionMatchesSelection(option, value.notifyChannel, value.notifyAccountId)
  ));
  const selectedChannelLabel = selectedChannel
    ? formatChannelOptionLabel(selectedChannel, channelOptions)
    : (() => {
        if (value.notifyChannel === noneChannelValue) {
          return i18nService.t('scheduledTasksFormNotifyChannelNone');
        }
        const platform = PlatformRegistry.platformOfChannel(value.notifyChannel);
        if (platform) {
          return i18nService.t(platform) || PlatformRegistry.get(platform).label;
        }
        const option = channelOptions.find(channel => channel.value === value.notifyChannel);
        return option ? option.label : value.notifyChannel;
      })();

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        channelDropdownRef.current &&
        !channelDropdownRef.current.contains(event.target as Node)
      ) {
        setChannelDropdownOpen(false);
      }
      if (
        conversationDropdownRef.current &&
        !conversationDropdownRef.current.contains(event.target as Node)
      ) {
        setConversationDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <section className="space-y-2">
      <h3 className="m-0 text-[13px] font-medium leading-5 text-foreground">
        {i18nService.t('scheduledTasksFormNotify')}
      </h3>
      <TaskFormCard>
        <div className="relative w-full" ref={channelDropdownRef}>
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={channelDropdownOpen}
            onClick={() => setChannelDropdownOpen(open => !open)}
            className="flex min-h-[48px] w-full items-center justify-between gap-3 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/35"
          >
            <span className="shrink-0 text-sm leading-5 text-foreground">
              {i18nService.t('scheduledTasksFormNotifyChannel')}
            </span>
            <span className="flex min-w-0 items-center gap-2 text-sm text-foreground">
              {value.notifyChannel === noneChannelValue ? (
                <BellSlashIcon className="h-4 w-4 shrink-0 text-secondary" aria-hidden="true" />
              ) : selectedLogo ? (
                <img src={selectedLogo} alt="" className="h-4 w-4 shrink-0 rounded object-contain" />
              ) : null}
              <span className="truncate">{selectedChannelLabel}</span>
              <ChevronDownIcon
                className={`h-3.5 w-3.5 shrink-0 text-secondary transition-transform ${
                  channelDropdownOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </span>
          </button>

          {channelDropdownOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full z-50 mt-1 w-64 overflow-hidden rounded-xl border border-border bg-surface p-1 shadow-popover"
            >
              <div className="max-h-72 overflow-y-auto">
                <button
                  type="button"
                  role="menuitem"
                  className={`flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-[13px] text-foreground transition-colors hover:bg-surface-raised ${
                    value.notifyChannel === noneChannelValue ? 'bg-surface-raised' : ''
                  }`}
                  onClick={() => {
                    onChange({
                      notifyChannel: noneChannelValue,
                      notifyTo: '',
                      notifyAccountId: undefined,
                    });
                    setChannelDropdownOpen(false);
                  }}
                >
                  <BellSlashIcon className="h-4 w-4 shrink-0 text-secondary" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">
                    {i18nService.t('scheduledTasksFormNotifyChannelNone')}
                  </span>
                  {value.notifyChannel === noneChannelValue && (
                    <CheckIcon className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  )}
                </button>
                {channelOptions.map((channel) => {
                  const logo = getChannelLogo(channel.value);
                  const displayName = formatChannelOptionLabel(channel, channelOptions);
                  const isActive = channelOptionMatchesSelection(
                    channel,
                    value.notifyChannel,
                    value.notifyAccountId,
                  );
                  return (
                    <button
                      type="button"
                      role="menuitem"
                      key={`${channel.value}:${channel.accountId ?? ''}`}
                      className={`flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-[13px] text-foreground transition-colors hover:bg-surface-raised ${
                        isActive ? 'bg-surface-raised' : ''
                      }`}
                      onClick={() => {
                        onChange({
                          notifyChannel: channel.value,
                          notifyTo: '',
                          popoMentions: '',
                          notifyAccountId: channel.accountId,
                        });
                        setChannelDropdownOpen(false);
                      }}
                    >
                      {logo ? (
                        <img
                          src={logo}
                          alt={displayName}
                          className="h-4 w-4 shrink-0 rounded object-contain"
                        />
                      ) : (
                        <span className="h-4 w-4 shrink-0" />
                      )}
                      <span className="min-w-0 flex-1 truncate">{displayName}</span>
                      {isActive && (
                        <CheckIcon className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {showConversationSelector && (
          <div className="relative w-full" ref={conversationDropdownRef}>
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={conversationDropdownOpen}
              disabled={conversationsLoading}
              title={selectedConversation?.conversationId ?? value.notifyTo}
              onClick={() => {
                if (!conversationsLoading) {
                  setConversationDropdownOpen(open => !open);
                }
              }}
              className="flex min-h-[48px] w-full items-center justify-between gap-3 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/35 disabled:cursor-wait disabled:opacity-55"
            >
              <span className="shrink-0 text-sm leading-5 text-foreground">
                {i18nService.t('scheduledTasksFormNotifyTarget')}
              </span>
              <span className="flex min-w-0 items-center gap-2 text-sm text-foreground/85">
                <span className="truncate">
                  {conversationsLoading
                    ? i18nService.t('scheduledTasksFormNotifyConversationLoading')
                    : resolvedTargetLabel ||
                      i18nService.t('scheduledTasksFormNotifySelectConversation')}
                </span>
                <ChevronDownIcon
                  className={`h-3.5 w-3.5 shrink-0 text-secondary transition-transform ${
                    conversationDropdownOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </span>
            </button>

            {conversationDropdownOpen && !conversationsLoading && (
              <div
                role="menu"
                className="absolute right-0 top-full z-50 mt-1 w-72 overflow-hidden rounded-xl border border-border bg-surface p-1 shadow-popover"
              >
                <div className="max-h-72 overflow-y-auto">
                  {conversations.length === 0 ? (
                    <div className="px-2.5 py-2 text-[13px] text-secondary">
                      {i18nService.t('scheduledTasksFormNotifyNoConversationHint')}
                    </div>
                  ) : (
                    conversations.map((conversation) => {
                      const isActive = conversationOptionMatchesValue(
                        value.notifyChannel,
                        conversation.conversationId,
                        value.notifyTo,
                      );
                      return (
                        <button
                          type="button"
                          role="menuitem"
                          key={conversation.conversationId}
                          className={`flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-foreground transition-colors hover:bg-surface-raised ${
                            isActive ? 'bg-surface-raised' : ''
                          }`}
                          title={conversation.conversationId}
                          onClick={() => {
                            onChange({
                              notifyTo: conversation.conversationId,
                              ...(!isActive ? { popoMentions: '' } : {}),
                            });
                            setConversationDropdownOpen(false);
                            onClearError('notifyTo');
                          }}
                        >
                          <span className="min-w-0 flex-1 truncate">
                            {formatConversationOptionLabel(conversation)}
                          </span>
                          {isActive && (
                            <CheckIcon className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {showPopoMentions && (
          <TaskFormRow label={i18nService.t('scheduledTasksPopoMentionLabel')}>
            <input
              className="h-8 w-[200px] max-w-[58%] rounded-md border border-border bg-surface px-2 text-right text-sm text-foreground outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary/35"
              value={value.popoMentions}
              onChange={event => onChange({ popoMentions: event.target.value })}
              placeholder={i18nService.t('scheduledTasksPopoMentionPlaceholder')}
            />
          </TaskFormRow>
        )}
      </TaskFormCard>

      {errors.notifyTo && <p className="m-0 text-xs text-red-500">{errors.notifyTo}</p>}
      {showConversationSelector && conversations.length === 0 && !conversationsLoading && (
        <p className="m-0 text-xs text-secondary">
          {i18nService.t('scheduledTasksFormNotifyNoConversationHint')}
        </p>
      )}
      {showConversationSelector && conversations.length > 0 && !errors.notifyTo && (
        <p className="m-0 text-xs text-secondary">
          {i18nService.t('scheduledTasksFormNotifySelectConversationHint')}
        </p>
      )}
      {isWeixinChannel(value.notifyChannel) && (
        <p className="m-0 text-xs text-amber-600 dark:text-amber-400">
          {i18nService.t('scheduledTasksFormNotifyWeixinLimitHint')}
        </p>
      )}
      {errors.popoMentions && <p className="m-0 text-xs text-red-500">{errors.popoMentions}</p>}
    </section>
  );
};

export default TaskNotificationFields;

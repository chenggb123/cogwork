import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';

import { i18nService } from '../../services/i18n';
import MyAgentSidebarHeader from './MyAgentSidebarHeader';
import {
  DEFAULT_SIDEBAR_TASK_FILTER,
  EMPTY_SIDEBAR_TASK_STATUS_COUNTS,
  type SidebarTaskFilter,
  type SidebarTaskStatusCounts,
  SidebarTaskStatusFilter,
  SidebarTaskTimeFilter,
} from './taskFilter';

const renderHeader = (options: {
  taskFilter?: SidebarTaskFilter;
  taskStatusCounts?: SidebarTaskStatusCounts;
} = {}) => renderToStaticMarkup(
  React.createElement(MyAgentSidebarHeader, {
    taskFilter: options.taskFilter ?? DEFAULT_SIDEBAR_TASK_FILTER,
    taskStatusCounts: options.taskStatusCounts ?? EMPTY_SIDEBAR_TASK_STATUS_COUNTS,
    onTaskFilterChange: () => undefined,
    onSearch: () => undefined,
  }),
);

describe('MyAgentSidebarHeader', () => {
  test.each([
    { language: 'zh' as const, heading: '最近', filterLabel: '筛选任务', searchLabel: '搜索任务' },
    { language: 'en' as const, heading: 'Recent', filterLabel: 'Filter tasks', searchLabel: 'Search tasks' },
  ])('renders search and task filter actions under the recent heading in $language', ({ language, heading, filterLabel, searchLabel }) => {
    const originalLanguage = i18nService.getLanguage();
    try {
      i18nService.setLanguage(language, { persist: false });
      const html = renderHeader();

      const headingIndex = html.indexOf(`>${heading}<`);
      const searchIndex = html.indexOf(`aria-label="${searchLabel}"`);
      const filterIndex = html.indexOf(`aria-label="${filterLabel}"`);

      expect(headingIndex).toBeGreaterThanOrEqual(0);
      expect(searchIndex).toBeGreaterThan(headingIndex);
      expect(filterIndex).toBeGreaterThan(headingIndex);
      expect(html).toContain('sidebar-filter-icon h-4 w-4');
    } finally {
      i18nService.setLanguage(originalLanguage, { persist: false });
    }
  });

  test('highlights active filters and shows the attention indicator dot on the header filter button', () => {
    const activeHtml = renderHeader({
      taskFilter: {
        status: SidebarTaskStatusFilter.Running,
        time: SidebarTaskTimeFilter.All,
      },
      taskStatusCounts: { completedUnread: 2, pendingPermission: 0, running: 1 },
    });

    expect(activeHtml).toContain('bg-primary/10 text-primary');
    expect(activeHtml).toContain('data-active="true"');
    expect(activeHtml).toContain('h-[6px] w-[6px] rounded-full bg-primary');
    expect(activeHtml).not.toContain('animate-pulse');

    const pendingHtml = renderHeader({
      taskStatusCounts: { completedUnread: 0, pendingPermission: 1, running: 1 },
    });
    expect(pendingHtml).toContain('h-[6px] w-[6px] rounded-full bg-primary animate-pulse');

    const runningOnlyHtml = renderHeader({
      taskStatusCounts: { completedUnread: 0, pendingPermission: 0, running: 2 },
    });
    expect(runningOnlyHtml).not.toContain('bg-primary/10 text-primary');
    expect(runningOnlyHtml).not.toContain('data-active="true"');
    expect(runningOnlyHtml).not.toContain('rounded-full bg-primary');
  });
});

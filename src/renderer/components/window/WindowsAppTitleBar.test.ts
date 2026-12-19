import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test } from 'vitest';

import WindowsAppTitleBar from './WindowsAppTitleBar';

const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');

afterEach(() => {
  if (originalWindowDescriptor) {
    Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
    return;
  }
  Reflect.deleteProperty(globalThis, 'window');
});

const renderTitleBar = (
  platform: string,
  props: Partial<React.ComponentProps<typeof WindowsAppTitleBar>> = {},
) => {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { electron: { platform } },
  });

  return renderToStaticMarkup(React.createElement(WindowsAppTitleBar, {
    onToggleSidebar: () => undefined,
    searchLabel: 'Search tasks',
    ...props,
  }));
};

describe('WindowsAppTitleBar', () => {
  test('keeps the top bar focused on window and history controls without a brand lockup', () => {
    const html = renderTitleBar('win32', {
      onBack: () => undefined,
      onForward: () => undefined,
      canGoBack: true,
      canGoForward: false,
      backLabel: 'Back',
      forwardLabel: 'Forward',
    });

    expect(html).not.toContain('cogwork-brand-mark');
    expect(html).not.toContain('cogwork-wordmark');
    expect(html).toContain('aria-label="Back"');
    expect(html).toContain('aria-label="Forward"');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Forward"/);
    expect(html).toContain('bg-[var(--lobster-sidebar-bg)]');
    expect(html).not.toContain('linear-gradient');
  });

  test('moves search into the top bar only when the sidebar is collapsed', () => {
    const expanded = renderTitleBar('win32', {
      isSidebarCollapsed: false,
      onSearch: () => undefined,
      searchLabel: 'Search tasks',
    });
    expect(expanded).not.toContain('aria-label="Search tasks"');

    const collapsed = renderTitleBar('win32', {
      isSidebarCollapsed: true,
      onSearch: () => undefined,
      onNewChat: () => undefined,
      newChatLabel: 'New chat',
      updateBadge: React.createElement('button', null, 'Restart to update'),
    });
    expect(collapsed).toContain('aria-label="Search tasks"');
    expect(collapsed).toContain('aria-label="New chat"');
    expect(collapsed).toContain('Restart to update');
  });

  test.each(['darwin', 'linux'])('does not render on %s', (platform) => {
    expect(renderTitleBar(platform)).toBe('');
  });

  test('renders icon-only task search beside the sidebar toggle without duplicating the task filter', () => {
    const html = renderTitleBar('win32', {
      isSidebarCollapsed: true,
      sidebarToggleLabel: 'Toggle sidebar',
      onSearch: () => undefined,
      searchLabel: 'Search tasks',
    });

    const sidebarActionIndex = html.indexOf('aria-label="Toggle sidebar"');
    const searchActionIndex = html.indexOf('aria-label="Search tasks"');

    expect(sidebarActionIndex).toBeGreaterThanOrEqual(0);
    expect(searchActionIndex).toBeGreaterThan(sidebarActionIndex);
    expect(html).not.toContain('sidebar-filter-icon');
    expect(html).not.toContain('title="Search tasks');
    expect(html).not.toContain('>Search tasks<');
  });

  test('does not render task search when no search callback is provided', () => {
    const html = renderTitleBar('win32', { isSidebarCollapsed: true });

    expect(html).not.toContain('aria-label="Search tasks"');
  });

  test('uses uniform Windows caption glyphs with full-size hit targets', () => {
    const html = renderTitleBar('win32');

    expect(html.match(/w-\[46px\]/g)).toHaveLength(3);
    expect(html.match(/h-3 w-3/g)).toHaveLength(3);
    expect(html.match(/hover:bg-black\/\[0\.05\]/g)).toHaveLength(2);
    expect(html).toContain('aria-label="Minimize"');
    expect(html).toContain('aria-label="Maximize"');
    expect(html).toContain('aria-label="Close"');
    expect(html).toContain('bg-[var(--lobster-sidebar-bg)] pl-2');
  });
});

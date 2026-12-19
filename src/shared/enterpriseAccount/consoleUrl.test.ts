import { describe, expect, test } from 'vitest';

import {
  resolveEnterpriseAdminConsoleBaseUrl,
  resolveEnterpriseAdminConsoleRoute,
  resolveEnterpriseServerLoginUrl,
} from './consoleUrl';

describe('enterprise console URL', () => {
  test('derives the admin console from a self-hosted server base URL', () => {
    expect(resolveEnterpriseAdminConsoleBaseUrl({
      server: { baseUrl: 'https://cogwork.example.com/' },
    })).toBe('https://cogwork.example.com/admin/app');
    expect(resolveEnterpriseAdminConsoleRoute({
      server: { baseUrl: 'https://cogwork.example.com/prefix' },
    }, 'overview')).toBe('https://cogwork.example.com/prefix/admin/app/overview');
  });

  test('prefers an explicit admin console URL', () => {
    expect(resolveEnterpriseAdminConsoleBaseUrl({
      server: { baseUrl: 'https://ignored.example.com' },
      adminConsoleUrl: 'https://admin.example.com/console/',
    })).toBe('https://admin.example.com/console');
  });

  test('rejects unsafe URLs and missing enterprise configuration', () => {
    expect(resolveEnterpriseAdminConsoleBaseUrl(null)).toBeNull();
    expect(resolveEnterpriseAdminConsoleBaseUrl({})).toBeNull();
    expect(resolveEnterpriseAdminConsoleBaseUrl({
      adminConsoleUrl: 'javascript:alert(1)',
      server: { baseUrl: 'https://cogwork.example.com' },
    })).toBe('https://cogwork.example.com/admin/app');
    expect(resolveEnterpriseAdminConsoleBaseUrl({
      adminConsoleUrl: 'https://admin.example.com/?token=secret',
      server: { baseUrl: 'https://cogwork.example.com' },
    })).toBe('https://cogwork.example.com/admin/app');
  });

  test('resolves the self-hosted login endpoint from the enterprise server', () => {
    expect(resolveEnterpriseServerLoginUrl({
      server: { baseUrl: 'https://cogwork.example.com/prefix/' },
    })).toBe('https://cogwork.example.com/prefix/login');
    expect(resolveEnterpriseServerLoginUrl(null)).toBeNull();
  });
});

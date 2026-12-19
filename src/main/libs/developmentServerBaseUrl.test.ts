import { describe, expect, test } from 'vitest';

import { resolveDevelopmentServerBaseUrl } from './developmentServerBaseUrl';

describe('developmentServerBaseUrl', () => {
  test('uses a literal loopback server with an explicit port in development', () => {
    expect(resolveDevelopmentServerBaseUrl({
      developmentOverride: ' http://127.0.0.1:18878/ ',
      isDev: true,
      isPackaged: false,
    })).toBe('http://127.0.0.1:18878');
    expect(resolveDevelopmentServerBaseUrl({
      developmentOverride: 'https://[::1]:18878',
      isDev: true,
      isPackaged: false,
    })).toBe('https://[::1]:18878');
  });

  test('returns no server outside an unpackaged development build', () => {
    expect(resolveDevelopmentServerBaseUrl({
      developmentOverride: 'http://127.0.0.1:18878',
      isDev: false,
      isPackaged: false,
    })).toBeNull();
    expect(resolveDevelopmentServerBaseUrl({
      developmentOverride: 'http://127.0.0.1:18878',
      isDev: true,
      isPackaged: true,
    })).toBeNull();
  });

  test('rejects hostnames, remote hosts, non-HTTP URLs and missing ports', () => {
    for (const developmentOverride of [
      'http://localhost:18878',
      'https://server.example:18878',
      'file:///tmp/server',
    ]) {
      expect(() => resolveDevelopmentServerBaseUrl({
        developmentOverride,
        isDev: true,
        isPackaged: false,
      })).toThrow('literal loopback HTTP(S) address');
    }
    expect(() => resolveDevelopmentServerBaseUrl({
      developmentOverride: 'http://127.0.0.1',
      isDev: true,
      isPackaged: false,
    })).toThrow('explicit port');
  });

  test('rejects credentials, paths, queries and fragments', () => {
    for (const developmentOverride of [
      'http://user:secret@127.0.0.1:18878',
      'http://127.0.0.1:18878/prefix',
      'http://127.0.0.1:18878?mode=test',
      'http://127.0.0.1:18878#test',
    ]) {
      expect(() => resolveDevelopmentServerBaseUrl({
        developmentOverride,
        isDev: true,
        isPackaged: false,
      })).toThrow('credential-free origin URL');
    }
  });
});

import { describe, expect, it } from 'vitest';

import { legacyRemoteEnvironments, RemoteEnvironment, sameRemoteEnvironment } from './environment';

describe('remote client modes', () => {
  it('keeps test and production identities distinct', () => {
    expect(sameRemoteEnvironment(RemoteEnvironment.Test, RemoteEnvironment.Production)).toBe(false);
    expect(sameRemoteEnvironment('https://cogwork.corp.example.com/', 'https://cogwork.corp.example.com'))
      .toBe(true);
  });

  it('migrates only the configured self-hosted address', () => {
    expect(legacyRemoteEnvironments(RemoteEnvironment.Test, 'http://127.0.0.1:8080/'))
      .toEqual(['http://127.0.0.1:8080', RemoteEnvironment.Test]);
    expect(legacyRemoteEnvironments(
      RemoteEnvironment.Test,
      'https://cogwork.corp.example.com',
    )).toEqual(['https://cogwork.corp.example.com', RemoteEnvironment.Test]);
  });

  it('requires exact identity for unclassified historical signed scopes', () => {
    expect(sameRemoteEnvironment('https://unknown.example', 'https://unknown.example')).toBe(true);
    expect(sameRemoteEnvironment('https://unknown.example', 'https://unknown.example/')).toBe(true);
    expect(sameRemoteEnvironment('https://unknown.example', RemoteEnvironment.Test)).toBe(false);
  });
});

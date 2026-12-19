import http from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterEach, describe, expect, test } from 'vitest';

import {
  catalogGet,
  isAllowedCatalogUrl,
  setCatalogAccessTokenGetter,
} from './catalogRequest';

const servers: http.Server[] = [];

afterEach(async () => {
  setCatalogAccessTokenGetter(null);
  await Promise.all(servers.map(server => new Promise<void>(resolve => server.close(() => resolve()))));
  servers.length = 0;
});

describe('catalog request transport', () => {
  test('allows HTTPS and loopback HTTP only', () => {
    expect(isAllowedCatalogUrl('https://catalog.corp.example.com/mcp')).toBe(true);
    expect(isAllowedCatalogUrl('http://127.0.0.1:7801/catalog/mcp')).toBe(true);
    expect(isAllowedCatalogUrl('http://localhost:7801/catalog/mcp')).toBe(true);
    expect(isAllowedCatalogUrl('http://catalog.corp.example.com/mcp')).toBe(false);
  });

  test('fetches a catalog from loopback HTTP for local self-hosting', async () => {
    const server = http.createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end('{"ok":true}');
    });
    servers.push(server);
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;

    const body = await new Promise<string>((resolve, reject) => {
      const request = catalogGet(
        `http://127.0.0.1:${port}/catalog/mcp`,
        { timeout: 2000 },
        response => {
          const chunks: Buffer[] = [];
          response.on('data', chunk => chunks.push(Buffer.from(chunk)));
          response.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
          response.on('error', reject);
        },
      );
      request.on('error', reject);
    });
    expect(body).toBe('{"ok":true}');
  });

  test('rejects non-loopback HTTP before opening a request', () => {
    expect(() => catalogGet('http://catalog.corp.example.com/mcp', {}, () => {})).toThrow(/HTTPS/u);
  });

  test('adds the current enterprise access token to catalog requests', async () => {
    let receivedAuthorization = '';
    const server = http.createServer((request, response) => {
      receivedAuthorization = request.headers.authorization ?? '';
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end('{}');
    });
    servers.push(server);
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    setCatalogAccessTokenGetter(() => 'member-access-token');

    await new Promise<void>((resolve, reject) => {
      const request = catalogGet(
        `http://127.0.0.1:${port}/catalog/skills`,
        { timeout: 2000 },
        response => {
          response.resume();
          response.on('end', resolve);
          response.on('error', reject);
        },
      );
      request.on('error', reject);
    });
    expect(receivedAuthorization).toBe('Bearer member-access-token');
  });
});

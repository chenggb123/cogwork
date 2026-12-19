import http, {
  type ClientRequest,
  type IncomingHttpHeaders,
  type IncomingMessage,
} from 'node:http';
import https from 'node:https';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

interface CatalogRequestOptions {
  timeout?: number;
  headers?: IncomingHttpHeaders;
}

let accessTokenGetter: (() => string | null) | null = null;

/** Set by the main process so enterprise catalogs can be scoped per member. */
export const setCatalogAccessTokenGetter = (
  getter: (() => string | null) | null,
): void => {
  accessTokenGetter = getter;
};

export const isAllowedCatalogUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:'
      || (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname));
  } catch {
    return false;
  }
};

/**
 * Anonymous enterprise catalogs normally use HTTPS. Local development and
 * loopback verification may use HTTP; non-loopback HTTP remains rejected.
 */
export const catalogGet = (
  url: string,
  options: CatalogRequestOptions,
  onResponse: (response: IncomingMessage) => void,
): ClientRequest => {
  if (!isAllowedCatalogUrl(url)) {
    throw new Error('Catalog URL must use HTTPS (HTTP is allowed only for loopback)');
  }
  const parsed = new URL(url);
  const accessToken = accessTokenGetter?.()?.trim();
  const headers: IncomingHttpHeaders = {
    ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
    ...(options.headers ?? {}),
  };
  const requestOptions = {
    ...options,
    headers,
  };
  return parsed.protocol === 'http:'
    ? http.get(url, requestOptions, onResponse)
    : https.get(url, requestOptions, onResponse);
};

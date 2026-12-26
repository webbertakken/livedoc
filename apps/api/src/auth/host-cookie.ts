// The api's own cookies (docs/specs/014-identity/auth-and-guest-access.md): named and flagged by whether the host is
// on HTTPS, always `HttpOnly` and `SameSite=Lax`, and sent to one path only.
import type { Env } from '../types';
import { identityConfigOf } from './identity-config';

export type HostCookie = {
  /** The name after the host's prefix, `livedoc.` included. */
  name: string;
  /** The one path the browser sends it to. */
  path: string;
};

// A host without sign-in names no origin of its own: the request's address tells.
function onHttps(env: Env, request: Request): boolean {
  return !(identityConfigOf(env).origin ?? request.url).startsWith('http://');
}

const nameOn = (https: boolean, { name }: HostCookie) => `${https ? '__Secure-' : ''}${name}`;

/** The `Set-Cookie` line that keeps `value` for `maxAgeS` seconds; an empty value for 0 seconds forgets the cookie. */
export function hostCookieLine(
  env: Env,
  request: Request,
  cookie: HostCookie,
  value: string,
  maxAgeS: number,
): string {
  const https = onHttps(env, request);
  return `${nameOn(https, cookie)}=${value}; Max-Age=${maxAgeS}; Path=${cookie.path}; HttpOnly; SameSite=Lax${https ? '; Secure' : ''}`;
}

/** What the request carries for `cookie`, null for none. Nothing is checked: a cookie is the caller's word. */
export function hostCookieValue(env: Env, request: Request, cookie: HostCookie): string | null {
  const name = nameOn(onHttps(env, request), cookie);
  const pair = (request.headers.get('Cookie') ?? '')
    .split(/;\s*/)
    .find((each) => each.startsWith(`${name}=`));
  return pair?.slice(name.length + 1) || null;
}

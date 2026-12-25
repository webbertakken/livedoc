// The browser that signed in to an address with a code before (docs/specs/014-identity/auth-and-guest-access.md "How
// often a code may be asked for"). Its cookie says so for that one address, so what strangers ask in the address's
// name never holds the person up there. It opens nothing: all it gives is a code of one's own in one's own mailbox.
import { bytesToBase64Url } from '@livedoc/api-schema';
import type { Env } from '../types';
import { deriveSigningKey, guestKeySecret } from './guest-key';
import { identityConfigOf } from './identity-config';
import { timingSafeEqual } from './timing-safe';

// Long enough for somebody who comes back once a season. Safe range: 30 days (a session's life) to 400 days, the most
// a browser keeps a cookie.
export const KNOWN_BROWSER_TTL_S = 15_552_000;

type HostCookie = { name: string; secure: boolean };

function cookieOf(env: Env): HostCookie {
  const secure = !identityConfigOf(env).origin?.startsWith('http://');
  return { name: `${secure ? '__Secure-' : ''}livedoc.known_browser`, secure };
}

async function signatureOf(env: Env, email: string, expiresAt: number): Promise<string | null> {
  const secret = guestKeySecret(env);
  if (!secret) return null;
  const key = await deriveSigningKey(secret, 'livedoc-known-browser');
  const signed = new TextEncoder().encode(`${expiresAt}:${email}`);
  return bytesToBase64Url(await crypto.subtle.sign('HMAC', key, signed));
}

/** The Set-Cookie line for a browser that just signed in to `email` with a code; null on a host without a secret. */
export async function knownBrowserCookie(
  env: Env,
  email: string,
  now: number,
): Promise<string | null> {
  const expiresAt = now + KNOWN_BROWSER_TTL_S * 1000;
  const signature = await signatureOf(env, email, expiresAt);
  if (!signature) return null;
  const { name, secure } = cookieOf(env);
  return `${name}=${expiresAt}.${signature}; Max-Age=${KNOWN_BROWSER_TTL_S}; Path=/api/auth; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}

export async function isKnownBrowser(
  request: Request,
  env: Env,
  email: string,
  now: number,
): Promise<boolean> {
  const { name } = cookieOf(env);
  const value = (request.headers.get('Cookie') ?? '')
    .split(/;\s*/)
    .find((cookie) => cookie.startsWith(`${name}=`))
    ?.slice(name.length + 1);
  const [expiresAt, signature] = (value ?? '').split('.');
  if (!signature || !(Number(expiresAt) > now)) return false;
  const expected = await signatureOf(env, email, Number(expiresAt));
  return expected !== null && timingSafeEqual(expected, signature);
}

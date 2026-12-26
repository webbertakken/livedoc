// The guest cookie (docs/specs/014-identity/auth-and-guest-access.md "The guest cookie"): the guest id and its
// signature where no script can write them, because a browser may delete everything scripts wrote. One route reads it.
import type { Env } from '../types';
import { guestSignatureEnforced } from './guest-rest';
import { hostCookieLine, hostCookieValue, type HostCookie } from './host-cookie';
import { verifyOwnerId } from './owner-signature';

/** A guest as this host knows one: an id, and the signature that proves it (null on a host that signs nothing). */
export type ProvenGuest = { ownerId: string; ownerSig: string | null };

// 400 days, the most a browser keeps a cookie. Safe range: 60 days, twice the browser's asking, to 400.
export const GUEST_COOKIE_TTL_S = 34_560_000;

const COOKIE: HostCookie = { name: 'livedoc.guest', path: '/api/guest-id' };

// A guest id's shape, which an account id never has.
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Whether one of this site's own pages made the request, so that nobody else can read or set a browser's guest. */
export function fromOwnPage(request: Request): boolean {
  const site = request.headers.get('Sec-Fetch-Site');
  if (site !== null) return site === 'same-origin';
  return request.headers.get('Origin') === new URL(request.url).origin;
}

/** The guest an id and its signature prove, null when they prove none. */
async function provenGuest(
  env: Env,
  ownerId: string | null | undefined,
  ownerSig: string | null | undefined,
): Promise<ProvenGuest | null> {
  if (!ownerId || !UUID.test(ownerId)) return null;
  if (!guestSignatureEnforced(env)) return { ownerId, ownerSig: null };
  if (!ownerSig || !(await verifyOwnerId(env, ownerId, ownerSig))) return null;
  return { ownerId, ownerSig };
}

export function guestOfHeaders(env: Env, request: Request): Promise<ProvenGuest | null> {
  return provenGuest(env, request.headers.get('X-Owner-Id'), request.headers.get('X-Owner-Sig'));
}

export function guestOfCookie(env: Env, request: Request): Promise<ProvenGuest | null> {
  const [ownerId, ownerSig] = (hostCookieValue(env, request, COOKIE) ?? '').split('.');
  return provenGuest(env, ownerId, ownerSig);
}

export function guestCookie(env: Env, request: Request, guest: ProvenGuest): string {
  const value = guest.ownerSig ? `${guest.ownerId}.${guest.ownerSig}` : guest.ownerId;
  return hostCookieLine(env, request, COOKIE, value, GUEST_COOKIE_TTL_S);
}

export function forgottenGuestCookie(env: Env, request: Request): string {
  return hostCookieLine(env, request, COOKIE, '', 0);
}

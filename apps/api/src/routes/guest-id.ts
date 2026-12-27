// POST /api/guest-id: which guest this browser is (docs/specs/014-identity/auth-and-guest-access.md "Signed guest ids",
// "The guest cookie").
//
// The guest its headers prove, else the guest its cookie proves, else a new one. The SERVER makes the id (a fresh UUID)
// and signs it, so a caller can only ever hold a signature for an id it was handed, never for one it saw in somebody
// else's document or presence frame. The live app keeps both and sends them with every owner-scoped request and with
// /api/migrate (auth/owner-signature.ts).
//
// On a guest-only host (no secret) the signature is null: nothing there requires one.

import { fromOwnPage, guestCookie, guestOfCookie, guestOfHeaders } from '../auth/guest-cookie';
import type { ProvenGuest } from '../auth/guest-cookie';
import { signOwnerId } from '../auth/owner-signature';
import { json, notFound } from '../responses';
import type { Env } from '../types';
import { readOptionalBody, type RouteContext } from './context';

export async function handleGuestId(ctx: RouteContext): Promise<Response> {
  const { request, env, segments } = ctx;
  if (!(segments[1] === 'guest-id' && segments.length === 2)) return notFound();
  if (request.method !== 'POST') return notFound();
  const body = await readOptionalBody(request);
  if (body instanceof Response) return body;

  const ownPage = fromOwnPage(request);
  const held = await guestOfHeaders(env, request);
  const returning = held ?? (ownPage ? await guestOfCookie(env, request) : null);
  if (returning && !held) console.info('[guest-id] returned from=cookie');
  if (!returning && body.returningOnly === true) {
    return json({ ownerId: null, ownerSig: null, returning: false });
  }
  const guest = returning ?? (await newGuest(env));
  return json(
    { ...guest, returning: returning !== null },
    ownPage ? { headers: { 'Set-Cookie': guestCookie(env, request, guest) } } : {},
  );
}

async function newGuest(env: Env): Promise<ProvenGuest> {
  const ownerId = crypto.randomUUID();
  return { ownerId, ownerSig: await signOwnerId(env, ownerId) };
}

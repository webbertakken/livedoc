// Resolve a guest identity that is SIGNED wherever the host signs, so the sign-in migrate can later prove possession
// of the guest id rather than merely knowing it (docs/specs/014-identity/auth-and-guest-access.md "Signed guest ids":
// guest ids leak via DTOs / presence, so "knows the id" must not be enough to claim its data).
//
// States handled:
//   - Already signed ({id, sig} both stored): use it, no waiting. Once in a while the api is asked in the background to
//     keep it in the guest cookie too, for a browser that forgets what scripts wrote ("The guest cookie").
//   - No id, or an unsigned one: ask the api which guest this browser is. It answers the one its cookie proves, else a
//     new one. A host with sign-in signs it; adopt it. An unsigned id from before is replaced, not moved: the host
//     refuses it on every owner-scoped route, and it can never move into an account.
//   - A host that signs nothing (guest-only): an unsigned id is all a guest needs; keep the one there is.
//   - Offline / the api does not answer: keep any existing id, else mint a local unsigned one. The guest still works; a
//     later online load signs it.

import {
  ensureGuestSelfId,
  getGuestSelfId,
  getGuestSelfSig,
  reportParticipantCreated,
  setGuestIdentity,
} from './local-identity';
import {
  readLocalStorageSafe,
  removeLocalStorageSafe,
  writeLocalStorageSafe,
} from './local-storage-safe';
import { apiAskGuestId, apiAskReturningGuestId } from './api/self';

type GuestIdentity = { id: string; sig: string | null };

// When the api last put this browser's guest in the cookie. Gone with everything else a browser forgets, and then the
// api is asked anyway.
const COOKIE_KEPT_AT_KEY = 'livedoc:v2:guest-cookie-kept-at';
// Safe range: a day to a third of the cookie's 400 days (GUEST_COOKIE_TTL_S in apps/api/src/auth/guest-cookie.ts).
const COOKIE_RENEWAL_MS = 30 * 86_400_000;

// Concurrent callers (the Explorer and its panels, a StrictMode double
// effect) share one resolution instead of each minting a different id, and
// each counting a new visitor, before the first one lands in storage.
let inflight: Promise<GuestIdentity> | null = null;

export function ensureSignedGuestIdentity(): Promise<GuestIdentity> {
  if (!inflight) {
    inflight = resolveSignedGuestIdentity().finally(() => {
      inflight = null;
    });
  }
  return inflight;
}

/**
 * Finds the guest this browser was before, for a page that needs none of its own: the sign-in pages, so that what the
 * guest shared moves into the account though the browser forgot the id. Makes nobody new.
 */
export async function findReturningGuest(): Promise<void> {
  if (getGuestSelfId()) return;
  const found = await apiAskReturningGuestId();
  if (!found || getGuestSelfId()) return;
  adopt(found.ownerId, found.ownerSig);
}

async function resolveSignedGuestIdentity(): Promise<GuestIdentity> {
  const existingId = getGuestSelfId();
  const existingSig = getGuestSelfSig();
  if (existingId && existingSig) {
    void renewGuestCookie(existingId);
    return { id: existingId, sig: existingSig };
  }

  const answer = await apiAskGuestId(existingId);
  if (!answer) {
    // Offline / error: keep any existing id, else mint a local UUID.
    return { id: existingId ?? ensureGuestSelfId(), sig: null };
  }
  // No id at all, and no guest from before → this browser has never had a participant: the daily new-visitors signal
  // (docs/specs/017-telemetry/telemetry.md). Emitted here rather than up front so the offline fallback doesn't double
  // count (ensureGuestSelfId reports its own mint), and through the once-per-load reportParticipantCreated so a local
  // mint that raced this one's network round-trip doesn't count the browser twice.
  const isNewVisitor = !existingId && !answer.returning;
  // A host that signs nothing: keep an existing id (don't churn it), else adopt the answer's.
  const id = answer.ownerSig ? answer.ownerId : (existingId ?? answer.ownerId);
  if (existingId && id !== existingId) console.warn('[guest-identity] unsigned_id_replaced');
  adopt(id, answer.ownerSig);
  if (isNewVisitor) reportParticipantCreated();
  return { id, sig: answer.ownerSig };
}

function adopt(id: string, sig: string | null): void {
  setGuestIdentity(id, sig);
  rememberCookieKept();
}

const rememberCookieKept = () => writeLocalStorageSafe(COOKIE_KEPT_AT_KEY, String(Date.now()));

async function renewGuestCookie(id: string): Promise<void> {
  const keptAt = Number(readLocalStorageSafe(COOKIE_KEPT_AT_KEY) ?? 0);
  if (Date.now() - keptAt < COOKIE_RENEWAL_MS) return;
  // Before the answer, so that one tab asks and not each of them; taken back when it was in vain.
  rememberCookieKept();
  const answer = await apiAskGuestId(id);
  if (answer?.ownerId === id) return;
  removeLocalStorageSafe(COOKIE_KEPT_AT_KEY);
  console.warn('[guest-identity] cookie_not_renewed');
}

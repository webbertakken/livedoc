// How long the room believes what the api told it about a session (docs/specs/015-api/api.md "An admission has an
// end"). Pure: the api stamps the end on every way in, the room judges a renewal, and both read the rule here.

import { isAccessLevel, levelAtLeast, type AccessLevel } from '@livedoc/api-schema';

// How long an admission holds before the page has to show its access again. As long as a session token, so a
// signed-out device leaves a room when its other requests stop. Shorter ends a forgotten change sooner and asks more
// often; one renewal is one api request and writes nothing. Safe range: 5 min to 1 h.
export const ADMISSION_HOLD_MS = 15 * 60_000;

// Set by the api on every upgrade, like the room's other verified headers.
export const ADMISSION_UNTIL_HEADER = 'X-Verified-Until';

/** Until when an admission given now holds: the hold, or the end of what gave it when that comes first. */
export function admissionUntil(endsAt: number | null | undefined, now: number): number {
  return Math.min(now + ADMISSION_HOLD_MS, endsAt ?? Infinity);
}

/** The earliest of the ends given, or null when none is. */
export function earliestEnd(...ends: (number | null | undefined)[]): number | null {
  const known = ends.filter((end): end is number => typeof end === 'number');
  return known.length === 0 ? null : Math.min(...known);
}

/** What the api tells the room when a page showed its access again: who it is now, and the ask it answers. */
export type AdmissionRenewal = {
  ask: string;
  role: AccessLevel;
  tabScope: string | null;
  shareCode: string | null;
  account: boolean;
  personTag: string | null;
  workbenchPairing: string | null;
  adderKey: string | null;
  owner: boolean;
  payer: string | null;
  until: number;
};

/** What became of a renewal: `unknown` answers an ask the room no longer waits on, `narrowed` ended the session. */
export type RenewalOutcome = 'renewed' | 'unknown' | 'narrowed';

const isText = (value: unknown): value is string => typeof value === 'string';
const isTextOrNull = (value: unknown): value is string | null => value === null || isText(value);

/** The renewal a request body names, or null when it is not one. */
export function parseAdmissionRenewal(body: unknown): AdmissionRenewal | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Partial<Record<keyof AdmissionRenewal, unknown>>;
  if (!isText(b.ask) || !isAccessLevel(b.role) || typeof b.until !== 'number') return null;
  if (typeof b.account !== 'boolean' || typeof b.owner !== 'boolean') return null;
  if (!isTextOrNull(b.tabScope) || !isTextOrNull(b.shareCode) || !isTextOrNull(b.personTag))
    return null;
  if (!isTextOrNull(b.workbenchPairing) || !isTextOrNull(b.adderKey) || !isTextOrNull(b.payer))
    return null;
  return b as AdmissionRenewal;
}

/**
 * Whether what the page holds now still covers what its session was admitted with. The page and the room both work
 * by the level and the tab of the admission, so a wider grant leaves those as they are, and a narrower one ends the
 * session: the page loads again into what it may still have.
 */
export function renewalCovers(
  session: { verifiedRole?: AccessLevel; tabScope?: string | null },
  renewal: Pick<AdmissionRenewal, 'role' | 'tabScope'>,
): boolean {
  if (!session.verifiedRole || !levelAtLeast(renewal.role, session.verifiedRole)) return false;
  return renewal.tabScope === null || renewal.tabScope === (session.tabScope ?? null);
}

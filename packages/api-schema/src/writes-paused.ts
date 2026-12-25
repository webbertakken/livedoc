// A payer past its ceiling (docs/specs/016-platform/written-rows.md "What a person reads"): how the api and a room say
// so, and how the editor hears it.

/** On a 429 `writes_paused`: when changes are taken again, in ms. */
export const WRITES_PAUSED_UNTIL_HEADER = 'X-Livedoc-Writes-Paused-Until';
export const WRITES_PAUSED = 'writes_paused';

/** What a room tells a session whose changes it does not store until `until` (ms); 0 once it does again. */
export type WritesPausedMessage = { kind: 'writes-paused'; until: number };

/** The header's moment, or null when it carries none. */
export function writesPausedUntil(value: string | null | undefined): number | null {
  const until = value ? Number(value) : Number.NaN;
  return Number.isSafeInteger(until) && until > 0 ? until : null;
}

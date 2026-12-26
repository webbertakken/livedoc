// A document whose room has not told all it holds (docs/specs/009-elements/images.md "Asking the rooms"): what both
// sweeps wait for, and when its room is asked again (untold-holds.ts).

/** SQL true where document `d` (aliased) may hold more than D1 knows. */
export const UNTOLD_DOCUMENT = '(d.content_summary IS NULL OR d.holds_ask_at IS NOT NULL)';

/** (default) A room that could not tell is asked again after an hour. */
export const HOLDS_RETRY_MS = 60 * 60_000;

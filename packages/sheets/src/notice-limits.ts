// A spreadsheet's notification rules (docs/specs/029-sheets/settings.md "Notification rules"): when their emails go and
// how much each holds.

const MINUTE_MS = 60 * 1000;

/** A right-away email waits this long after the first write it holds, for the writes after it (D565). Safe: 1-60 min. */
export const SHEET_NOTICE_WINDOW_MS = 5 * MINUTE_MS;
/** The hour, in UTC, a daily digest goes (D566). Safe: 0-23. */
export const SHEET_NOTICE_DIGEST_HOUR_UTC = 7;
/** The lines an email shows at most, then "and N more": a text document's excerpt cap. Safe: 5-100. */
export const SHEET_NOTICE_LINES_MAX = 20;
/** The sheets a writer's line names at most, then "and N more sheets". Safe: 1-10. */
export const SHEET_NOTICE_SHEETS_NAMED = 3;

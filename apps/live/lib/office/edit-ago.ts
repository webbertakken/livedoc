// How long ago an edit was, in British English (editing-surface.md "The title row"; settings.md "Activity
// Dashboard"): "just now" under a minute, else minutes, hours or days.
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ago = new Intl.RelativeTimeFormat('en-GB', { numeric: 'always' });

/** How long ago, in words: "just now" under a minute, else minutes, hours or days. */
export function lastEditAgo(at: number, now: number): string {
  const elapsed = Math.max(0, now - at);
  if (elapsed < MINUTE) return 'just now';
  if (elapsed < HOUR) return ago.format(-Math.floor(elapsed / MINUTE), 'minute');
  if (elapsed < DAY) return ago.format(-Math.floor(elapsed / HOUR), 'hour');
  return ago.format(-Math.floor(elapsed / DAY), 'day');
}

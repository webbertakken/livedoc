// How a design heads a list ordered by change (docs/specs/013-workspace/explorer-designs.md "Daybook", "Lightbox"): a
// day for the last two weeks, then a week, then a month, so a heading is as exact as a person's memory of it.
import { dateKey } from '@livedoc/ui';

const DAY_MS = 86_400_000;
/** Days are named one by one this far back. */
export const DAY_GROUPS_REACH = 14;
/** Weeks are named this far back; older documents fall under their month. */
export const WEEK_GROUPS_REACH = 56;

export type TimeGroup = {
  key: string;
  kind: 'day' | 'week' | 'month';
  /** What it is called: Today, Monday, Week of 3 March, February. */
  label: string;
  /** The date beside a day's name, for a day not named by its date. */
  date: string | null;
  /** The earliest instant it holds. */
  from: number;
};

const startOfDay = (at: number) => new Date(at).setHours(0, 0, 0, 0);
const daysBefore = (at: number, days: number) => {
  const d = new Date(at);
  d.setDate(d.getDate() - days);
  return d.getTime();
};
/** The Monday that opens an instant's week. */
export const startOfWeek = (at: number) =>
  daysBefore(startOfDay(at), (new Date(at).getDay() + 6) % 7);

// One formatter each: making one costs more than a hundred uses of it, and a list has a thousand rows.
const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat('en-GB', options);
  return (at: number) => formatter.format(at);
};
const weekdayOf = format({ weekday: 'long' });
const shortWeekdayOf = format({ weekday: 'short' });
const dayAndMonth = format({ day: 'numeric', month: 'short' });
const monthOf = format({ month: 'long' });
const monthAndYearOf = format({ month: 'long', year: 'numeric' });
const shortMonthAndYearOf = format({ month: 'short', year: 'numeric' });
const clock = format({ hour: '2-digit', minute: '2-digit' });

export function timeGroupOf(at: number, now: number): TimeGroup {
  const today = startOfDay(now);
  const day = startOfDay(at);
  // A clock ahead of this one still files under today.
  const age = Math.max(0, Math.round((today - day) / DAY_MS));
  if (age < DAY_GROUPS_REACH) {
    const label = age === 0 ? 'Today' : age === 1 ? 'Yesterday' : weekdayOf(at);
    return { key: dateKey(day), kind: 'day', label, date: dayAndMonth(at), from: day };
  }
  if (age < WEEK_GROUPS_REACH) {
    const monday = startOfWeek(at);
    return {
      key: `w${dateKey(monday)}`,
      kind: 'week',
      label: `Week of ${dayAndMonth(monday)}`,
      date: null,
      from: monday,
    };
  }
  const d = new Date(at);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return {
    key: `m${d.getFullYear()}-${d.getMonth()}`,
    kind: 'month',
    label: (sameYear ? monthOf : monthAndYearOf)(at),
    date: null,
    from: new Date(d.getFullYear(), d.getMonth(), 1).getTime(),
  };
}

/** Rows in the order given (newest change first), cut where the heading changes. */
export function groupByTime<D extends { savedAt: number }>(
  docs: readonly D[],
  now: number,
): (TimeGroup & { items: D[] })[] {
  const groups: (TimeGroup & { items: D[] })[] = [];
  for (const doc of docs) {
    const last = groups.at(-1);
    // Newest first, so a row no older than the heading's first instant stands under it: no date is worked out for it.
    if (last && doc.savedAt >= last.from) {
      last.items.push(doc);
      continue;
    }
    const group = timeGroupOf(doc.savedAt, now);
    if (last?.key === group.key) last.items.push(doc);
    else groups.push({ ...group, items: [doc] });
  }
  return groups;
}

/** What a row's heading does not already say: a clock time under a day, a date under a week or a month. */
export function rowTime(at: number, kind: TimeGroup['kind'] | null, now: number): string {
  if (kind === 'day') return clock(at);
  return touchedLabel(at, now);
}

/** When a row changed, as short as its heading allows: a clock time today, else the day. */
export function touchedLabel(at: number, now: number): string {
  const today = startOfDay(now);
  if (at >= today) return clock(at);
  const age = Math.round((today - startOfDay(at)) / DAY_MS);
  if (age === 1) return 'Yesterday';
  if (age < 7) return shortWeekdayOf(at);
  if (new Date(at).getFullYear() === new Date(now).getFullYear()) return dayAndMonth(at);
  return shortMonthAndYearOf(at);
}

/** The same as short as it goes, where a name needs the room: yesterday is its weekday too. */
export function touchedShort(at: number, now: number): string {
  const label = touchedLabel(at, now);
  return label === 'Yesterday' ? shortWeekdayOf(at) : label;
}

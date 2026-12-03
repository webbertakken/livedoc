// Dates and times as Acrobat's own date and time formats write and read them (docs/specs/035-pdf-documents/fields.md
// "Formats and calculations": `AFDate_*`, `AFTime_*`): by the format's own pattern, never by the person's locale or
// the browser's date parser. A date is held as its parts, reckoned in UTC so no time zone moves it.

/** `AFDate_Format`'s formats, by the number Acrobat writes. */
export const DATE_FORMATS = [
  'm/d',
  'm/d/yy',
  'mm/dd/yy',
  'mm/yy',
  'd-mmm',
  'd-mmm-yy',
  'dd-mmm-yy',
  'yy-mm-dd',
  'mmm-yy',
  'mmmm-yy',
  'mmm d, yyyy',
  'mmmm d, yyyy',
  'm/d/yy h:MM tt',
  'm/d/yy HH:MM',
] as const;
/** `AFTime_Format`'s formats, by the number Acrobat writes. */
export const TIME_FORMATS = ['HH:MM', 'h:MM tt', 'HH:MM:ss', 'h:MM:ss tt'] as const;

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;
const DAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

/** A moment as its parts: month 0 to 11. */
export type DateParts = {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hours: number;
  readonly minutes: number;
  readonly seconds: number;
};

const PATTERN = /(mmmm|mmm|mm|m|dddd|ddd|dd|d|yyyy|yy|HH|H|hh|h|MM|M|ss|s|tt|t|\\.)/g;

/** The parts of a moment, a day past its month run into the next, as a JavaScript date runs it. */
function settled(parts: DateParts): DateParts {
  const at = new Date(
    Date.UTC(parts.year, parts.month, parts.day, parts.hours, parts.minutes, parts.seconds),
  );
  // Date.UTC reads a year under 100 as 1900 and later: the year is set again as given.
  if (parts.year >= 0 && parts.year < 100) at.setUTCFullYear(parts.year);
  return {
    year: at.getUTCFullYear(),
    month: at.getUTCMonth(),
    day: at.getUTCDate(),
    hours: at.getUTCHours(),
    minutes: at.getUTCMinutes(),
    seconds: at.getUTCSeconds(),
  };
}

const pad = (n: number, width = 2): string => String(n).padStart(width, '0');

/** A moment written in `format` (Acrobat's `util.printd`). */
export function printDate(format: string, given: DateParts): string {
  const p = settled(given);
  const twelve = 1 + ((p.hours + 11) % 12);
  const weekday = new Date(Date.UTC(p.year, p.month, p.day)).getUTCDay();
  return format.replace(PATTERN, (token: string) => {
    switch (token) {
      case 'mmmm':
        return MONTHS[p.month]!;
      case 'mmm':
        return MONTHS[p.month]!.slice(0, 3);
      case 'mm':
        return pad(p.month + 1);
      case 'm':
        return String(p.month + 1);
      case 'dddd':
        return DAYS[weekday]!;
      case 'ddd':
        return DAYS[weekday]!.slice(0, 3);
      case 'dd':
        return pad(p.day);
      case 'd':
        return String(p.day);
      case 'yyyy':
        return pad(p.year, 4);
      case 'yy':
        return pad(p.year % 100);
      case 'HH':
        return pad(p.hours);
      case 'H':
        return String(p.hours);
      case 'hh':
        return pad(twelve);
      case 'h':
        return String(twelve);
      case 'MM':
        return pad(p.minutes);
      case 'M':
        return String(p.minutes);
      case 'ss':
        return pad(p.seconds);
      case 's':
        return String(p.seconds);
      case 'tt':
        return p.hours < 12 ? 'am' : 'pm';
      case 't':
        return p.hours < 12 ? 'a' : 'p';
      default:
        // An escaped character is written as it is.
        return token.charAt(1);
    }
  });
}

type Reading = { pattern: string; read: (text: string, parts: Mutable) => void };
type Mutable = { -readonly [K in keyof DateParts]: DateParts[K] } & { am: boolean | null };

const number = (pattern: string, set: (n: number, parts: Mutable) => void): Reading => ({
  pattern,
  read: (text, parts) => set(parseInt(text, 10), parts),
});
const READINGS: Readonly<Record<string, Reading>> = {
  mmmm: {
    pattern: `(${MONTHS.join('|')})`,
    read: (text, p) => void (p.month = MONTHS.indexOf(text as (typeof MONTHS)[number])),
  },
  mmm: {
    pattern: `(${MONTHS.map((m) => m.slice(0, 3)).join('|')})`,
    read: (text, p) => void (p.month = MONTHS.findIndex((m) => m.startsWith(text))),
  },
  mm: number('(\\d{2})', (n, p) => void (p.month = n - 1)),
  m: number('(\\d{1,2})', (n, p) => void (p.month = n - 1)),
  dddd: { pattern: `(${DAYS.join('|')})`, read: () => {} },
  ddd: { pattern: `(${DAYS.map((d) => d.slice(0, 3)).join('|')})`, read: () => {} },
  dd: number('(\\d{2})', (n, p) => void (p.day = n)),
  d: number('(\\d{1,2})', (n, p) => void (p.day = n)),
  yyyy: number('(\\d{4})', (n, p) => void (p.year = n)),
  yy: number('(\\d{2})', (n, p) => void (p.year = 2000 + n)),
  HH: number('(\\d{2})', (n, p) => void (p.hours = n)),
  H: number('(\\d{1,2})', (n, p) => void (p.hours = n)),
  hh: number('(\\d{2})', (n, p) => void (p.hours = n)),
  h: number('(\\d{1,2})', (n, p) => void (p.hours = n)),
  MM: number('(\\d{2})', (n, p) => void (p.minutes = n)),
  M: number('(\\d{1,2})', (n, p) => void (p.minutes = n)),
  ss: number('(\\d{2})', (n, p) => void (p.seconds = n)),
  s: number('(\\d{1,2})', (n, p) => void (p.seconds = n)),
  tt: { pattern: '([aApP][mM])', read: (text, p) => void (p.am = /^a/i.test(text)) },
  t: { pattern: '([aApP])', read: (text, p) => void (p.am = /^a/i.test(text)) },
};

/**
 * A text read as a moment in `format` (Acrobat's `util.scand`): exactly as the format writes it, else its numbers in
 * the format's order of day, month, year, hours, minutes and seconds; null where neither reads it.
 */
export function readDate(format: string, text: string): DateParts | null {
  const readings: Reading[] = [];
  const escaped = format.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');
  const source = escaped.replace(
    /(mmmm|mmm|mm|m|dddd|ddd|dd|d|yyyy|yy|HH|H|hh|h|MM|M|ss|s|tt|t)/g,
    (token: string) => {
      const reading = READINGS[token]!;
      readings.push(reading);
      return reading.pattern;
    },
  );
  const found = new RegExp(`^${source}$`).exec(text.trim());
  if (found) {
    const parts: Mutable = {
      year: 2000,
      month: 0,
      day: 1,
      hours: 0,
      minutes: 0,
      seconds: 0,
      am: null,
    };
    readings.forEach((reading, at) => reading.read(found[at + 1]!, parts));
    if (parts.am !== null) parts.hours = (parts.hours % 12) + (parts.am ? 0 : 12);
    return settled(parts);
  }
  return guessDate(format, text);
}

/** A text's numbers read in the format's order of its parts, each within its range; null where none fits. */
function guessDate(format: string, text: string): DateParts | null {
  const order = [...format.matchAll(/(d+)|(m+)|(y+)|(H+)|(M+)|(s+)/g)].map((m) =>
    m[1] ? 'day' : m[2] ? 'month' : m[3] ? 'year' : m[4] ? 'hours' : m[5] ? 'minutes' : 'seconds',
  );
  const numbers = [...text.matchAll(/\d+/g)].map((m) => parseInt(m[0], 10));
  if (numbers.length === 0) return null;
  const parts: Mutable = {
    year: new Date().getUTCFullYear(),
    month: 0,
    day: 1,
    hours: 12,
    minutes: 0,
    seconds: 0,
    am: null,
  };
  for (let at = 0; at < Math.min(order.length, numbers.length); at += 1) {
    const n = numbers[at]!;
    switch (order[at]) {
      case 'day':
        if (n < 1 || n > 31) return null;
        parts.day = n;
        break;
      case 'month':
        if (n < 1 || n > 12) return null;
        parts.month = n - 1;
        break;
      case 'year':
        parts.year = n < 50 ? n + 2000 : n < 100 ? n + 1900 : n;
        break;
      case 'hours':
        if (n > 23) return null;
        parts.hours = n;
        break;
      case 'minutes':
        if (n > 59) return null;
        parts.minutes = n;
        break;
      default:
        if (n > 59) return null;
        parts.seconds = n;
    }
  }
  return settled(parts);
}

/** `AFDate_FormatEx`, `AFTime_FormatEx`: the value written in the format where it reads as a moment, else as it is. */
export function formatDate(value: string, format: string): string {
  if (value === '') return value;
  const read = readDate(format, value);
  return read ? printDate(format, read) : value;
}

/** The format `AFDate_Format` or `AFTime_Format` names by its number, or the format given as text. */
export function namedFormat(given: string | number, formats: readonly string[]): string | null {
  if (typeof given === 'string') return given;
  return Number.isInteger(given) ? (formats[given] ?? null) : null;
}

/** Whether a format is a date alone: a day, a month and a year, and no time. */
export const isPlainDate = (format: string): boolean => {
  const tokens =
    format.match(/mmmm|mmm|mm|m|dddd|ddd|dd|d|yyyy|yy|HH|H|hh|h|MM|M|ss|s|tt|t/g) ?? [];
  const has = (kind: RegExp) => tokens.some((token) => kind.test(token));
  return has(/^(dd?)$/) && has(/^m{1,4}$/) && has(/^y/) && !has(/^(H|h|M|s|t)/);
};

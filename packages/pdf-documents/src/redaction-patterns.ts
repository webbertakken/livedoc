// The patterns Find text to redact matches (docs/specs/035-pdf-documents/redaction-and-protection.md "Finding text to
// redact"): email addresses, phone numbers, dates, credit card numbers and national identity numbers, LiveDoc's own
// matchers run where the text is, nothing sent anywhere. Each answers its matches' spans in a text, whole: never
// starting or ending inside a longer run of letters or digits. Pure.
import type { TextSpan } from './text-range';

export const REDACTION_PATTERNS = ['email', 'phone', 'date', 'card', 'identity'] as const;
export type RedactionPattern = (typeof REDACTION_PATTERNS)[number];

const ALNUM = /[\p{L}\p{N}]/u;

/**
 * `source` as a pattern that starts only where no letter or digit stands before it: a match turned down for its end
 * then never hides one that starts after it.
 */
const fromEdge = (source: string, flags = 'gu'): RegExp =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${source})`, flags);

/** Whether the match at `span` stands alone: no letter or digit runs on either side of it. */
const whole = (text: string, [start, end]: TextSpan): boolean =>
  !ALNUM.test(text[start - 1] ?? '') && !ALNUM.test(text[end] ?? '');

const digitsOf = (text: string): string => text.replace(/\D/gu, '');

/** The spans of `pattern`'s matches in `text` that `keep` takes, whole, each answered by `keep` (shortened or not). */
function spansOf(
  text: string,
  pattern: RegExp,
  keep: (match: RegExpExecArray) => number | null = (match) => match[0].length,
): TextSpan[] {
  const spans: TextSpan[] = [];
  for (const match of text.matchAll(pattern)) {
    const length = keep(match);
    if (length === null) continue;
    const span: TextSpan = [match.index, match.index + length];
    if (whole(text, span)) spans.push(span);
  }
  return spans;
}

/**
 * The longest leading run of `match`'s groups of digits whose digits number from `fewest` to `most` and that `valid`
 * takes, as its length in characters; null where none does. Digits past the most are left out of the match.
 */
function leadingDigits(
  match: string,
  fewest: number,
  most: number,
  valid: (digits: string) => boolean = () => true,
): number | null {
  const ends = [...match.matchAll(/\d(?!\d)/gu)].map((end) => end.index + 1);
  for (let at = ends.length - 1; at >= 0; at -= 1) {
    const part = match.slice(0, ends[at]);
    const digits = digitsOf(part);
    if (digits.length >= fewest && digits.length <= most && valid(digits)) return part.length;
  }
  return null;
}

const EMAIL = fromEdge(
  /[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*\.[A-Za-z]{2,}/u
    .source,
);

// Parts split by one space, dot or hyphen; an area code may be bracketed.
const INTERNATIONAL = fromEdge(/\+\d(?:[ .-]?\(?\d+\)?)+/u.source);
const NATIONAL = fromEdge(/\(?0\d*\)?(?:[ .-]?\(?\d+\)?)+/u.source);
const NORTH_AMERICAN = fromEdge(/(?:\([2-9]\d{2}\) ?|[2-9]\d{2}[-.])\d{3}[-.]\d{4}/u.source);

function phones(text: string): TextSpan[] {
  return [
    ...spansOf(text, INTERNATIONAL, (match) => leadingDigits(match[0], 8, 15)),
    ...spansOf(text, NATIONAL, (match) => leadingDigits(match[0], 9, 11)),
    ...spansOf(text, NORTH_AMERICAN),
  ];
}

const MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
] as const;
const MONTH_NAMES =
  '(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)\\.?';
const ORDINAL = '(?:st|nd|rd|th)?';

/** The days of a month of a year; a two-digit year is read in this century. */
const daysIn = (month: number, year: number): number =>
  new Date(Date.UTC(year < 100 ? 2000 + year : year, month, 0)).getUTCDate();

const isDate = (day: number, month: number, year: number): boolean =>
  month >= 1 && month <= 12 && day >= 1 && day <= daysIn(month, year);

const monthOf = (name: string): number =>
  MONTHS.indexOf(name.slice(0, 3).toLowerCase() as never) + 1;

const ISO_DATE = fromEdge(/(\d{4})-(\d{2})-(\d{2})/u.source);
const NUMBER_DATE = fromEdge(/(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})/u.source);
const DAY_MONTH_YEAR = fromEdge(`(\\d{1,2})${ORDINAL}\\s+${MONTH_NAMES},?\\s+(\\d{4})`, 'giu');
const MONTH_DAY_YEAR = fromEdge(`${MONTH_NAMES}\\s+(\\d{1,2})${ORDINAL},?\\s+(\\d{4})`, 'giu');

function dates(text: string): TextSpan[] {
  const n = Number;
  return [
    ...spansOf(text, ISO_DATE, (m) => (isDate(n(m[3]), n(m[2]), n(m[1])) ? m[0].length : null)),
    ...spansOf(text, NUMBER_DATE, (m) =>
      isDate(n(m[1]), n(m[3]), n(m[4])) || isDate(n(m[3]), n(m[1]), n(m[4])) ? m[0].length : null,
    ),
    ...spansOf(text, DAY_MONTH_YEAR, (m) =>
      isDate(n(m[1]), monthOf(m[2]!), n(m[3])) ? m[0].length : null,
    ),
    ...spansOf(text, MONTH_DAY_YEAR, (m) =>
      isDate(n(m[2]), monthOf(m[1]!), n(m[3])) ? m[0].length : null,
    ),
  ];
}

/** Whether a card number's digits pass the Luhn check. */
export function passesLuhn(digits: string): boolean {
  let sum = 0;
  for (let at = 0; at < digits.length; at += 1) {
    let digit = Number(digits[digits.length - 1 - at]);
    if (at % 2 === 1) digit = digit * 2 > 9 ? digit * 2 - 9 : digit * 2;
    sum += digit;
  }
  return digits.length > 0 && sum % 10 === 0;
}

const CARD = fromEdge(/\d(?:[ -]?\d){12,}/u.source);

const cards = (text: string): TextSpan[] =>
  spansOf(text, CARD, (match) => leadingDigits(match[0], 13, 19, passesLuhn));

const SSN = fromEdge(/(\d{3})-(\d{2})-(\d{4})/u.source);
// Prefixes never issued: the first letter not D, F, I, Q, U or V, the second not O either, and not BG, GB, NK, KN,
// TN, NT or ZZ.
const NINO = fromEdge(
  /([A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z]) ?\d{2} ?\d{2} ?\d{2} ?[A-D]/u.source,
  'giu',
);
const NINO_NEVER = new Set(['BG', 'GB', 'NK', 'KN', 'TN', 'NT', 'ZZ']);
const BSN = fromEdge(/\d{9}/u.source);

/** Whether nine digits pass the Dutch eleven test of a BSN. */
export function passesElevenTest(digits: string): boolean {
  if (!/^\d{9}$/u.test(digits) || /^0+$/u.test(digits)) return false;
  const sum = [...digits].reduce(
    (total, digit, at) => total + Number(digit) * (at === 8 ? -1 : 9 - at),
    0,
  );
  return sum % 11 === 0;
}

function identities(text: string): TextSpan[] {
  return [
    ...spansOf(text, SSN, ([all, area, group, serial]) =>
      area === '000' ||
      area === '666' ||
      area!.startsWith('9') ||
      group === '00' ||
      serial === '0000'
        ? null
        : all.length,
    ),
    ...spansOf(text, NINO, (m) => (NINO_NEVER.has(m[1]!.toUpperCase()) ? null : m[0].length)),
    ...spansOf(text, BSN, (m) => (passesElevenTest(m[0]) ? m[0].length : null)),
  ];
}

const MATCHERS: Readonly<Record<RedactionPattern, (text: string) => TextSpan[]>> = {
  email: (text) => spansOf(text, EMAIL),
  phone: phones,
  date: dates,
  card: cards,
  identity: identities,
};

/** Spans in order, those that overlap or touch made one. */
export function joinedSpans(spans: readonly TextSpan[]): TextSpan[] {
  const sorted = [...spans].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const joined: [number, number][] = [];
  for (const [start, end] of sorted) {
    const last = joined.at(-1);
    if (last && start < last[1]) last[1] = Math.max(last[1], end);
    else joined.push([start, end]);
  }
  return joined;
}

export const RedactionPatterns = {
  /** The spans in `text` that `pattern` matches, in order, overlapping matches made one. */
  spans: (text: string, pattern: RedactionPattern): TextSpan[] =>
    joinedSpans(MATCHERS[pattern](text)),
} as const;

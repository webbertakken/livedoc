// A PDF document's page labels (docs/specs/035-pdf-documents/organising-pages.md "Page labels"): ranges, each starting
// at a page and running through the pages after it in the live order up to the next range's first page, each page
// labelled with the range's prefix and its number in the range's style. The file's own ranges start at the pages its
// page labels name by place; a page's entry sets a range there (`label`), or takes the file's away (`false`). And
// what Page labels' Apply makes, the ranges a page operation passes on, the entries that say so, and the ranges a
// bake writes. Pure.
import { PDF_PAGE_LABEL_MAX_PREFIX_CHARS, PDF_PAGE_LABEL_MAX_START } from './limits';
import type { PageName } from './page-name';

/** How a range writes its numbers: 1, 2, 3; i, ii, iii; I, II, III; a, b, c; A, B, C; or none at all. */
export type PageLabelStyle = '1' | 'i' | 'I' | 'a' | 'A' | 'none';

export type PageLabelRange = {
  readonly style: PageLabelStyle;
  readonly prefix: string;
  /** The number the range's first page takes. */
  readonly start: number;
};

/** What a page's entry says (live-editing-and-storage.md "The layout"): a range starts here, or the file's does not. */
export type PageLabelEntry = PageLabelRange | false;

/** A range at the place, from 0, its first page stands in a file. */
export type PageLabelPlace = { readonly at: number; readonly range: PageLabelRange };

/** The ranges by the page each starts at. */
export type PageLabelStarts = ReadonlyMap<PageName, PageLabelRange>;

/** Where a page stands in the ranges: the range it is in and its number there. */
type Standing = { readonly range: PageLabelRange; readonly number: number } | null;

export const PAGE_LABEL_STYLES: readonly PageLabelStyle[] = ['1', 'i', 'I', 'a', 'A', 'none'];

// The reader's roman numerals wrap at a million; its letters repeat one letter at most a thousand times.
const ROMAN_WRAP = 1_000_000;
const LETTERS_MOST = 1000;
const ROMAN: readonly (readonly [number, string])[] = [
  [1000, 'm'],
  [900, 'cm'],
  [500, 'd'],
  [400, 'cd'],
  [100, 'c'],
  [90, 'xc'],
  [50, 'l'],
  [40, 'xl'],
  [10, 'x'],
  [9, 'ix'],
  [5, 'v'],
  [4, 'iv'],
  [1, 'i'],
];

function roman(number: number): string {
  let left = number % ROMAN_WRAP;
  let written = '';
  for (const [value, numeral] of ROMAN)
    while (left >= value) {
      left -= value;
      written += numeral;
    }
  return written;
}

/** a to z, then aa to zz, then aaa: one letter, repeated once more each time round. */
function letters(number: number): string {
  if (number < 1) return '';
  const count = (Math.floor((number - 1) / 26) + 1) % LETTERS_MOST;
  return String.fromCharCode(97 + ((number - 1) % 26)).repeat(count);
}

function numeral(style: PageLabelStyle, number: number): string {
  switch (style) {
    case '1':
      return String(number);
    case 'i':
      return roman(number);
    case 'I':
      return roman(number).toUpperCase();
    case 'a':
      return letters(number);
    case 'A':
      return letters(number).toUpperCase();
    case 'none':
      return '';
  }
}

const isStyle = (value: unknown): value is PageLabelStyle =>
  PAGE_LABEL_STYLES.includes(value as PageLabelStyle);

const sameRange = (a: PageLabelRange | undefined, b: PageLabelRange | undefined): boolean =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    a.style === b.style &&
    a.prefix === b.prefix &&
    a.start === b.start);

/** Each page's place in the ranges, in `order`. */
function standings(order: readonly PageName[], starts: PageLabelStarts): Standing[] {
  let at: Standing = null;
  return order.map((name) => {
    const range = starts.get(name);
    at = range ? { range, number: range.start } : at && { ...at, number: at.number + 1 };
    return at;
  });
}

/** A page's place in the ranges as a file writes it: with no label, or an empty one, it is called by its number. */
const labelled = (standing: Standing): standing is NonNullable<Standing> =>
  standing !== null && PageLabels.format(standing.range, standing.number) !== '';
const asWritten = (at: number, standing: Standing): NonNullable<Standing> =>
  labelled(standing)
    ? standing
    : { range: { style: '1', prefix: '', start: at + 1 }, number: at + 1 };

/** The ranges that write the pages' places in order: one where a page does not continue the page before it. */
function placesOf(list: readonly Standing[]): PageLabelPlace[] {
  if (!list.some(labelled)) return [];
  const places: PageLabelPlace[] = [];
  let before: NonNullable<Standing> | null = null;
  list.forEach((standing, at) => {
    const now = asWritten(at, standing);
    const continues =
      before !== null &&
      now.range.style === before.range.style &&
      now.range.prefix === before.range.prefix &&
      (now.range.style === 'none' || now.number === before.number + 1);
    if (!continues) places.push({ at, range: { ...now.range, start: now.number } });
    before = now;
  });
  return places;
}

export const PageLabels = {
  /** A page's label in `range` at `number`: the prefix, then the number in the style, as the reader writes it. */
  format: (range: PageLabelRange, number: number): string =>
    range.prefix + numeral(range.style, number),

  /** Whether two entries say the same: both none, both `false`, or the same range. */
  sameEntry: (a: PageLabelEntry | null, b: PageLabelEntry | null): boolean =>
    a === b || (a !== null && a !== false && b !== null && b !== false && sameRange(a, b)),

  /** A range set here, as an entry holds it; null where it is none within the limits. */
  parseRange: (value: unknown): PageLabelRange | null => {
    if (typeof value !== 'object' || value === null) return null;
    const { style, prefix, start } = value as Record<string, unknown>;
    if (!isStyle(style) || typeof prefix !== 'string') return null;
    if (prefix.length > PDF_PAGE_LABEL_MAX_PREFIX_CHARS) return null;
    if (!Number.isInteger(start) || (start as number) < 1) return null;
    if ((start as number) > PDF_PAGE_LABEL_MAX_START) return null;
    return { style, prefix, start: start as number };
  },

  /** A page entry's `label`; undefined where it says nothing (live-editing-and-storage.md "The layout"). */
  parseEntry: (value: unknown): PageLabelEntry | undefined =>
    value === false ? false : (PageLabels.parseRange(value) ?? undefined),

  /** The file's ranges by the stored page each starts at; one at a place the file has no page at is none. */
  fileStarts: (
    stored: readonly PageName[],
    places: readonly PageLabelPlace[],
  ): Map<PageName, PageLabelRange> =>
    new Map(
      places.flatMap(({ at, range }) =>
        at < stored.length ? [[stored[at]!, range] as const] : [],
      ),
    ),

  /** The ranges as they stand: the file's, with the entries' laid over them. */
  starts: (
    file: PageLabelStarts,
    entries: ReadonlyMap<PageName, PageLabelEntry>,
  ): Map<PageName, PageLabelRange> => {
    const starts = new Map(file);
    for (const [name, entry] of entries) {
      if (entry === false) starts.delete(name);
      else starts.set(name, entry);
    }
    return starts;
  },

  /** Each page's label in `order`; null for a page before every range, or labelled nothing. */
  labels: (order: readonly PageName[], starts: PageLabelStarts): (string | null)[] =>
    standings(order, starts).map((at) =>
      at ? PageLabels.format(at.range, at.number) || null : null,
    ),

  /** The range a page at `index` of `order` is in, and its number there; null where it is before every range. */
  at: (order: readonly PageName[], starts: PageLabelStarts, index: number): Standing =>
    standings(order.slice(0, index + 1), starts)[index] ?? null,

  /**
   * Page labels' Apply (organising-pages.md "Page labels"): `range` starts at the page at `first`; the ranges starting
   * after it up to `last` go; the page after `last` keeps its label, by a range there that continues the one it was
   * in at its number, or one of no style and no prefix where it had none, unless a range starts there already.
   */
  applied: (
    order: readonly PageName[],
    starts: PageLabelStarts,
    first: number,
    last: number,
    range: PageLabelRange,
  ): Map<PageName, PageLabelRange> => {
    const next = new Map(starts);
    for (const name of order.slice(first + 1, last + 1)) next.delete(name);
    const after = order[last + 1];
    if (after !== undefined && !starts.has(after)) {
      const was = PageLabels.at(order, starts, last + 1);
      next.set(
        after,
        was ? { ...was.range, start: was.number } : { style: 'none', prefix: '', start: 1 },
      );
    }
    next.set(order[first]!, range);
    return next;
  },

  /**
   * The ranges once the pages `operated` were moved or deleted, `before` the order then and `after` the order now:
   * a range whose first page was operated on stays at its place, passed to the page standing there now, and goes
   * where that page starts a range of its own that stays, or no page stands there.
   */
  passedOn: (
    before: readonly PageName[],
    after: readonly PageName[],
    starts: PageLabelStarts,
    operated: ReadonlySet<PageName>,
  ): Map<PageName, PageLabelRange> => {
    const next = new Map([...starts].filter(([name]) => !operated.has(name)));
    const standing = new Set(after);
    let kept = 0;
    const passed = new Map<PageName, PageLabelRange>();
    for (const name of before) {
      const range = starts.get(name);
      // Its place: the pages before it that still stand.
      if (range && operated.has(name)) {
        const there = after[kept];
        if (there !== undefined && !next.has(there)) passed.set(there, range);
      }
      if (standing.has(name)) kept += 1;
    }
    for (const [name, range] of passed) next.set(name, range);
    return next;
  },

  /**
   * The entries that make the ranges `wanted`, over the file's ranges and the entries there now: a range the file has
   * not, `false` where the file's range goes, and null where an entry is taken away. Only what changes is named.
   */
  entryChanges: (
    file: PageLabelStarts,
    entries: ReadonlyMap<PageName, PageLabelEntry>,
    wanted: PageLabelStarts,
  ): Map<PageName, PageLabelEntry | null> => {
    const changes = new Map<PageName, PageLabelEntry | null>();
    for (const name of new Set([...file.keys(), ...entries.keys(), ...wanted.keys()])) {
      const want = wanted.get(name);
      const own = file.get(name);
      const desired: PageLabelEntry | null = want
        ? sameRange(want, own)
          ? null
          : want
        : own
          ? false
          : null;
      if (!PageLabels.sameEntry(desired, entries.get(name) ?? null)) changes.set(name, desired);
    }
    return changes;
  },

  /**
   * The ranges a bake writes for `order` (organising-pages.md "In the file"): each at its first page's place, those
   * that only continue the one before left out; a page with no label, or an empty one, called by its number, so
   * one of style 1, 2, 3 is written where no range starts at the first page. None where no page has a label.
   */
  written: (order: readonly PageName[], starts: PageLabelStarts): PageLabelPlace[] =>
    placesOf(standings(order, starts)),

  /**
   * The ranges of a file of `count` pages, `places` its ranges, once only the pages at `kept` stay, in that order
   * (organising-pages.md "Page labels": an extracted document's pages keep their labels).
   */
  kept: (
    places: readonly PageLabelPlace[],
    count: number,
    kept: readonly number[],
  ): PageLabelPlace[] => {
    const byPlace = new Map(places.map(({ at, range }) => [at, range]));
    let at: Standing = null;
    const all = Array.from({ length: count }, (_, place): Standing => {
      const range = byPlace.get(place);
      at = range ? { range, number: range.start } : at && { ...at, number: at.number + 1 };
      return at;
    });
    return placesOf(kept.map((place) => all[place] ?? null));
  },
} as const;

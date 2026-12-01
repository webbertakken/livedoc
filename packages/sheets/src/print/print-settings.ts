// A sheet's print settings (docs/specs/029-sheets/files-and-print.md "Print", D596): what the print settings view
// keeps on a sheet, stored on its layout as only what differs from the defaults; resolved, every choice filled in for
// the workbook's locale. Pure.
import { isAxisId } from '../ids';

/** The paper sizes the view offers, as Google's do. */
export const PAPER_SIZES = [
  'letter',
  'tabloid',
  'legal',
  'statement',
  'executive',
  'folio',
  'a3',
  'a4',
  'a5',
  'b4',
  'b5',
] as const;
export type PaperSize = (typeof PAPER_SIZES)[number];

/** Each paper's width and height in points, portrait. */
export const PAPER_POINTS: Readonly<Record<PaperSize, { width: number; height: number }>> = {
  letter: { width: 612, height: 792 },
  tabloid: { width: 792, height: 1224 },
  legal: { width: 612, height: 1008 },
  statement: { width: 396, height: 612 },
  executive: { width: 522, height: 756 },
  folio: { width: 612, height: 936 },
  a3: { width: 842, height: 1191 },
  a4: { width: 595, height: 842 },
  a5: { width: 420, height: 595 },
  b4: { width: 709, height: 1001 },
  b5: { width: 499, height: 709 },
};

/** A custom scale's bounds, in percent (spec "Scale"). */
export const PRINT_PERCENT_MIN = 10;
export const PRINT_PERCENT_MAX = 400;
/** A custom margin's most, in inches (spec "Margins"). */
export const PRINT_MARGIN_MAX_IN = 3;
/** The most words a header's or footer's place holds. */
export const PRINT_FIELD_MAX_CHARS = 200;
/** The most custom page breaks a sheet holds each way: Excel's (spec "Set Custom Page Breaks"). */
export const SHEET_PRINT_BREAKS_MAX = 1026;

export type PrintFit = 'normal' | 'width' | 'height' | 'page';
export type PrintScale = PrintFit | { readonly percent: number };
/** Margins in inches. */
export type PrintMarginsIn = {
  readonly t: number;
  readonly r: number;
  readonly b: number;
  readonly l: number;
};
export type PrintMargins = 'normal' | 'narrow' | 'wide' | PrintMarginsIn;
/** A header's or footer's three places: words, with `{page}`, `{pages}`, `{title}`, `{sheet}`, `{date}`, `{time}`. */
export type PrintBand = { readonly l?: string; readonly c?: string; readonly r?: string };

/** A sheet's custom page breaks (D598): the rows and columns, by id, a new page starts at. */
export type PrintBreaks = { readonly rows?: readonly string[]; readonly cols?: readonly string[] };

/** What a sheet keeps; each field absent is its default (D596). */
export type PrintSettings = {
  readonly paper?: PaperSize;
  readonly landscape?: true;
  readonly scale?: PrintScale;
  readonly margins?: PrintMargins;
  readonly grid?: false;
  readonly order?: 'over';
  readonly align?: { readonly h?: 'c' | 'r'; readonly v?: 'm' | 'b' };
  readonly head?: PrintBand;
  readonly foot?: PrintBand;
  readonly repeatRows?: false;
  readonly repeatCols?: false;
  /** Show Notes (D599). */
  readonly notes?: true;
  readonly breaks?: PrintBreaks;
};

/** Every choice filled in but the breaks, which are each sheet's own: a Workbook print lays every sheet out with its own. */
export type ResolvedPrint = {
  readonly paper: PaperSize;
  readonly landscape: boolean;
  readonly scale: PrintScale;
  readonly margins: PrintMargins;
  readonly grid: boolean;
  readonly order: 'down' | 'over';
  readonly align: { readonly h: 'l' | 'c' | 'r'; readonly v: 't' | 'm' | 'b' };
  readonly head: PrintBand;
  readonly foot: PrintBand;
  readonly repeatRows: boolean;
  readonly repeatCols: boolean;
  readonly notes: boolean;
};

/** The named margins, in inches (spec "Margins"). */
export const PRINT_MARGINS_IN: Readonly<Record<'normal' | 'narrow' | 'wide', PrintMarginsIn>> = {
  normal: { t: 0.75, r: 0.7, b: 0.75, l: 0.7 },
  narrow: { t: 0.25, r: 0.25, b: 0.25, l: 0.25 },
  wide: { t: 1, r: 1, b: 1, l: 1 },
};

// The locales whose paper is Letter (D596); every other prints on A4.
const LETTER_LOCALES = new Set(['en-us', 'en-ca', 'es-mx', 'fr-ca']);

/** The paper a sheet without its own prints on, by the workbook's locale (D596). */
export function defaultPaper(locale: string): PaperSize {
  return LETTER_LOCALES.has(locale.toLowerCase()) ? 'letter' : 'a4';
}

export function resolvePrint(settings: PrintSettings | undefined, locale: string): ResolvedPrint {
  const s = settings ?? {};
  return {
    paper: s.paper ?? defaultPaper(locale),
    landscape: s.landscape === true,
    scale: s.scale ?? 'width',
    margins: s.margins ?? 'normal',
    grid: s.grid !== false,
    order: s.order ?? 'down',
    align: { h: s.align?.h ?? 'l', v: s.align?.v ?? 't' },
    head: s.head ?? {},
    foot: s.foot ?? {},
    repeatRows: s.repeatRows !== false,
    repeatCols: s.repeatCols !== false,
    notes: s.notes === true,
  };
}

const bandOf = (band: PrintBand): PrintBand | undefined => {
  const out = {
    ...(band.l ? { l: band.l } : {}),
    ...(band.c ? { c: band.c } : {}),
    ...(band.r ? { r: band.r } : {}),
  };
  return Object.keys(out).length ? out : undefined;
};

const breaksOf = (breaks: PrintBreaks | undefined): PrintBreaks | undefined => {
  const out = {
    ...(breaks?.rows?.length ? { rows: breaks.rows } : {}),
    ...(breaks?.cols?.length ? { cols: breaks.cols } : {}),
  };
  return Object.keys(out).length ? out : undefined;
};

/**
 * What a sheet keeps of `resolved` and its custom page `breaks`: only what differs from the defaults for `locale`;
 * undefined when nothing does.
 */
export function storedPrint(
  resolved: ResolvedPrint,
  locale: string,
  breaks?: PrintBreaks,
): PrintSettings | undefined {
  const kept = breaksOf(breaks);
  const head = bandOf(resolved.head);
  const foot = bandOf(resolved.foot);
  const align = {
    ...(resolved.align.h !== 'l' ? { h: resolved.align.h } : {}),
    ...(resolved.align.v !== 't' ? { v: resolved.align.v } : {}),
  };
  const out: PrintSettings = {
    ...(resolved.paper !== defaultPaper(locale) ? { paper: resolved.paper } : {}),
    ...(resolved.landscape ? { landscape: true as const } : {}),
    ...(resolved.scale !== 'width' ? { scale: resolved.scale } : {}),
    ...(resolved.margins !== 'normal' ? { margins: resolved.margins } : {}),
    ...(resolved.grid ? {} : { grid: false as const }),
    ...(resolved.order === 'over' ? { order: 'over' as const } : {}),
    ...(Object.keys(align).length ? { align } : {}),
    ...(head ? { head } : {}),
    ...(foot ? { foot } : {}),
    ...(resolved.repeatRows ? {} : { repeatRows: false as const }),
    ...(resolved.repeatCols ? {} : { repeatCols: false as const }),
    ...(resolved.notes ? { notes: true as const } : {}),
    ...(kept ? { breaks: kept } : {}),
  };
  return Object.keys(out).length ? out : undefined;
}

/** The page and its printable area in points, the paper turned for Landscape. */
export function pageGeometry(resolved: ResolvedPrint): {
  readonly width: number;
  readonly height: number;
  readonly margins: PrintMarginsIn;
} {
  const paper = PAPER_POINTS[resolved.paper];
  const inches =
    typeof resolved.margins === 'string' ? PRINT_MARGINS_IN[resolved.margins] : resolved.margins;
  const pt = (n: number) => n * 72;
  return {
    width: resolved.landscape ? paper.height : paper.width,
    height: resolved.landscape ? paper.width : paper.height,
    margins: { t: pt(inches.t), r: pt(inches.r), b: pt(inches.b), l: pt(inches.l) },
  };
}

// ---- The header and footer checkboxes (spec "Headers and Footers") ----

/** A header or footer checkbox: the place it fills and the words it puts there. */
export const PRINT_FIELDS = {
  pageNumbers: { band: 'foot', place: 'r', words: '{page} of {pages}' },
  title: { band: 'head', place: 'l', words: '{title}' },
  sheetName: { band: 'head', place: 'c', words: '{sheet}' },
  date: { band: 'head', place: 'r', words: '{date}' },
  time: { band: 'head', place: 'r', words: '{time}' },
} as const;
export type PrintField = keyof typeof PRINT_FIELDS;

/** Whether a checkbox is on: its words are in its place. */
export function printFieldOn(resolved: ResolvedPrint, field: PrintField): boolean {
  const { band, place, words } = PRINT_FIELDS[field];
  return (resolved[band][place] ?? '').includes(words);
}

/** The settings with a checkbox turned on or off; date and time share the header's right, date first. */
export function withPrintField(
  resolved: ResolvedPrint,
  field: PrintField,
  on: boolean,
): ResolvedPrint {
  const { band, place, words } = PRINT_FIELDS[field];
  let next: string;
  if (field === 'date' || field === 'time') {
    const date = field === 'date' ? on : printFieldOn(resolved, 'date');
    const time = field === 'time' ? on : printFieldOn(resolved, 'time');
    next = [date ? PRINT_FIELDS.date.words : '', time ? PRINT_FIELDS.time.words : '']
      .filter(Boolean)
      .join(' ');
  } else next = on ? words : '';
  return { ...resolved, [band]: { ...resolved[band], [place]: next } };
}

/** The words of a header's or footer's place with its fields filled in. */
export function fillPrintFields(
  words: string,
  values: {
    readonly page: number;
    readonly pages: number;
    readonly title: string;
    readonly sheet: string;
    readonly date: string;
    readonly time: string;
  },
): string {
  return words.replace(/\{(page|pages|title|sheet|date|time)\}/g, (_, field: string) =>
    String(values[field as keyof typeof values]),
  );
}

// ---- Validation (a write's and a seed's) ----

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const only = (v: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(v).every((k) => keys.includes(k));

function isBand(v: unknown): boolean {
  return (
    isRecord(v) &&
    only(v, ['l', 'c', 'r']) &&
    Object.values(v).every(
      (words) => typeof words === 'string' && words.length <= PRINT_FIELD_MAX_CHARS,
    )
  );
}

function isScale(v: unknown): boolean {
  if (v === 'normal' || v === 'width' || v === 'height' || v === 'page') return true;
  return (
    isRecord(v) &&
    only(v, ['percent']) &&
    typeof v.percent === 'number' &&
    Number.isInteger(v.percent) &&
    v.percent >= PRINT_PERCENT_MIN &&
    v.percent <= PRINT_PERCENT_MAX
  );
}

function isMargins(v: unknown): boolean {
  if (v === 'normal' || v === 'narrow' || v === 'wide') return true;
  return (
    isRecord(v) &&
    only(v, ['t', 'r', 'b', 'l']) &&
    ['t', 'r', 'b', 'l'].every((side) => {
      const n = v[side];
      return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= PRINT_MARGIN_MAX_IN;
    })
  );
}

function isBreakList(v: unknown): boolean {
  return (
    Array.isArray(v) &&
    v.length <= SHEET_PRINT_BREAKS_MAX &&
    v.every(isAxisId) &&
    new Set(v).size === v.length
  );
}

function isBreaks(v: unknown): boolean {
  return (
    isRecord(v) &&
    only(v, ['rows', 'cols']) &&
    (v.rows === undefined || isBreakList(v.rows)) &&
    (v.cols === undefined || isBreakList(v.cols))
  );
}

/** Whether `v` is print settings a write or a seed may set. */
export function isPrintSettings(v: unknown): v is PrintSettings {
  if (!isRecord(v)) return false;
  const keys = [
    'paper',
    'landscape',
    'scale',
    'margins',
    'grid',
    'order',
    'align',
    'head',
    'foot',
    'repeatRows',
    'repeatCols',
    'notes',
    'breaks',
  ];
  if (!only(v, keys)) return false;
  const align = v.align;
  return (
    (v.paper === undefined || (PAPER_SIZES as readonly unknown[]).includes(v.paper)) &&
    (v.landscape === undefined || v.landscape === true) &&
    (v.scale === undefined || isScale(v.scale)) &&
    (v.margins === undefined || isMargins(v.margins)) &&
    (v.grid === undefined || v.grid === false) &&
    (v.order === undefined || v.order === 'over') &&
    (align === undefined ||
      (isRecord(align) &&
        only(align, ['h', 'v']) &&
        (align.h === undefined || align.h === 'c' || align.h === 'r') &&
        (align.v === undefined || align.v === 'm' || align.v === 'b'))) &&
    (v.head === undefined || isBand(v.head)) &&
    (v.foot === undefined || isBand(v.foot)) &&
    (v.repeatRows === undefined || v.repeatRows === false) &&
    (v.repeatCols === undefined || v.repeatCols === false) &&
    (v.notes === undefined || v.notes === true) &&
    (v.breaks === undefined || isBreaks(v.breaks))
  );
}

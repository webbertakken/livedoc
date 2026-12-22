// Header and footer sets (docs/specs/035-pdf-documents/document-tools.md "A set", "Where a set stands on a page"):
// what one Add makes, its six boxes' words with their tokens, one look, its margins and its pages, kept as a
// `document` entry by its id; and where each box stands on a page, as an added text box's look and format. Pure: the
// surface, the engine and the bake each read a set through here, so every one of them draws it alike.
import { ADDED_LOOK, type AddedTextBoxLook } from './added-text-box';
import { PDF_TEXT_ASCENT_EM, PDF_TEXT_DESCENT_EM } from './box-layout';
import type { BoxText } from './box-text';
import {
  PDF_HEADER_DEFAULT_BOTTOM_PT,
  PDF_HEADER_DEFAULT_SIDE_PT,
  PDF_HEADER_DEFAULT_SIZE_PT,
  PDF_HEADER_DEFAULT_TOP_PT,
  PDF_HEADER_MAX_CHARS,
  PDF_HEADER_MAX_MARGIN_PT,
  PDF_HEADER_MAX_SIZE_PT,
  PDF_HEADER_MIN_SIZE_PT,
  PDF_HEADER_ROOM_GAP_PT,
  PDF_HEADER_ROOM_MIN_SHARE,
  PDF_MAX_PAGES,
  PDF_NAME_MAX_CHARS,
  PDF_PAGE_LABEL_MAX_START,
  PDF_PROPERTY_MAX_CHARS,
} from './limits';
import { MarkFonts } from './mark-fonts';
import { ownPoint, turnOf, type PageFrame } from './page-frame';
import { PageLabels } from './page-labels';
import { PageScale, type PageShrink } from './page-scale';
import { PDF_TEXT_SINGLE_LEADING } from './text-box-shape';
import { PDF_TEXT_BOX_MIN_WIDTH_PT, PDF_TEXT_DEFAULT_FAMILY, type BoxFormat } from './text-format';

/** The six boxes of a set, in the order they are read: the header's left to right, then the footer's. */
export const HEADER_FOOTER_BOXES = [
  'headerLeft',
  'headerCentre',
  'headerRight',
  'footerLeft',
  'footerCentre',
  'footerRight',
] as const;
export type HeaderFooterBox = (typeof HEADER_FOOTER_BOXES)[number];

/** The tokens a box's words may hold, each written `<<token>>`. */
export const HEADER_FOOTER_TOKENS = ['page', 'pages', 'date', 'name', 'title'] as const;
export type HeaderFooterToken = (typeof HEADER_FOOTER_TOKENS)[number];

/** The formats a set's date is written in, each named by its pattern. */
export const HEADER_DATE_FORMATS = [
  'dd/mm/yyyy',
  'd mmmm yyyy',
  'yyyy-mm-dd',
  'mm/dd/yyyy',
  'mmmm d, yyyy',
] as const;
export type HeaderDateFormat = (typeof HEADER_DATE_FORMATS)[number];

/** A set's six boxes' words, those with any. */
export type HeaderFooterBoxes = Readonly<Partial<Record<HeaderFooterBox, string>>>;

/** The styles a page number is written in, as a page label's. */
export const HEADER_NUMBER_STYLES = ['1', 'i', 'I', 'a', 'A'] as const;
export type HeaderNumberStyle = (typeof HEADER_NUMBER_STYLES)[number];

/** A page number's style, and the number the first page takes. */
export type HeaderFooterNumbers = { readonly style: HeaderNumberStyle; readonly start: number };

/** Which of a set's pages it stands on: a range by page number, odd or even only, and the first page left out. */
export type HeaderFooterPages = {
  readonly from?: number;
  readonly to?: number;
  readonly only?: 'odd' | 'even';
  readonly notFirst?: true;
};

/** Top, bottom, left and right, in points. */
export type HeaderFooterMargins = readonly [
  top: number,
  bottom: number,
  left: number,
  right: number,
];

/** A header and footer set, as its entry holds it. */
export type HeaderFooterSet = {
  readonly boxes: HeaderFooterBoxes;
  /** The six the pages with even numbers take, where the set differs on them; empty ones draw nothing there. */
  readonly evenBoxes?: HeaderFooterBoxes;
  /** The page number's style and the number the first page takes, where not figures from 1. */
  readonly numbers?: HeaderFooterNumbers;
  readonly font: string;
  readonly size: number;
  readonly colour: string;
  readonly underline?: true;
  readonly margins: HeaderFooterMargins;
  readonly pages: HeaderFooterPages;
  /** The day it was added or last updated, `yyyy-mm-dd`. */
  readonly date: string;
  readonly dateFormat: HeaderDateFormat;
  /** The document's name and the file's title as they stood then. */
  readonly name: string;
  readonly title: string;
  /** When it was first added, in milliseconds: the sets stand in this order. */
  readonly added: number;
};

/** A set's id: the one it was written under in the stored file, or a fresh one; or `HEADER_FOOTER_OTHERS`. */
export type HeaderFooterId = string;

/**
 * The id under which every header and footer another program added is taken out, together (document-tools.md
 * "Another program's headers and footers"): no set's id, so no set is ever taken for them.
 */
export const HEADER_FOOTER_OTHERS = '*';

/** A set's entry: the set, or a set of the stored file taken out. */
export type HeaderFooterEntry = HeaderFooterSet | { readonly removed: true };

/** The sets the stored file keeps, by id, and how many of its entries were no set. */
export type HeaderFootersRead = {
  readonly sets: ReadonlyMap<HeaderFooterId, HeaderFooterSet>;
  readonly unreadable: number;
};

/** A set standing in the document, by its id. */
export type ShownHeaderFooter = { readonly id: HeaderFooterId; readonly set: HeaderFooterSet };

/** What a page's number words stand for: its number among the pages standing, and how many stand. */
export type HeaderFooterPage = { readonly page: number; readonly pages: number };

/** One box of a set as it is drawn on a page: an added box's look, words and format, and which artifact it is. */
export type PlacedHeaderFooter = {
  readonly box: HeaderFooterBox;
  readonly subtype: 'Header' | 'Footer';
  readonly look: AddedTextBoxLook;
  readonly text: BoxText;
  readonly format: BoxFormat;
};

const PREFIX = 'headerFooter:';
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const COLOUR = /^#[0-9a-f]{6}$/;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const TOKEN = /<<(page|pages|date|name|title)>>/g;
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
const NAMES: Readonly<Record<HeaderFooterBox, string>> = {
  headerLeft: 'Header, left',
  headerCentre: 'Header, centre',
  headerRight: 'Header, right',
  footerLeft: 'Footer, left',
  footerCentre: 'Footer, centre',
  footerRight: 'Footer, right',
};
const ALIGNS = { Left: 'left', Centre: 'centre', Right: 'right' } as const;

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const within = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

const isPageNumber = (value: unknown): value is number =>
  Number.isInteger(value) && within(value, 1, PDF_MAX_PAGES);

const isText = (value: unknown, most: number): value is string =>
  typeof value === 'string' && value.length <= most;

/** A real day of the calendar, written `yyyy-mm-dd`. */
const isDay = (value: unknown): value is string => {
  if (typeof value !== 'string') return false;
  const match = DAY.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

/** A family a set may be set in: Arimo, or a served family of the Font control's. */
const familyOf = (value: unknown): string | null =>
  value === PDF_TEXT_DEFAULT_FAMILY ? value : MarkFonts.of(value);

function boxesOf(value: unknown, empty = false): Partial<Record<HeaderFooterBox, string>> | null {
  if (!isRecord(value)) return null;
  const boxes: Partial<Record<HeaderFooterBox, string>> = {};
  for (const [key, words] of Object.entries(value)) {
    if (!(HEADER_FOOTER_BOXES as readonly string[]).includes(key)) return null;
    if (!isText(words, PDF_HEADER_MAX_CHARS)) return null;
    if (words.trim() !== '') boxes[key as HeaderFooterBox] = words;
  }
  return empty || Object.keys(boxes).length > 0 ? boxes : null;
}

/** A page number's style and start; undefined where they are figures from 1, as none; null where they are neither. */
function numbersOf(value: unknown): HeaderFooterNumbers | undefined | null {
  if (value === undefined) return undefined;
  if (!isRecord(value)) return null;
  const { style, start } = value;
  if (!(HEADER_NUMBER_STYLES as readonly unknown[]).includes(style)) return null;
  if (!Number.isInteger(start) || !within(start, 1, PDF_PAGE_LABEL_MAX_START)) return null;
  return style === '1' && start === 1 ? undefined : { style: style as HeaderNumberStyle, start };
}

function marginsOf(value: unknown): HeaderFooterMargins | null {
  if (!Array.isArray(value) || value.length !== 4) return null;
  if (!value.every((each) => within(each, 0, PDF_HEADER_MAX_MARGIN_PT))) return null;
  const [top, bottom, left, right] = value as [number, number, number, number];
  return [top, bottom, left, right];
}

/** The pages a set or a watermark is chosen for, as an entry holds them; null where they are none. */
export function pagesOf(value: unknown): HeaderFooterPages | null {
  if (!isRecord(value)) return null;
  const { from, to, only, notFirst } = value;
  if (from !== undefined && !isPageNumber(from)) return null;
  if (to !== undefined && !isPageNumber(to)) return null;
  if (from !== undefined && to !== undefined && to < from) return null;
  if (only !== undefined && only !== 'odd' && only !== 'even') return null;
  if (notFirst !== undefined && notFirst !== true) return null;
  return {
    ...(from === undefined ? {} : { from }),
    ...(to === undefined ? {} : { to }),
    ...(only === undefined ? {} : { only }),
    ...(notFirst ? { notFirst } : {}),
  };
}

/** Two digits. */
const two = (value: number): string => String(value).padStart(2, '0');

export const HeaderFooter = {
  /** The `document` entry's key of a set. */
  keyOf: (id: HeaderFooterId): string => `${PREFIX}${id}`,
  /** The set's id an entry's key names; null for any other key. */
  idOfKey: (key: string): HeaderFooterId | null => {
    if (!key.startsWith(PREFIX)) return null;
    const id = key.slice(PREFIX.length);
    return ID.test(id) || id === HEADER_FOOTER_OTHERS ? id : null;
  },
  /** Whether a value is a set's id. */
  isId: (value: unknown): value is HeaderFooterId => typeof value === 'string' && ID.test(value),
  /** A fresh id for a set added now. */
  fresh: (): HeaderFooterId => crypto.randomUUID(),
  /** The set a value holds, within its limits; null where it is none. */
  parse: (value: unknown): HeaderFooterSet | null => {
    if (!isRecord(value)) return null;
    const boxes = boxesOf(value.boxes, true);
    const font = familyOf(value.font);
    const margins = marginsOf(value.margins);
    const pages = pagesOf(value.pages);
    const { size, colour, underline, date, dateFormat, name, title, added } = value;
    if (!boxes || !font || !margins || !pages) return null;
    const evenBoxes = value.evenBoxes === undefined ? undefined : boxesOf(value.evenBoxes, true);
    if (evenBoxes === null) return null;
    // A set holds words: in its own six, or in the even pages' where it differs on them.
    if (Object.keys(boxes).length + Object.keys(evenBoxes ?? {}).length === 0) return null;
    const numbers = numbersOf(value.numbers);
    if (numbers === null) return null;
    if (!within(size, PDF_HEADER_MIN_SIZE_PT, PDF_HEADER_MAX_SIZE_PT)) return null;
    if (typeof colour !== 'string' || !COLOUR.test(colour)) return null;
    if (underline !== undefined && underline !== true) return null;
    if (!isDay(date)) return null;
    if (!(HEADER_DATE_FORMATS as readonly unknown[]).includes(dateFormat)) return null;
    if (!isText(name, PDF_NAME_MAX_CHARS) || !isText(title, PDF_PROPERTY_MAX_CHARS)) return null;
    if (!within(added, 0, Number.MAX_SAFE_INTEGER)) return null;
    return {
      boxes,
      ...(evenBoxes ? { evenBoxes } : {}),
      ...(numbers ? { numbers } : {}),
      font,
      size,
      colour,
      ...(underline ? { underline } : {}),
      margins,
      pages,
      date,
      dateFormat: dateFormat as HeaderDateFormat,
      name,
      title,
      added,
    };
  },
  /**
   * A set's entry under `id`: the set, a set of the stored file taken out, or null where it is neither; another
   * program's, under `HEADER_FOOTER_OTHERS`, is only ever taken out.
   */
  parseEntry: (id: HeaderFooterId, value: unknown): HeaderFooterEntry | null =>
    isRecord(value) && value.removed === true && Object.keys(value).length === 1
      ? { removed: true }
      : id === HEADER_FOOTER_OTHERS
        ? null
        : HeaderFooter.parse(value),
  /** A new set's look, margins and pages, before anything is chosen: the defaults of "A set". */
  defaults: (
    font: string,
  ): Pick<HeaderFooterSet, 'font' | 'size' | 'colour' | 'margins' | 'pages' | 'dateFormat'> => ({
    font,
    size: PDF_HEADER_DEFAULT_SIZE_PT,
    colour: '#000000',
    margins: [
      PDF_HEADER_DEFAULT_TOP_PT,
      PDF_HEADER_DEFAULT_BOTTOM_PT,
      PDF_HEADER_DEFAULT_SIDE_PT,
      PDF_HEADER_DEFAULT_SIDE_PT,
    ],
    pages: {},
    dateFormat: HEADER_DATE_FORMATS[0],
  }),
  /**
   * The sets standing: the stored file's, by its ids, each in place of its entry where one changed or removed it, and
   * those added; in the order they were first added, then by id.
   */
  shown: (
    file: ReadonlyMap<HeaderFooterId, HeaderFooterSet>,
    entries: ReadonlyMap<HeaderFooterId, HeaderFooterEntry>,
  ): ShownHeaderFooter[] => {
    const ids = new Set([...file.keys(), ...entries.keys()]);
    const shown: ShownHeaderFooter[] = [];
    for (const id of ids) {
      const entry = entries.get(id) ?? file.get(id);
      if (entry && !('removed' in entry)) shown.push({ id, set: entry });
    }
    return shown.sort((a, b) => a.set.added - b.set.added || (a.id < b.id ? -1 : 1));
  },
  /** Whether a set stands on the page numbered `page` of `pages`. */
  standsOn: (
    { pages: chosen }: { readonly pages: HeaderFooterPages },
    { page, pages }: HeaderFooterPage,
  ): boolean => {
    if (page < 1 || page > pages) return false;
    if (chosen.notFirst && page === 1) return false;
    if (chosen.from !== undefined && page < chosen.from) return false;
    if (chosen.to !== undefined && page > chosen.to) return false;
    if (chosen.only === 'odd' && page % 2 === 0) return false;
    if (chosen.only === 'even' && page % 2 === 1) return false;
    return true;
  },
  /** A day, `yyyy-mm-dd`, in a date format; month names are English. */
  dateText: (date: string, format: HeaderDateFormat): string => {
    const [year = '', month = '1', day = '1'] = date.split('-');
    const m = Number(month);
    const d = Number(day);
    const monthName = MONTHS[m - 1] ?? '';
    switch (format) {
      case 'd mmmm yyyy':
        return `${d} ${monthName} ${year}`;
      case 'yyyy-mm-dd':
        return `${year}-${two(m)}-${two(d)}`;
      case 'mm/dd/yyyy':
        return `${two(m)}/${two(d)}/${year}`;
      case 'mmmm d, yyyy':
        return `${monthName} ${d}, ${year}`;
      default:
        return `${two(d)}/${two(m)}/${year}`;
    }
  },
  /** Today, as a set's date: the day in the person's own time zone. */
  today: (now: Date): string =>
    `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`,
  /** A box's words with each token standing for what it names on a page. */
  words: (set: HeaderFooterSet, words: string, { page, pages }: HeaderFooterPage): string =>
    words.replace(TOKEN, (_, token: HeaderFooterToken) => {
      switch (token) {
        case 'page':
          return set.numbers
            ? PageLabels.format(
                { style: set.numbers.style, prefix: '', start: set.numbers.start },
                page + set.numbers.start - 1,
              )
            : String(page);
        case 'pages':
          return String(pages);
        case 'date':
          return HeaderFooter.dateText(set.date, set.dateFormat);
        case 'name':
          return set.name;
        default:
          return set.title || set.name;
      }
    }),
  /** A box's name as people read it ("Footer, centre"). */
  boxName: (box: HeaderFooterBox): string => NAMES[box],
  /** A set named by its first box with words: "Footer, centre: Page <<page>> of <<pages>>". */
  named: (set: HeaderFooterSet): string => {
    const box = HEADER_FOOTER_BOXES.find((each) => set.boxes[each]);
    return box ? `${NAMES[box]}: ${set.boxes[box]!.replace(/\s+/g, ' ').trim()}` : '';
  },
  /** The six a page takes: the even pages' where the set differs on them, else its own. */
  boxesOn: (set: HeaderFooterSet, page: number): HeaderFooterBoxes =>
    set.evenBoxes && page % 2 === 0 ? set.evenBoxes : set.boxes,
  /** What a set draws on a page, as words: "Header, left: Annual report; Footer, centre: Page 3 of 14". */
  textEqual: (set: HeaderFooterSet, at: HeaderFooterPage): string =>
    HEADER_FOOTER_BOXES.flatMap((box) => {
      const words = HeaderFooter.boxesOn(set, at.page)[box];
      return words
        ? [`${NAMES[box]}: ${HeaderFooter.words(set, words, at).replace(/\s+/g, ' ').trim()}`]
        : [];
    }).join('; '),
  /**
   * Each box of a set with words, as it is drawn on a page framed `frame`: an added text box spanning the frame between
   * the side margins, the header's first line's top the top margin below the frame's top, the footer's last line's
   * bottom the bottom margin above its bottom, by its own line breaks; turned to read upright as the page is shown.
   * A box the side margins leave too narrow for stands nowhere.
   */
  placed: (set: HeaderFooterSet, frame: PageFrame, at: HeaderFooterPage): PlacedHeaderFooter[] => {
    const [left, bottom, right, top] = frame.box;
    const sideways = frame.turn === 90 || frame.turn === 270;
    const width = sideways ? top - bottom : right - left;
    const height = sideways ? right - left : top - bottom;
    const [marginTop, marginBottom, marginLeft, marginRight] = set.margins;
    const span = width - marginLeft - marginRight;
    if (span < PDF_TEXT_BOX_MIN_WIDTH_PT) return [];
    const { size } = set;
    const leading = size * PDF_TEXT_SINGLE_LEADING;
    const turn = turnOf(frame.turn);
    const placed: PlacedHeaderFooter[] = [];
    for (const box of HEADER_FOOTER_BOXES) {
      const own = HeaderFooter.boxesOn(set, at.page)[box];
      if (!own) continue;
      const words = HeaderFooter.words(set, own, at);
      const footer = box.startsWith('footer');
      const lines = words.split('\n').length;
      const baseline = footer
        ? marginBottom + PDF_TEXT_DESCENT_EM * size + (lines - 1) * leading
        : height - marginTop - PDF_TEXT_ASCENT_EM * size;
      // An added box turns about the middle of its first line: that middle is carried onto the page, the box with it.
      const rise = ((PDF_TEXT_ASCENT_EM - PDF_TEXT_DESCENT_EM) * size) / 2;
      const middle = ownPoint(frame, marginLeft + span / 2, baseline + rise);
      const align = ALIGNS[box.replace(/^(header|footer)/, '') as keyof typeof ALIGNS];
      placed.push({
        box,
        subtype: footer ? 'Footer' : 'Header',
        look: {
          at: { x: middle.x - span / 2, y: middle.y - rise },
          width: span,
          size,
          font: set.font,
        },
        text: [
          {
            text: words,
            look: ADDED_LOOK,
            format: { colour: set.colour, ...(set.underline ? { underline: true } : {}) },
          },
        ],
        format: { align, ...(turn === undefined ? {} : { turn }) },
      });
    }
    return placed;
  },
  /**
   * How a page is shrunk to lie between a set's header and its footer (document-tools.md "Shrinking the page to make
   * room"), by their own line breaks: undefined where the set draws neither on it, null where they leave it too little.
   */
  room: (
    set: HeaderFooterSet,
    frame: PageFrame,
    at: HeaderFooterPage,
  ): PageShrink | null | undefined => {
    if (!HeaderFooter.standsOn(set, at)) return undefined;
    const drawn = HeaderFooter.placed(set, frame, at);
    // How far a band reaches from the page's edge: its margin, its lines and the gap past them; none where empty.
    const band = (subtype: PlacedHeaderFooter['subtype'], margin: number): number => {
      const lines = drawn
        .filter((each) => each.subtype === subtype)
        .map(({ text }) => text[0]!.text.split('\n').length);
      if (lines.length === 0) return 0;
      const leadings = (Math.max(...lines) - 1) * PDF_TEXT_SINGLE_LEADING;
      return (
        margin +
        set.size * (PDF_TEXT_ASCENT_EM + PDF_TEXT_DESCENT_EM + leadings) +
        PDF_HEADER_ROOM_GAP_PT
      );
    };
    const top = band('Header', set.margins[0]);
    const bottom = band('Footer', set.margins[1]);
    if (top + bottom === 0) return undefined;
    const [width, height] = PageScale.shownSize(frame);
    const scale = (height - top - bottom) / height;
    return scale < PDF_HEADER_ROOM_MIN_SHARE
      ? null
      : { scale, left: (width * (1 - scale)) / 2, top };
  },
} as const;

// The header and footer dialog's words and fields (docs/specs/035-pdf-documents/document-tools.md "A set", "The
// dialog"): a set as the dialog shows it, every number as it was typed, its margins in millimetres; and the set those
// fields make, or the problem with them, said under the fields. Pure: the dialog shows what this answers.
import {
  HEADER_DATE_FORMATS,
  HEADER_FOOTER_BOXES,
  HeaderFooter,
  PDF_HEADER_MAX_MARGIN_PT,
  PDF_HEADER_MAX_SIZE_PT,
  PDF_HEADER_MIN_SIZE_PT,
  PDF_PAGE_LABEL_MAX_START,
  type HeaderDateFormat,
  type HeaderFooterBox,
  type HeaderFooterBoxes,
  type HeaderFooterPages,
  type HeaderFooterPresetSettings,
  type HeaderNumberStyle,
  type HeaderFooterSet,
  type HeaderFooterToken,
} from '@livedoc/pdf-documents';
import { PDF_POINTS_PER_MM } from './pdf-page-crop';

/** (default) The pause after a change to the dialog before the pages are drawn with it again, in milliseconds
 *  (document-tools.md "The dialog"). Safe range: 100 to 1,000. */
export const PDF_HEADER_PREVIEW_MS = 300;

const SIDES = ['top', 'bottom', 'left', 'right'] as const;
type Side = (typeof SIDES)[number];

/** Which pages the dialog sets the set on. */
export type PdfHeaderPagesChoice = 'all' | 'range';
export type PdfHeaderParity = 'all' | 'odd' | 'even';

/** Which pages a set or a watermark goes on, as the dialog's fields hold them (document-tools.md "A set"). */
export type PdfArtifactPagesForm = {
  readonly pages: PdfHeaderPagesChoice;
  readonly from: string;
  readonly to: string;
  readonly parity: PdfHeaderParity;
  readonly notFirst: boolean;
};

/** The dialog's fields, each as it was typed. */
export type PdfHeaderFooterForm = PdfArtifactPagesForm & {
  readonly boxes: Readonly<Record<HeaderFooterBox, string>>;
  /** Whether the even pages take a six of their own, and those six. */
  readonly differs: boolean;
  readonly evenBoxes: Readonly<Record<HeaderFooterBox, string>>;
  readonly numberStyle: HeaderNumberStyle;
  readonly start: string;
  readonly font: string;
  readonly size: string;
  readonly colour: string;
  readonly underline: boolean;
  readonly margins: Readonly<Record<Side, string>>;
  readonly dateFormat: HeaderDateFormat;
  /** Whether Add shrinks the pages to make room for the set: what one Add does, never part of a set or a preset. */
  readonly shrink: boolean;
};

/** What the dialog's words make: a set, or what is wrong with them. */
export type PdfHeaderFooterRead =
  | { readonly ok: true; readonly set: HeaderFooterSet }
  | { readonly ok: false; readonly problem: string };

/** What a set takes besides the fields: the day, the names it shows, and when it was first added. */
export type PdfHeaderFooterStamp = Pick<HeaderFooterSet, 'date' | 'name' | 'title' | 'added'>;

const MAX_MARGIN_MM = Math.floor((PDF_HEADER_MAX_MARGIN_PT / PDF_POINTS_PER_MM) * 10) / 10;

export const PdfHeaderFooterCopy = {
  addTitle: 'Add header and footer',
  updateTitle: 'Update header and footer',
  removeTitle: 'Remove header and footer',
  add: 'Add',
  update: 'Update',
  remove: 'Remove',
  all: 'All',
  header: 'Header',
  footer: 'Footer',
  left: 'Left',
  centre: 'Centre',
  right: 'Right',
  insertToken: 'Insert token',
  dateFormat: 'Date format',
  font: 'Font',
  size: 'Size',
  colour: 'Colour',
  underline: 'Underline',
  margins: 'Margins',
  marginsUnit: 'In millimetres',
  sides: { top: 'Top', bottom: 'Bottom', left: 'Left', right: 'Right' } satisfies Record<
    Side,
    string
  >,
  pages: 'Pages',
  allPages: 'All pages',
  range: 'Pages',
  rangeTo: 'to',
  parity: { all: 'All', odd: 'Odd pages only', even: 'Even pages only' } satisfies Record<
    PdfHeaderParity,
    string
  >,
  parityLabel: 'Of those',
  notFirst: 'Not on the first page',
  preview: 'Preview',
  previewOf: (page: number) => `Page ${page}, as it will look`,
  nothing: 'Nothing is drawn on this page.',
  chooseUpdate: 'Which header and footer to update?',
  chooseRemove: 'Which header and footer to remove?',
  tokens: {
    page: 'Page number',
    pages: 'Page count',
    date: 'Date',
    name: 'Document name',
    title: 'Title',
  } satisfies Record<HeaderFooterToken, string>,
  notAMargin: 'Margins are numbers of millimetres, 0 or more.',
  marginTooLarge: `Margins are at most ${MAX_MARGIN_MM} mm.`,
  notASize: `Sizes are from ${PDF_HEADER_MIN_SIZE_PT} to ${PDF_HEADER_MAX_SIZE_PT} points.`,
  notAStart: `Start at is a whole number from 1 to ${PDF_PAGE_LABEL_MAX_START.toLocaleString('en-GB')}.`,
  differs: 'Different on even pages',
  oddPages: 'Odd pages',
  evenPages: 'Even pages',
  pageNumber: 'Page number',
  style: 'Style',
  start: 'Start at',
  styles: {
    '1': '1, 2, 3',
    i: 'i, ii, iii',
    I: 'I, II, III',
    a: 'a, b, c',
    A: 'A, B, C',
  } satisfies Record<HeaderNumberStyle, string>,
  insertPattern: 'Insert page number',
  notARange: (pages: number) =>
    `Pages are numbers from 1 to ${pages}, the first no later than the last.`,
  tooMany: 'This PDF has as many headers and footers as it can hold.',
  shrink: 'Shrink the page to make room',
  shrinkNote:
    "Everything on the page is made smaller. Undo can't take this back; version history can.",
  shrinkNoteHere: "Everything on the page is made smaller. Undo can't take this back.",
  adding: 'Adding…',
  noRoom: (page: number) => `The header and footer leave too little of page ${page}.`,
  added: 'Header and footer added.',
  updated: 'Header and footer updated.',
  replaced: 'Header and footer replaced.',
  others: 'Added by another program',
  replaceNote: 'This replaces the header and footer another program added.',
  replace: 'Replace',
  removed: (count: number) =>
    count === 1 ? 'Header and footer removed.' : `${count} headers and footers removed.`,
} as const;

/** A number typed, a comma read as a point; null where it is none. */
export const numberOf = (typed: string): number | null => {
  const text = typed.trim().replace(',', '.');
  const value = Number(text);
  return text !== '' && Number.isFinite(value) ? value : null;
};

/** Millimetres to a tenth, as the dialog shows points. */
export const millimetres = (points: number): string =>
  String(Math.round((points / PDF_POINTS_PER_MM) * 10) / 10);

/** A box's words, as the dialog's field holds them: empty where the set has none. */
const boxesOf = (boxes: HeaderFooterBoxes | undefined): Record<HeaderFooterBox, string> =>
  Object.fromEntries(HEADER_FOOTER_BOXES.map((box) => [box, boxes?.[box] ?? ''])) as Record<
    HeaderFooterBox,
    string
  >;

/** The boxes with words, as a set holds them. */
const withWords = (boxes: Readonly<Record<HeaderFooterBox, string>>): HeaderFooterBoxes =>
  Object.fromEntries(
    HEADER_FOOTER_BOXES.flatMap((box) => (boxes[box].trim() === '' ? [] : [[box, boxes[box]]])),
  );

export const PdfArtifactPages = {
  /** The fields of the pages chosen. */
  of: (pages: HeaderFooterPages): PdfArtifactPagesForm => ({
    pages: pages.from !== undefined || pages.to !== undefined ? 'range' : 'all',
    from: pages.from === undefined ? '' : String(pages.from),
    to: pages.to === undefined ? '' : String(pages.to),
    parity: pages.only ?? 'all',
    notFirst: pages.notFirst === true,
  }),
  /** The pages the fields choose on a document of `pages` pages; null where the range is none. */
  read: (form: PdfArtifactPagesForm, pages: number): HeaderFooterPages | null => {
    let range: { from?: number; to?: number } = {};
    if (form.pages === 'range') {
      const from = numberOf(form.from);
      const to = numberOf(form.to);
      const page = (value: number | null) =>
        value !== null && Number.isInteger(value) && value >= 1 && value <= pages;
      if (!page(from) || !page(to) || to! < from!) return null;
      range = { from: from!, to: to! };
    }
    return {
      ...range,
      ...(form.parity === 'all' ? {} : { only: form.parity }),
      ...(form.notFirst ? { notFirst: true } : {}),
    };
  },
} as const;

export const PdfHeaderFooterForm = {
  /** The fields of a set or a preset: an update's, a preset's, or a new one's from the Default font's defaults. */
  of: (set: HeaderFooterPresetSettings | null, font: string): PdfHeaderFooterForm => {
    const own: HeaderFooterPresetSettings = set ?? {
      ...HeaderFooter.defaults(font),
      boxes: {},
    };
    const [top, bottom, left, right] = own.margins;
    return {
      boxes: boxesOf(own.boxes),
      differs: own.evenBoxes !== undefined,
      evenBoxes: boxesOf(own.evenBoxes),
      numberStyle: own.numbers?.style ?? '1',
      start: String(own.numbers?.start ?? 1),
      font: own.font,
      size: String(own.size),
      colour: own.colour,
      underline: own.underline === true,
      margins: {
        top: millimetres(top),
        bottom: millimetres(bottom),
        left: millimetres(left),
        right: millimetres(right),
      },
      ...PdfArtifactPages.of(own.pages),
      dateFormat: own.dateFormat,
      shrink: false,
    };
  },
  /** Whether any box holds words: Add and Update are dimmed until one does. */
  hasWords: (form: PdfHeaderFooterForm): boolean =>
    HEADER_FOOTER_BOXES.some(
      (box) => form.boxes[box].trim() !== '' || (form.differs && form.evenBoxes[box].trim() !== ''),
    ),
  /** The set the fields make, on a document of `pages` pages; or the first problem with them. */
  read: (
    form: PdfHeaderFooterForm,
    pages: number,
    stamp: PdfHeaderFooterStamp,
  ): PdfHeaderFooterRead => {
    const margins: number[] = [];
    for (const side of SIDES) {
      const value = numberOf(form.margins[side]);
      if (value === null || value < 0)
        return { ok: false, problem: PdfHeaderFooterCopy.notAMargin };
      const points = Math.round(value * PDF_POINTS_PER_MM * 100) / 100;
      if (points > PDF_HEADER_MAX_MARGIN_PT)
        return { ok: false, problem: PdfHeaderFooterCopy.marginTooLarge };
      margins.push(points);
    }
    const size = numberOf(form.size);
    if (size === null || size < PDF_HEADER_MIN_SIZE_PT || size > PDF_HEADER_MAX_SIZE_PT)
      return { ok: false, problem: PdfHeaderFooterCopy.notASize };
    const chosen = PdfArtifactPages.read(form, pages);
    if (!chosen) return { ok: false, problem: PdfHeaderFooterCopy.notARange(pages) };
    const start = numberOf(form.start);
    if (start === null || !Number.isInteger(start) || start < 1 || start > PDF_PAGE_LABEL_MAX_START)
      return { ok: false, problem: PdfHeaderFooterCopy.notAStart };
    const set = HeaderFooter.parse({
      boxes: withWords(form.boxes),
      ...(form.differs ? { evenBoxes: withWords(form.evenBoxes) } : {}),
      numbers: { style: form.numberStyle, start },
      font: form.font,
      size,
      colour: form.colour.toLowerCase(),
      ...(form.underline ? { underline: true } : {}),
      margins,
      pages: chosen,
      dateFormat: form.dateFormat,
      ...stamp,
    });
    // Every field is checked above; a set still refused is one with no words, which Add is dimmed for.
    return set ? { ok: true, set } : { ok: false, problem: '' };
  },
  /** The date formats, each shown as the set's own date. */
  dateFormats: (date: string): readonly { format: HeaderDateFormat; shown: string }[] =>
    HEADER_DATE_FORMATS.map((format) => ({ format, shown: HeaderFooter.dateText(date, format) })),
} as const;

/** Insert page number's patterns (document-tools.md "The dialog"), each as the words hold it and as it reads. */
export const PDF_PAGE_NUMBER_PATTERNS: readonly {
  readonly words: string;
  readonly shown: string;
}[] = [
  { words: '<<page>>', shown: '1' },
  { words: 'Page <<page>>', shown: 'Page 1' },
  { words: '<<page>> of <<pages>>', shown: '1 of 14' },
  { words: 'Page <<page>> of <<pages>>', shown: 'Page 1 of 14' },
  { words: '- <<page>> -', shown: '- 1 -' },
];

/** A token as the words hold it. */
export const tokenText = (token: HeaderFooterToken): string => `<<${token}>>`;

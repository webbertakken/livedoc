// The watermark dialog's words and fields (docs/specs/035-pdf-documents/document-tools.md "A watermark"): a watermark
// as the dialog shows it, its source chosen among words, a picture and a page of a PDF (each source's settings kept
// while another is chosen), every number as it was typed, its offsets in millimetres; and the watermark those fields
// make, or the problem with them, said under the fields. Pure: the dialog shows what this answers.
import type { BlobKey } from '@livedoc/document';
import {
  PDF_WATERMARK_DEFAULT_SCALE,
  PDF_WATERMARK_MAX_NAME_CHARS,
  PDF_WATERMARK_MAX_OFFSET_PT,
  PDF_WATERMARK_MAX_SCALE,
  PDF_WATERMARK_MAX_SIZE_PT,
  PDF_WATERMARK_MIN_SCALE,
  PDF_WATERMARK_MIN_SIZE_PT,
  Watermark,
  type StampPicture,
  type WatermarkSet,
} from '@livedoc/pdf-documents';
import {
  millimetres,
  numberOf,
  PdfArtifactPages,
  PdfHeaderFooterCopy,
  type PdfArtifactPagesForm,
} from './pdf-header-footer';
import { PDF_POINTS_PER_MM } from './pdf-page-crop';

/** The turns the dialog offers by name; Custom takes a number. */
export const PDF_WATERMARK_TURNS = ['none', '45', '-45', 'custom'] as const;
export type PdfWatermarkTurn = (typeof PDF_WATERMARK_TURNS)[number];

/** What a watermark draws, as the dialog offers it. */
export const PDF_WATERMARK_SOURCES = ['text', 'picture', 'page'] as const;
export type PdfWatermarkSource = (typeof PDF_WATERMARK_SOURCES)[number];

/** A picture chosen, kept as a blob of the document, by its file's name. */
export type PdfWatermarkPictureChosen = { readonly picture: StampPicture; readonly name: string };

/** A PDF chosen, kept as a blob of the document, by its file's name, with how many pages it has. */
export type PdfWatermarkFileChosen = {
  readonly key: BlobKey;
  readonly name: string;
  readonly pages: number;
};

/**
 * A picture's or a PDF page's fields, as a watermark's and a background's dialogs hold them alike: the source chosen,
 * the file kept for each, the PDF's page, and the scale.
 */
export type PdfSheetSourceForm = {
  readonly source: string;
  readonly picture: PdfWatermarkPictureChosen | null;
  readonly file: PdfWatermarkFileChosen | null;
  readonly page: string;
  readonly scale: string;
  readonly relative: boolean;
};

/** The dialog's fields, each as it was typed. */
export type PdfWatermarkForm = PdfArtifactPagesForm & {
  readonly source: PdfWatermarkSource;
  readonly text: string;
  readonly font: string;
  readonly size: string;
  readonly colour: string;
  readonly picture: PdfWatermarkPictureChosen | null;
  readonly file: PdfWatermarkFileChosen | null;
  /** The PDF's page, its number from 1. */
  readonly page: string;
  /** The picture's or the page's scale, in percent. */
  readonly scale: string;
  readonly relative: boolean;
  /** Whether the words are sized relative to the page, and their share of it, in percent. */
  readonly textRelative: boolean;
  readonly textScale: string;
  readonly turn: PdfWatermarkTurn;
  /** Custom's degrees. */
  readonly degrees: string;
  readonly opacity: string;
  readonly right: string;
  readonly up: string;
  readonly behind: boolean;
  /** Show when printing, and Show on screen: one stays ticked. */
  readonly print: boolean;
  readonly screen: boolean;
};

/** What the dialog's fields make: a watermark, or what is wrong with them. */
export type PdfWatermarkRead =
  | { readonly ok: true; readonly set: WatermarkSet }
  | { readonly ok: false; readonly problem: string };

const MAX_OFFSET_MM = Math.floor((PDF_WATERMARK_MAX_OFFSET_PT / PDF_POINTS_PER_MM) * 10) / 10;

export const PdfWatermarkCopy = {
  addTitle: 'Add watermark',
  updateTitle: 'Update watermark',
  removeTitle: 'Remove watermark',
  add: 'Add',
  update: 'Update',
  remove: 'Remove',
  replace: 'Replace',
  all: 'All',
  source: 'Source',
  sources: {
    text: 'Text',
    picture: 'A picture',
    page: 'A page of a PDF',
  } satisfies Record<PdfWatermarkSource, string>,
  page: 'Page',
  ofPages: (pages: number) => `of ${pages}`,
  scale: 'Scale',
  relative: 'Relative to the page',
  /** A page that is none, of a PDF of `pages` pages; 0 where its count is not known. */
  notAPage: (pages: number) =>
    pages > 0 ? `Page is a whole number from 1 to ${pages}.` : 'Page is a whole number, 1 or more.',
  notAScale: `Scale is a whole number from ${PDF_WATERMARK_MIN_SCALE} to ${PDF_WATERMARK_MAX_SCALE}.`,
  text: 'Text',
  font: 'Font',
  size: 'Size',
  colour: 'Colour',
  rotation: 'Rotation',
  turns: {
    none: 'None',
    '45': '45°',
    '-45': '−45°',
    custom: 'Custom',
  } satisfies Record<PdfWatermarkTurn, string>,
  degrees: 'Degrees',
  opacity: 'Opacity',
  position: 'Position',
  positionHint: 'From the middle of the page, in millimetres',
  right: 'Right',
  up: 'Up',
  behind: 'Behind the page',
  shows: 'Show',
  print: 'Show when printing',
  screen: 'Show on screen',
  inFront: 'In front of the page',
  layer: 'Appearance',
  chooseUpdate: 'Which watermark to update?',
  chooseRemove: 'Which watermark to remove?',
  others: 'Added by another program',
  replaceNote: 'This replaces the watermark another program added.',
  tooMany: 'This PDF has as many watermarks as it can hold.',
  notASize: `Sizes are from ${PDF_WATERMARK_MIN_SIZE_PT} to ${PDF_WATERMARK_MAX_SIZE_PT} points.`,
  notATurn: 'Rotation is a whole number of degrees from -180 to 180.',
  notAnOpacity: 'Opacity is a whole number from 0 to 100.',
  notAnOffset: `Offsets are numbers of millimetres, at most ${MAX_OFFSET_MM} either way.`,
  added: 'Watermark added.',
  updated: 'Watermark updated.',
  replaced: 'Watermark replaced.',
  removed: (count: number) => (count === 1 ? 'Watermark removed.' : `${count} watermarks removed.`),
  /** The preview's text equal: what the watermark draws on the page in view. */
  draws: (words: string, shows: { readonly print?: false; readonly screen?: false } = {}) =>
    `Watermark: ${words}${shows.screen === false ? ' (printed only)' : shows.print === false ? ' (on screen only)' : ''}`,
} as const;

/** The turn's choice a watermark's degrees show as. */
const turnOf = (degrees: number): PdfWatermarkTurn =>
  degrees === 0 ? 'none' : degrees === 45 ? '45' : degrees === -45 ? '-45' : 'custom';

const DEGREES: Readonly<Record<Exclude<PdfWatermarkTurn, 'custom'>, number>> = {
  none: 0,
  '45': 45,
  '-45': -45,
};

/** The source of a watermark, as the dialog offers it. */
const sourceOf = (set: WatermarkSet): PdfWatermarkSource =>
  'picture' in set ? 'picture' : 'file' in set ? 'page' : 'text';

/** A file's name as a watermark keeps it. */
export const watermarkNameOf = (name: string): string =>
  name.trim().slice(0, PDF_WATERMARK_MAX_NAME_CHARS) || 'Untitled';

export const PdfWatermarkForm = {
  /**
   * The fields of a watermark: an update's, or a new one's from the defaults in the person's Default font. A source
   * not chosen shows its defaults; a PDF read from the file shows its page with no count, until chosen again.
   */
  of: (set: WatermarkSet | null, font: string): PdfWatermarkForm => {
    const defaults = Watermark.defaults(font);
    const own = set ?? { ...defaults, text: '', added: 0 };
    const words = 'text' in own ? own : { ...defaults, text: '' };
    const scale = !('text' in own) ? own.scale : Watermark.defaultScale();
    const textScale = 'text' in own ? own.scale : undefined;
    return {
      source: sourceOf(own),
      text: words.text,
      font: words.font,
      size: String(words.size),
      colour: words.colour,
      picture: 'picture' in own ? { picture: own.picture, name: own.name } : null,
      file: 'file' in own ? { key: own.file, name: own.name, pages: 0 } : null,
      page: 'file' in own ? String(own.index + 1) : '1',
      scale: String(scale.percent),
      relative: scale.relative === true,
      textRelative: textScale !== undefined,
      textScale: String(textScale?.percent ?? PDF_WATERMARK_DEFAULT_SCALE),
      behind: own.behind === true,
      print: own.print !== false,
      screen: own.screen !== false,
      ...placingFieldsOf(own),
    };
  },
  /** Whether the fields hold their source: words, or a file chosen. Add and Update are dimmed until they do. */
  isComplete: (form: PdfWatermarkForm): boolean =>
    form.source === 'text'
      ? form.text.trim() !== ''
      : form.source === 'picture'
        ? form.picture !== null
        : form.file !== null,
  /** The watermark the fields make on a document of `pages` pages, first added at `added`; or the first problem. */
  read: (form: PdfWatermarkForm, pages: number, added: number): PdfWatermarkRead => {
    const source = sourceRead(form);
    if ('problem' in source) return { ok: false, problem: source.problem };
    const placing = placingRead(form, pages);
    if ('problem' in placing) return { ok: false, problem: placing.problem };
    const set = Watermark.parse({
      ...source.source,
      ...placing.placing,
      ...(form.behind ? { behind: true } : {}),
      ...(form.print ? {} : { print: false }),
      ...(form.screen ? {} : { screen: false }),
      added,
    });
    // Every field is checked above; a watermark still refused is one with no words or file, which Add is dimmed for.
    return set ? { ok: true, set } : { ok: false, problem: '' };
  },
} as const;

/** The fields every watermark and background places itself by: its turn, opacity, offsets and pages. */
export type PdfPlacingForm = PdfArtifactPagesForm & {
  readonly turn: PdfWatermarkTurn;
  readonly degrees: string;
  readonly opacity: string;
  readonly right: string;
  readonly up: string;
};

/**
 * The turn, opacity, offset in points and pages the fields make on a document of `pages` pages; or the first problem.
 * A watermark's and a background's alike.
 */
export function placingRead(
  form: PdfPlacingForm,
  pages: number,
):
  | {
      readonly placing: {
        turn: number;
        opacity: number;
        offset: number[];
        pages: NonNullable<ReturnType<typeof PdfArtifactPages.read>>;
      };
    }
  | { readonly problem: string } {
  const turn = form.turn === 'custom' ? numberOf(form.degrees) : DEGREES[form.turn];
  if (turn === null || !Number.isInteger(turn) || turn < -180 || turn > 180)
    return { problem: PdfWatermarkCopy.notATurn };
  const opacity = numberOf(form.opacity);
  if (opacity === null || !Number.isInteger(opacity) || opacity < 0 || opacity > 100)
    return { problem: PdfWatermarkCopy.notAnOpacity };
  const offset: number[] = [];
  for (const typed of [form.right, form.up]) {
    const value = numberOf(typed);
    const points = value === null ? null : Math.round(value * PDF_POINTS_PER_MM * 100) / 100;
    if (points === null || Math.abs(points) > PDF_WATERMARK_MAX_OFFSET_PT)
      return { problem: PdfWatermarkCopy.notAnOffset };
    offset.push(points);
  }
  const chosen = PdfArtifactPages.read(form, pages);
  if (!chosen) return { problem: PdfHeaderFooterCopy.notARange(pages) };
  return { placing: { turn, opacity, offset, pages: chosen } };
}

/** The fields of a placing: its turn, opacity, offsets in millimetres and pages, as the dialogs show them. */
export function placingFieldsOf(own: {
  readonly turn: number;
  readonly opacity: number;
  readonly offset: readonly [number, number];
  readonly pages: Parameters<typeof PdfArtifactPages.of>[0];
}): PdfPlacingForm {
  return {
    turn: turnOf(own.turn),
    degrees: String(own.turn),
    opacity: String(own.opacity),
    right: millimetres(own.offset[0]),
    up: millimetres(own.offset[1]),
    ...PdfArtifactPages.of(own.pages),
  };
}

/** A scale as typed, a whole percentage within its limits; null where it is none. */
function percentOf(typed: string): number | null {
  const percent = numberOf(typed);
  return percent !== null &&
    Number.isInteger(percent) &&
    percent >= PDF_WATERMARK_MIN_SCALE &&
    percent <= PDF_WATERMARK_MAX_SCALE
    ? percent
    : null;
}

/** The source the fields make, as its entry holds it; or the problem with them. */
function sourceRead(
  form: PdfWatermarkForm,
): { readonly source: Record<string, unknown> } | { readonly problem: string } {
  if (form.source === 'text') {
    const size = numberOf(form.size);
    if (size === null || size < PDF_WATERMARK_MIN_SIZE_PT || size > PDF_WATERMARK_MAX_SIZE_PT)
      return { problem: PdfWatermarkCopy.notASize };
    const words = { text: form.text, font: form.font, size, colour: form.colour.toLowerCase() };
    if (!form.textRelative) return { source: words };
    const share = percentOf(form.textScale);
    if (share === null) return { problem: PdfWatermarkCopy.notAScale };
    return { source: { ...words, scale: { percent: share, relative: true } } };
  }
  return sheetSourceRead(form);
}

/** The picture or page the fields make, with its name and scale; empty where no file is chosen; or the problem. */
export function sheetSourceRead(
  form: PdfSheetSourceForm,
): { readonly source: Record<string, unknown> } | { readonly problem: string } {
  const percent = percentOf(form.scale);
  if (percent === null) return { problem: PdfWatermarkCopy.notAScale };
  const scale = form.relative ? { percent, relative: true } : { percent };
  if (form.source === 'picture')
    return form.picture
      ? { source: { picture: form.picture.picture, name: form.picture.name, scale } }
      : { source: {} };
  if (!form.file) return { source: {} };
  const page = numberOf(form.page);
  // A PDF read from the file says no count: its page is checked as it is drawn.
  const most = form.file.pages > 0 ? form.file.pages : Number.MAX_SAFE_INTEGER;
  if (page === null || !Number.isInteger(page) || page < 1 || page > most)
    return { problem: PdfWatermarkCopy.notAPage(form.file.pages) };
  return { source: { file: form.file.key, index: page - 1, name: form.file.name, scale } };
}

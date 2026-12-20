// The watermark dialog's words and fields (docs/specs/035-pdf-documents/document-tools.md "A watermark"): a watermark
// as the dialog shows it, every number as it was typed, its offsets in millimetres; and the watermark those fields
// make, or the problem with them, said under the fields. Pure: the dialog shows what this answers.
import {
  PDF_WATERMARK_MAX_OFFSET_PT,
  PDF_WATERMARK_MAX_SIZE_PT,
  PDF_WATERMARK_MIN_SIZE_PT,
  Watermark,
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

/** The dialog's fields, each as it was typed. */
export type PdfWatermarkForm = PdfArtifactPagesForm & {
  readonly text: string;
  readonly font: string;
  readonly size: string;
  readonly colour: string;
  readonly turn: PdfWatermarkTurn;
  /** Custom's degrees. */
  readonly degrees: string;
  readonly opacity: string;
  readonly right: string;
  readonly up: string;
  readonly behind: boolean;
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
  draws: (words: string) => `Watermark: ${words}`,
} as const;

/** The turn's choice a watermark's degrees show as. */
const turnOf = (degrees: number): PdfWatermarkTurn =>
  degrees === 0 ? 'none' : degrees === 45 ? '45' : degrees === -45 ? '-45' : 'custom';

const DEGREES: Readonly<Record<Exclude<PdfWatermarkTurn, 'custom'>, number>> = {
  none: 0,
  '45': 45,
  '-45': -45,
};

export const PdfWatermarkForm = {
  /** The fields of a watermark: an update's, or a new one's from the defaults in the person's Default font. */
  of: (set: WatermarkSet | null, font: string): PdfWatermarkForm => {
    const own: Omit<WatermarkSet, 'added'> = set ?? { ...Watermark.defaults(font), text: '' };
    return {
      text: own.text,
      font: own.font,
      size: String(own.size),
      colour: own.colour,
      turn: turnOf(own.turn),
      degrees: String(own.turn),
      opacity: String(own.opacity),
      right: millimetres(own.offset[0]),
      up: millimetres(own.offset[1]),
      behind: own.behind === true,
      ...PdfArtifactPages.of(own.pages),
    };
  },
  /** Whether the fields hold words: Add and Update are dimmed until they do. */
  hasWords: (form: PdfWatermarkForm): boolean => form.text.trim() !== '',
  /** The watermark the fields make on a document of `pages` pages, first added at `added`; or the first problem. */
  read: (form: PdfWatermarkForm, pages: number, added: number): PdfWatermarkRead => {
    const size = numberOf(form.size);
    if (size === null || size < PDF_WATERMARK_MIN_SIZE_PT || size > PDF_WATERMARK_MAX_SIZE_PT)
      return { ok: false, problem: PdfWatermarkCopy.notASize };
    const turn = form.turn === 'custom' ? numberOf(form.degrees) : DEGREES[form.turn];
    if (turn === null || !Number.isInteger(turn) || turn < -180 || turn > 180)
      return { ok: false, problem: PdfWatermarkCopy.notATurn };
    const opacity = numberOf(form.opacity);
    if (opacity === null || !Number.isInteger(opacity) || opacity < 0 || opacity > 100)
      return { ok: false, problem: PdfWatermarkCopy.notAnOpacity };
    const offset: number[] = [];
    for (const typed of [form.right, form.up]) {
      const value = numberOf(typed);
      const points = value === null ? null : Math.round(value * PDF_POINTS_PER_MM * 100) / 100;
      if (points === null || Math.abs(points) > PDF_WATERMARK_MAX_OFFSET_PT)
        return { ok: false, problem: PdfWatermarkCopy.notAnOffset };
      offset.push(points);
    }
    const chosen = PdfArtifactPages.read(form, pages);
    if (!chosen) return { ok: false, problem: PdfHeaderFooterCopy.notARange(pages) };
    const set = Watermark.parse({
      text: form.text,
      font: form.font,
      size,
      colour: form.colour.toLowerCase(),
      turn,
      opacity,
      offset,
      ...(form.behind ? { behind: true } : {}),
      pages: chosen,
      added,
    });
    // Every field is checked above; a watermark still refused is one with no words, which Add is dimmed for.
    return set ? { ok: true, set } : { ok: false, problem: '' };
  },
} as const;

// A text box added to a page (docs/specs/035-pdf-documents/editing-text.md "Boxes as objects": Add;
// live-editing-and-storage.md "The layout"): put under a fresh object name (`n:<id>`), it holds where its first line
// starts on its baseline, its width, its size and its family, and its words as runs that take the box's own look,
// each with what its format changes of it. It has no fragments: every run's look is the box's own, `ADDED_LOOK`. Pure:
// plain values, checked as they arrive, since they come from other people's browsers.
import { DocumentFonts } from '@livedoc/document';
import { PDF_TEXT_ASCENT_EM, PDF_TEXT_DESCENT_EM } from './box-layout';
import { BoxText } from './box-text';
import type { PagePoint, TextBoxEdit } from './engine-contract';
import type { TextBox } from './text-boxes';
import { PDF_MAX_COORDINATE, PDF_TEXT_BOX_MAX_CHARS } from './limits';
import {
  BoxFormat,
  PDF_TEXT_BOX_MIN_WIDTH_PT,
  PDF_TEXT_BOX_PLACE_MAX_PT,
  PDF_TEXT_RUN_SIZE_MAX_PT,
  PDF_TEXT_RUN_SIZE_MIN_PT,
  RunFormat,
} from './text-format';

/** A text box added to a page, by a fresh id. */
export type AddedName = `n:${string}`;

/** The look every run of an added box takes: the box's own, as no fragment of the page has it. */
export const ADDED_LOOK = -1;

/** (default) A new box's width from a press with no drag, in points. Safe range: 72 to 400. */
export const PDF_TEXT_BOX_NEW_WIDTH_PT = 200;
/** (default) A new box's size, in points: a document's usual body text. Safe range: 8 to 24. */
export const PDF_TEXT_BOX_NEW_SIZE_PT = 12;

/** A run of an added box: its words, and what its format changes of the box's own look. */
export type AddedTextBoxRun = { readonly text: string; readonly format?: RunFormat };

/** An added text box: where it stands, its own look, its words and its format. */
export type AddedTextBoxEntry = {
  readonly kind: 'added';
  /** Its first line's start on its baseline, `[x, y]` in page space. */
  readonly at: readonly [number, number];
  readonly width: number;
  readonly size: number;
  /** Its family: the Default font as it was when the box was added. */
  readonly font: string;
  readonly runs: readonly AddedTextBoxRun[];
  readonly format?: BoxFormat;
};

/** What a box's own look is laid out from: where it stands, its width, its size and its family. */
export type AddedTextBoxLook = {
  readonly at: PagePoint;
  readonly width: number;
  readonly size: number;
  readonly font: string;
  /**
   * Set in LiveDoc's faces alone, never a font of the page's own: a header's, a footer's or a watermark's, whose font
   * on the page came with one of its kind that may be taken out as it is drawn (document-tools.md "In the file").
   */
  readonly facesOnly?: true;
};

// The same letters and digits a page's inserted name may take.
const ADDED = /^n:[A-Za-z0-9_-]{1,64}$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const within = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

/** A family an added box may be set in: any LiveDoc serves, the Font control's and the stand-ins of others. */
const familyOf = (value: unknown): string | null => {
  const font = typeof value === 'string' ? DocumentFonts.find(value) : undefined;
  return font?.served ? font.name : null;
};

function runsOf(value: unknown): AddedTextBoxRun[] | null {
  if (!Array.isArray(value)) return null;
  const runs: AddedTextBoxRun[] = [];
  let characters = 0;
  for (const run of value as unknown[]) {
    if (!isRecord(run) || typeof run.text !== 'string' || run.text === '') return null;
    const format = RunFormat.parse(run.format);
    if (format === null) return null;
    characters += run.text.length;
    if (characters > PDF_TEXT_BOX_MAX_CHARS) return null;
    runs.push(format ? { text: run.text, format } : { text: run.text });
  }
  return runs;
}

export const AddedName = {
  /** A fresh name for a box added now. */
  fresh: (): AddedName => `n:${crypto.randomUUID()}`,
  parse: (value: unknown): AddedName | null =>
    typeof value === 'string' && ADDED.test(value) ? (value as AddedName) : null,
} as const;

export const AddedTextBox = {
  /** An added box's entry from its own look, its words and its format. */
  of: (look: AddedTextBoxLook, text: BoxText, format?: BoxFormat): AddedTextBoxEntry => ({
    kind: 'added',
    at: [look.at.x, look.at.y],
    width: look.width,
    size: look.size,
    font: look.font,
    runs: text.map(({ text: words, format: own }) =>
      own ? { text: words, format: own } : { text: words },
    ),
    ...(format ? { format } : {}),
  }),
  /** The entry, when the value is one within its limits; else null, read as no box. */
  parse: (value: unknown): AddedTextBoxEntry | null => {
    if (!isRecord(value) || value.kind !== 'added') return null;
    const { at, width, size } = value;
    const [x, y] = Array.isArray(at) && at.length === 2 ? (at as unknown[]) : [];
    if (
      !within(x, -PDF_MAX_COORDINATE, PDF_MAX_COORDINATE) ||
      !within(y, -PDF_MAX_COORDINATE, PDF_MAX_COORDINATE) ||
      !within(width, PDF_TEXT_BOX_MIN_WIDTH_PT, PDF_TEXT_BOX_PLACE_MAX_PT) ||
      !within(size, PDF_TEXT_RUN_SIZE_MIN_PT, PDF_TEXT_RUN_SIZE_MAX_PT)
    )
      return null;
    const font = familyOf(value.font);
    const runs = runsOf(value.runs);
    const format = BoxFormat.parse(value.format);
    if (!font || !runs || format === null) return null;
    const entry: AddedTextBoxEntry = { kind: 'added', at: [x, y], width, size, font, runs };
    return format ? { ...entry, format } : entry;
  },
  /** The box's own look. */
  look: (entry: AddedTextBoxEntry): AddedTextBoxLook => ({
    at: { x: entry.at[0], y: entry.at[1] },
    width: entry.width,
    size: entry.size,
    font: entry.font,
  }),
  /** The words as the engine takes them, each run in the box's own look. */
  text: (entry: AddedTextBoxEntry): BoxText =>
    entry.runs.map(({ text, format }) =>
      format ? { text, look: ADDED_LOOK, format } : { text, look: ADDED_LOOK },
    ),
  /**
   * The box as Editing outlines and opens it: its corners round its first line as it was added, upright, and its
   * words; it has no fragments.
   */
  box: (name: AddedName, look: AddedTextBoxLook, text: BoxText): TextBox => {
    const { at, width, size } = look;
    const bottom = at.y - PDF_TEXT_DESCENT_EM * size;
    const top = at.y + PDF_TEXT_ASCENT_EM * size;
    return {
      fragments: [],
      lines: [],
      corners: [
        { x: at.x, y: bottom },
        { x: at.x + width, y: bottom },
        { x: at.x + width, y: top },
        { x: at.x, y: top },
      ],
      angle: 0,
      text: BoxText.plain(text),
      runs: text,
      readable: true,
      added: { name, look },
    };
  },
  /** The edit the engine lays out, on the page at `page`. */
  edit: (page: number, entry: AddedTextBoxEntry): TextBoxEdit => ({
    page,
    lines: [],
    text: AddedTextBox.text(entry),
    ...(entry.format ? { format: entry.format } : {}),
    added: AddedTextBox.look(entry),
  }),
} as const;

// A page drawn with its text boxes typed in (docs/specs/035-pdf-documents/editing-text.md "Typing", "Formatting",
// "Missing glyphs"): each edited box's fragments taken out of the reader's copy of the page and a text object a run of
// one look a line put in, in its fragment's font (or the face of LiveDoc's its characters are set in), size, colour
// and direction, as its format changes them: sized and widened by its matrix, raised or lowered as a script, its colour
// filled, and its underline and strikethrough a filled band. The page's content is never regenerated here, so closing
// the page drops every change: the stored file is never touched by drawing.
import type { PagePoint } from '../engine-contract';
import { ADDED_LOOK } from '../added-text-box';
import { cosSinOf } from '../turn-geometry';
import { matrixOf } from './object-matrix';
import type { ReaderFile } from './reader-file';
import { HEADER_ARTIFACT, HEADER_SET_KEY } from './header-artifacts';

// FPDF_PAGEOBJ_TEXT.
const OBJECT_TEXT = 1;

/**
 * A run of one look and format on one line, as it is drawn: its characters, where its baseline starts on the page
 * (raised or lowered as a script), its size and its width as shares of its fragment's own, and its colour.
 */
export type DrawnRun = {
  readonly look: number;
  readonly text: string;
  readonly origin: PagePoint;
  readonly grow: number;
  readonly widen: number;
  readonly colour?: string;
  /** The face file it is drawn in where its look's own font lacks its characters (editing-text.md "Missing glyphs"). */
  readonly face?: string;
  /** The page's look whose font draws it, where its run is set in another of the page's own fonts (Font). */
  readonly fontLook?: number;
  /** How far its box is turned from its look's own direction, degrees anticlockwise ("Boxes as objects"). */
  readonly turn?: number;
};

/** An underline or a strikethrough: a band's four corners on the page, in a colour or its look's fill. */
export type DrawnRule = {
  readonly look: number;
  readonly corners: readonly [PagePoint, PagePoint, PagePoint, PagePoint];
  readonly colour?: string;
};

/**
 * An edit as a page is drawn with it: the fragments it takes out, by object index, and the runs and rules it puts in;
 * for an added box, its own size, the look its runs take (editing-text.md "Boxes as objects": Add).
 */
export type HeldTextEdit = {
  readonly remove: readonly number[];
  readonly runs: readonly DrawnRun[];
  readonly rules: readonly DrawnRule[];
  readonly own?: number;
  /** The marked content each object it draws is put in: a header's or a footer's (document-tools.md "In the file"). */
  readonly artifact?: HeldArtifact;
  /** A watermark's opacity, from 0 to 1, its words' fill drawn so (document-tools.md "A watermark in the file"). */
  readonly opacity?: number;
  /** A watermark drawn behind the page: its objects put before the page's own, in order. */
  readonly behind?: true;
  /** A watermark shown only on screen or only when printing: drawn for that alone. */
  readonly only?: 'screen' | 'print';
};

/** A header's, a footer's, a watermark's or a background's marked content: an `/Artifact` of pagination, naming its set. */
export type HeldArtifact = {
  readonly subtype: 'Header' | 'Footer' | 'Watermark' | 'Background';
  readonly set: string;
};

/** The look a run is drawn in, read from its fragment's object before anything of the page changes. */
type Look = {
  font: number;
  size: number;
  matrix: readonly number[];
  fill: readonly number[] | null;
  stroke: readonly number[] | null;
  mode: number;
};

type Rgba = [number, number, number, number];
const BLACK: Rgba = [0, 0, 0, 255];
// FPDF_FILLMODE_WINDING.
const FILL_WINDING = 2;

/** A look's matrix turned `degrees` anticlockwise on the page: both its axes turned, its place left to the run. */
function turnedMatrix(own: readonly number[], degrees: number): readonly number[] {
  const [a = 1, b = 0, c = 0, d = 1] = own;
  if (degrees === 0) return [a, b, c, d];
  const [cos, sin] = cosSinOf(degrees);
  return [cos * a - sin * b, sin * a + cos * b, cos * c - sin * d, sin * c + cos * d];
}

/** A format's `#rrggbb` with the look's own opacity, or the look's own colour where the format sets none. */
function colourOf(colour: string | undefined, own: readonly number[] | null): Rgba | null {
  if (!colour) return own ? (own as Rgba) : null;
  const value = Number.parseInt(colour.slice(1), 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff, own?.[3] ?? 255];
}

/** How a text object is drawn; `matrix` 24 bytes of the reader's memory. Null where it has no font. */
export function textLookOf(file: ReaderFile, object: number, matrix: number): Look | null {
  const { p } = file;
  const font = p.FPDFTextObj_GetFont(object);
  const read = matrixOf(file, object, matrix);
  if (!font || !read) return null;
  const own = file.alloc(16);
  try {
    const size = p.FPDFTextObj_GetFontSize(object, own) ? file.runtime.getValue(own, 'float') : 0;
    const colour = (
      get: (object: number, r: number, g: number, b: number, a: number) => boolean,
    ) =>
      get(object, own, own + 4, own + 8, own + 12)
        ? [0, 4, 8, 12].map((offset) => file.runtime.getValue(own + offset, 'i32'))
        : null;
    return {
      font,
      size,
      matrix: read,
      fill: colour(p.FPDFPageObj_GetFillColor),
      stroke: colour(p.FPDFPageObj_GetStrokeColor),
      mode: p.FPDFTextObj_GetTextRenderMode(object),
    };
  } finally {
    file.free(own);
  }
}

/** Puts an object the edit draws in its artifact's marked content, where it is a header's or a footer's. */
export function marked(file: ReaderFile, object: number, artifact: HeldArtifact | undefined): void {
  if (!artifact) return;
  const { p } = file;
  const mark = p.FPDFPageObj_AddMark(object, HEADER_ARTIFACT);
  if (!mark) return;
  p.FPDFPageObjMark_SetStringParam(file.doc, object, mark, 'Type', 'Pagination');
  p.FPDFPageObjMark_SetStringParam(file.doc, object, mark, 'Subtype', artifact.subtype);
  p.FPDFPageObjMark_SetStringParam(file.doc, object, mark, HEADER_SET_KEY, artifact.set);
}

/**
 * The page loaded as `page` changed for drawing by the edits held for it: every new run put in first, so the fonts it
 * shares with the fragments it replaces stay held, then those fragments taken out. Nothing is written to the page's
 * content: closing the page drops it all.
 */
export function applyTextEdits(file: ReaderFile, index: number, page: number): void {
  drawHeldEdits(file, page, file.textEdits.get(index) ?? []);
}

/**
 * The page loaded as `page` changed for drawing by `edits`, as `applyTextEdits` changes it; those drawn behind put
 * from `behindFrom` on, after any drawn behind before them. Answers where the next drawn behind goes.
 */
export function drawHeldEdits(
  file: ReaderFile,
  page: number,
  edits: readonly HeldTextEdit[],
  behindFrom = 0,
): number {
  if (edits.length === 0) return behindFrom;
  const { p } = file;
  const matrix = file.alloc(24);
  const looks = new Map<number, Look | null>();
  const lookAt = (at: number) => {
    if (!looks.has(at)) {
      const object = p.FPDFPage_GetObject(page, at);
      looks.set(
        at,
        object && p.FPDFPageObj_GetType(object) === OBJECT_TEXT
          ? textLookOf(file, object, matrix)
          : null,
      );
    }
    return looks.get(at) ?? null;
  };
  // Objects drawn behind the page go before its own, each after the one put before it.
  let behind = behindFrom;
  const put = (edit: HeldTextEdit, object: number) => {
    marked(file, object, edit.artifact);
    if (!edit.behind) p.FPDFPage_InsertObject(page, object);
    else if (p.FPDFPage_InsertObjectAtIndex(page, object, behind)) behind += 1;
  };
  /** A colour at the edit's opacity, where it has one. */
  const faded = (edit: HeldTextEdit, colour: Rgba): Rgba =>
    edit.opacity === undefined
      ? colour
      : [colour[0], colour[1], colour[2], Math.round(colour[3] * edit.opacity)];
  try {
    /** A run's look: its fragment's, or an added box's own, black and upright at its size. */
    const lookOf = (edit: HeldTextEdit, at: number): Look | null =>
      at === ADDED_LOOK
        ? edit.own === undefined
          ? null
          : { font: 0, size: edit.own, matrix: [1, 0, 0, 1], fill: BLACK, stroke: null, mode: 0 }
        : lookAt(at);
    for (const edit of edits) {
      for (const run of edit.runs) {
        if (run.look !== ADDED_LOOK) lookAt(run.look);
        if (run.fontLook !== undefined) lookAt(run.fontLook);
      }
      for (const rule of edit.rules) if (rule.look !== ADDED_LOOK) lookAt(rule.look);
    }
    const removed = edits.flatMap((edit) =>
      edit.remove.map((at) => p.FPDFPage_GetObject(page, at)),
    );
    for (const edit of edits)
      for (const run of edit.runs) {
        const look = lookOf(edit, run.look);
        if (!look) continue;
        const font = run.face
          ? (file.boxFonts.get(run.face) ?? 0)
          : run.fontLook === undefined
            ? look.font
            : (lookAt(run.fontLook)?.font ?? 0);
        if (!font) continue;
        const object = p.FPDFPageObj_CreateTextObj(file.doc, font, look.size * run.grow);
        if (!object) continue;
        const words = file.wide(run.text);
        p.FPDFText_SetText(object, words);
        file.free(words);
        const [a = 1, b = 0, c = 0, d = 1] = turnedMatrix(look.matrix, run.turn ?? 0);
        const floats = new DataView(file.heap.buffer, matrix, 24);
        // Widened along its own direction: the matrix's first column is the text's x axis on the page.
        [a * run.widen, b * run.widen, c, d, run.origin.x, run.origin.y].forEach((value, at) =>
          floats.setFloat32(at * 4, value, true),
        );
        p.FPDFPageObj_SetMatrix(object, matrix);
        const fill = colourOf(run.colour, look.fill);
        if (fill) p.FPDFPageObj_SetFillColor(object, ...faded(edit, fill));
        const stroke = look.stroke ? colourOf(run.colour, look.stroke) : null;
        if (stroke) p.FPDFPageObj_SetStrokeColor(object, ...faded(edit, stroke));
        p.FPDFTextObj_SetTextRenderMode(object, look.mode);
        put(edit, object);
      }
    for (const edit of edits)
      for (const rule of edit.rules) {
        const fill = colourOf(rule.colour, lookOf(edit, rule.look)?.fill ?? null) ?? BLACK;
        const [first, ...rest] = rule.corners;
        const path = p.FPDFPageObj_CreateNewPath(first.x, first.y);
        if (!path) continue;
        for (const corner of rest) p.FPDFPath_LineTo(path, corner.x, corner.y);
        p.FPDFPath_Close(path);
        p.FPDFPageObj_SetFillColor(path, ...faded(edit, fill));
        p.FPDFPath_SetDrawMode(path, FILL_WINDING, false);
        put(edit, path);
      }
    for (const object of removed) {
      if (!object || !p.FPDFPage_RemoveObject(page, object)) continue;
      p.FPDFPageObj_Destroy(object);
    }
  } finally {
    file.free(matrix);
  }
  return behind;
}

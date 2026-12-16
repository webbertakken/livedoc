// Text boxes typed in, drawn by the engine (docs/specs/035-pdf-documents/editing-text.md "Typing": reflow, drawn by
// the engine). Each edit is laid out against its fragments' own fonts, each character measured in the font of the
// fragment whose look it takes; a character a font has no glyph for is never handed to the reader (Missing glyphs)
// and is counted. A page drawn with edits has each edited box's fragments taken out of the reader's copy of the page
// and a text object a run of one look a line put in, in its fragment's font, size, colour and direction, as its format
// changes them ("Formatting"): sized and widened by its matrix, raised or lowered as a script, its colour filled, and
// its underline and strikethrough a filled band. Characters stand where the layout puts them: a run breaks where the
// reader's own advance would put a character elsewhere, so spaced characters are a text object each. The page's
// content is never regenerated, so closing the page drops every change: the stored file is never touched by drawing.
import { BoxLayout, type SetCharacter } from '../box-layout';
import { TextBoxShape } from '../text-box-shape';
import { BoxText } from '../box-text';
import {
  PDF_TEXT_RULE_EM,
  PDF_TEXT_STRIKE_EM,
  PDF_TEXT_UNDERLINE_EM,
  RunFormat,
  type RunSetting,
} from '../text-format';
import type { PagePoint, TextBoxEdit, TextBoxLaidOut } from '../engine-contract';
import { outOfFrame, type TextFragment } from '../text-fragment';
import { matrixOf } from './object-matrix';
import { readTextFragments } from './read-text-fragments';
import type { ReaderFile } from './reader-file';

// FPDF_PAGEOBJ_TEXT.
const OBJECT_TEXT = 1;
// How far a character may stand from where the pen of its run is before it starts a run of its own, in points.
const PEN_SLACK_PT = 1e-3;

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
};

/** An underline or a strikethrough: a band's four corners on the page, in a colour or its look's fill. */
export type DrawnRule = {
  readonly look: number;
  readonly corners: readonly [PagePoint, PagePoint, PagePoint, PagePoint];
  readonly colour?: string;
};

/** An edit as a page is drawn with it: the fragments it takes out, by object index, and the runs and rules it puts in. */
export type HeldTextEdit = {
  readonly remove: readonly number[];
  readonly runs: readonly DrawnRun[];
  readonly rules: readonly DrawnRule[];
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

const isSpace = (character: string) => /\s/.test(character);

/** What measuring a box's characters gives: how each is laid out, how far the reader itself moves past it. */
type Measured = {
  glyphs: SetCharacter[];
  /** Each character's advance as the reader draws it, its spacing left out. */
  drawn: number[];
  missing: boolean[];
};

/**
 * Each character's advance and size in its look's font as its format sets it; a character the font has no glyph for
 * moves nothing. `settings` is each character's setting, none where it is set as its fragment is.
 */
function measure(
  file: ReaderFile,
  page: number,
  text: string,
  looks: readonly number[],
  byAt: ReadonlyMap<number, TextFragment>,
  settings: readonly (RunSetting | undefined)[] = [],
): Measured | null {
  const { p } = file;
  const width = file.alloc(4);
  const matrix = file.alloc(24);
  const fonts = new Map<number, { font: number; own: number; scale: number } | null>();
  const known = new Map<string, number | null>();
  try {
    const fontOf = (look: number) => {
      if (!fonts.has(look)) {
        const object = p.FPDFPage_GetObject(page, look);
        const font =
          object && p.FPDFPageObj_GetType(object) === OBJECT_TEXT
            ? p.FPDFTextObj_GetFont(object)
            : 0;
        if (font && p.FPDFTextObj_GetFontSize(object, width)) {
          const own = file.runtime.getValue(width, 'float');
          const [a = 1, b = 0] = matrixOf(file, object, matrix) ?? [];
          fonts.set(look, { font, own, scale: Math.hypot(a, b) });
        } else fonts.set(look, null);
      }
      return fonts.get(look) ?? null;
    };
    const glyphs: SetCharacter[] = [];
    const drawn: number[] = [];
    const missing: boolean[] = [];
    for (let at = 0; at < text.length; at += 1) {
      const look = looks[at]!;
      const font = fontOf(look);
      if (!font) return null;
      const unit = text.charCodeAt(at);
      const key = `${look}:${unit}`;
      if (!known.has(key)) {
        const pair = unit >= 0xd800 && unit <= 0xdfff;
        // A glyph the font draws has a path; white space draws none and is measured as it is.
        const drawn =
          !pair && (isSpace(text[at]!) || p.FPDFFont_GetGlyphPath(font.font, unit, font.own) !== 0);
        known.set(
          key,
          drawn && p.FPDFFont_GetGlyphWidth(font.font, unit, font.own, width)
            ? file.runtime.getValue(width, 'float') * font.scale
            : null,
        );
      }
      const advance = known.get(key) ?? null;
      const own = byAt.get(look)!.size;
      const setting = settings[at];
      const shown =
        text[at] === '\n' || advance === null
          ? 0
          : setting
            ? advance * (setting.size / own) * setting.scale
            : advance;
      const spacing = shown > 0 && setting ? setting.spacing : 0;
      glyphs.push({ advance: shown + spacing, size: setting?.size ?? own });
      drawn.push(shown);
      missing.push(advance === null && text[at] !== '\n');
    }
    return { glyphs, drawn, missing };
  } finally {
    file.free(width);
    file.free(matrix);
  }
}

/** A box's characters as they are drawn: each one's look, format and setting, its fragment's own size. */
type Characters = {
  readonly text: string;
  readonly looks: readonly number[];
  readonly formats: readonly (RunFormat | undefined)[];
  readonly settings: readonly (RunSetting | undefined)[];
  readonly own: (look: number) => number;
};

/**
 * The runs a laid-out box is drawn as: a run breaks at another look or format, a missing glyph, or wherever the
 * reader's own advance would put the next character elsewhere (a stretched space, a spaced character).
 */
function runsOf(
  chars: Characters,
  missing: readonly boolean[],
  layout: BoxLayout,
  drawn: readonly number[],
): DrawnRun[] {
  const { text, looks, formats, settings } = chars;
  const runs: DrawnRun[] = [];
  for (const line of layout.lines) {
    let run: { at: number; text: string; x: number; pen: number } | null = null;
    const close = () => {
      if (run?.text.trim()) {
        const format = formats[run.at];
        const setting = settings[run.at];
        const own = chars.own(looks[run.at]!);
        runs.push({
          look: looks[run.at]!,
          text: run.text,
          origin: outOfFrame({ x: run.x, y: line.baseline + (setting?.rise ?? 0) }, layout.angle),
          grow: setting ? setting.size / own : 1,
          widen: setting?.scale ?? 1,
          ...(format?.colour ? { colour: format.colour } : {}),
        });
      }
      run = null;
    };
    for (let at = line.start; at < line.end; at += 1) {
      const character = text[at]!;
      const x = line.x[at - line.start]!;
      if (character === '\n' || missing[at]) {
        close();
        continue;
      }
      const joins =
        run !== null &&
        looks[run.at] === looks[at] &&
        RunFormat.same(formats[run.at], formats[at]) &&
        Math.abs(run.pen - x) <= PEN_SLACK_PT;
      if (!joins) {
        close();
        run = { at, text: '', x, pen: x };
      }
      run!.text += character;
      run!.pen = x + drawn[at]!;
    }
    close();
  }
  return runs;
}

/**
 * Each line's underlines and strikethroughs: a band over each stretch of characters carrying one, in one colour and
 * size, from its first character's left edge to its last visible one's right; spaces inside it underlined too.
 */
function rulesOf(
  chars: Characters,
  layout: BoxLayout,
  glyphs: readonly SetCharacter[],
): DrawnRule[] {
  const { text, looks, formats, settings } = chars;
  const rules: DrawnRule[] = [];
  const band = (
    look: number,
    colour: string | undefined,
    from: number,
    to: number,
    y: number,
    thick: number,
  ) => {
    const corners = [
      { x: from, y: y - thick / 2 },
      { x: to, y: y - thick / 2 },
      { x: to, y: y + thick / 2 },
      { x: from, y: y + thick / 2 },
    ].map((point) => outOfFrame(point, layout.angle)) as [
      PagePoint,
      PagePoint,
      PagePoint,
      PagePoint,
    ];
    rules.push(colour ? { look, corners, colour } : { look, corners });
  };
  for (const line of layout.lines)
    for (const [kind, offset] of [
      ['underline', -PDF_TEXT_UNDERLINE_EM],
      ['strike', PDF_TEXT_STRIKE_EM],
    ] as const) {
      let open: { at: number; last: number } | null = null;
      const close = () => {
        if (!open) return;
        const setting = settings[open.at];
        const size = setting?.size ?? glyphs[open.at]!.size;
        const from = line.x[open.at - line.start]!;
        const to = line.x[open.last - line.start]! + glyphs[open.last]!.advance;
        const y = line.baseline + (setting?.rise ?? 0) + offset * size;
        band(looks[open.at]!, formats[open.at]?.colour, from, to, y, PDF_TEXT_RULE_EM * size);
        open = null;
      };
      for (let at = line.start; at < line.end; at += 1) {
        const format = formats[at];
        const ruled = format?.[kind] === true && text[at] !== '\n';
        if (!ruled) {
          close();
          continue;
        }
        const same =
          open !== null &&
          looks[open.at] === looks[at] &&
          formats[open.at]?.colour === format.colour &&
          settings[open.at]?.size === settings[at]?.size &&
          settings[open.at]?.rise === settings[at]?.rise;
        if (!same) {
          close();
          open = { at, last: at };
        }
        // A space carries the band on only once a character follows it.
        if (!/\s/.test(text[at]!)) open!.last = at;
      }
      close();
    }
  return rules;
}

/**
 * An edit laid out against its page's own fonts, with what drawing it takes out and puts in; null where its page or
 * one of its fragments is no longer there.
 */
export function layTextEdit(
  file: ReaderFile,
  edit: TextBoxEdit,
): { laidOut: TextBoxLaidOut; held: HeldTextEdit } | null {
  const read = readTextFragments(file, edit.page);
  if (!read) return null;
  const byAt = new Map(read.fragments.map((fragment) => [fragment.at, fragment]));
  const lines = edit.lines.map((line) => line.map((at) => byAt.get(at)));
  const fragments = lines.flat();
  if (fragments.length === 0 || fragments.some((fragment) => !fragment)) return null;
  const known = lines as TextFragment[][];
  const inked = TextBoxShape.of(known, known[0]![0]!.angle);
  const text = BoxText.plain(edit.text);
  const looks = BoxText.looks(edit.text);
  if (looks.some((look) => !byAt.has(look))) return null;
  const formats = BoxText.formats(edit.text);
  const own = (look: number) => byAt.get(look)!.size;
  const settings = formats.map((format, at) =>
    format ? RunFormat.setting(format, own(looks[at]!)) : undefined,
  );
  const chars: Characters = { text, looks, formats, settings, own };
  return file.withPage(edit.page, (page) => {
    const measured = measure(file, page, text, looks, byAt, settings);
    if (!measured) return null;
    // A line's glyphs reach past their ink by their side bearings: the box is as wide as its widest line set as it was.
    const set = known.map((line) => {
      const last = line.at(-1)!;
      const own = measure(
        file,
        page,
        last.text,
        Array.from({ length: last.text.length }, () => last.at),
        byAt,
      );
      const advance = own?.glyphs.reduce((sum, glyph) => sum + glyph.advance, 0) ?? 0;
      return last.rect[0] + advance - inked.left;
    });
    const shape = { ...inked, width: Math.max(inked.width, ...set) };
    const layout = BoxLayout.lay(text, measured.glyphs, shape, edit.format);
    const missing = measured.missing.filter(Boolean).length;
    const sizes = Object.fromEntries(fragments.map((fragment) => [fragment!.at, fragment!.size]));
    return {
      laidOut: { shape, layout, missing, sizes },
      held: {
        remove: fragments.map((fragment) => fragment!.at),
        runs: runsOf(chars, measured.missing, layout, measured.drawn),
        rules: rulesOf(chars, layout, measured.glyphs),
      },
    };
  });
}

type Rgba = [number, number, number, number];
const BLACK: Rgba = [0, 0, 0, 255];
// FPDF_FILLMODE_WINDING.
const FILL_WINDING = 2;

/** A format's `#rrggbb` with the look's own opacity, or the look's own colour where the format sets none. */
function colourOf(colour: string | undefined, own: readonly number[] | null): Rgba | null {
  if (!colour) return own ? (own as Rgba) : null;
  const value = Number.parseInt(colour.slice(1), 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff, own?.[3] ?? 255];
}

function lookOf(file: ReaderFile, object: number, matrix: number): Look | null {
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

/**
 * The page loaded as `page` changed for drawing by the edits held for it: every new run put in first, so the fonts it
 * shares with the fragments it replaces stay held, then those fragments taken out. Nothing is written to the page's
 * content: closing the page drops it all.
 */
export function applyTextEdits(file: ReaderFile, index: number, page: number): void {
  const edits = file.textEdits.get(index);
  if (!edits || edits.length === 0) return;
  const { p } = file;
  const matrix = file.alloc(24);
  const looks = new Map<number, Look | null>();
  const lookAt = (at: number) => {
    if (!looks.has(at)) {
      const object = p.FPDFPage_GetObject(page, at);
      looks.set(
        at,
        object && p.FPDFPageObj_GetType(object) === OBJECT_TEXT
          ? lookOf(file, object, matrix)
          : null,
      );
    }
    return looks.get(at) ?? null;
  };
  try {
    for (const edit of edits) {
      for (const run of edit.runs) lookAt(run.look);
      for (const rule of edit.rules) lookAt(rule.look);
    }
    const removed = edits.flatMap((edit) =>
      edit.remove.map((at) => p.FPDFPage_GetObject(page, at)),
    );
    for (const edit of edits)
      for (const run of edit.runs) {
        const look = lookAt(run.look);
        if (!look) continue;
        const object = p.FPDFPageObj_CreateTextObj(file.doc, look.font, look.size * run.grow);
        if (!object) continue;
        const words = file.wide(run.text);
        p.FPDFText_SetText(object, words);
        file.free(words);
        const [a = 1, b = 0, c = 0, d = 1] = look.matrix;
        const floats = new DataView(file.heap.buffer, matrix, 24);
        // Widened along its own direction: the matrix's first column is the text's x axis on the page.
        [a * run.widen, b * run.widen, c, d, run.origin.x, run.origin.y].forEach((value, at) =>
          floats.setFloat32(at * 4, value, true),
        );
        p.FPDFPageObj_SetMatrix(object, matrix);
        const fill = colourOf(run.colour, look.fill);
        if (fill) p.FPDFPageObj_SetFillColor(object, ...fill);
        const stroke = look.stroke ? colourOf(run.colour, look.stroke) : null;
        if (stroke) p.FPDFPageObj_SetStrokeColor(object, ...stroke);
        p.FPDFTextObj_SetTextRenderMode(object, look.mode);
        p.FPDFPage_InsertObject(page, object);
      }
    for (const edit of edits)
      for (const rule of edit.rules) {
        const fill = colourOf(rule.colour, lookAt(rule.look)?.fill ?? null) ?? BLACK;
        const [first, ...rest] = rule.corners;
        const path = p.FPDFPageObj_CreateNewPath(first.x, first.y);
        if (!path) continue;
        for (const corner of rest) p.FPDFPath_LineTo(path, corner.x, corner.y);
        p.FPDFPath_Close(path);
        p.FPDFPageObj_SetFillColor(path, ...fill);
        p.FPDFPath_SetDrawMode(path, FILL_WINDING, false);
        p.FPDFPage_InsertObject(page, path);
      }
    for (const object of removed) {
      if (!object || !p.FPDFPage_RemoveObject(page, object)) continue;
      p.FPDFPageObj_Destroy(object);
    }
  } finally {
    file.free(matrix);
  }
}

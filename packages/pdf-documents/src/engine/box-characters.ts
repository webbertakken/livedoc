// Which font each character of a text box is drawn in (docs/specs/035-pdf-documents/editing-text.md "Missing glyphs"):
// its look's own font where that has a glyph for it, else the first face of the look's chain that holds it, else
// none, never handed to the reader. A look's chain is read from its font's name, weight and slant.
import {
  BoxFaces,
  FileFontNames,
  type BoxFaceChoice,
  type BoxFaceStep,
  type FaceStyle,
  type FileFontName,
} from '../box-faces';
import { drawsNothing } from '../box-layout';
import type { FontLock } from '../engine-contract';
import type { BoxFaceRack } from './box-face-rack';
import { matrixOf } from './object-matrix';
import type { ReaderFile } from './reader-file';
import { PDF_TEXT_FONT_NAME_MAX } from '../text-format';
import { nearestPageFace, type PageFont } from './page-fonts';

// FPDF_PAGEOBJ_TEXT.
const OBJECT_TEXT = 1;
// A font descriptor's flags (ISO 32000-2, 9.8.2): italic, and bold forced.
const FLAG_ITALIC = 1 << 6;
const FLAG_FORCE_BOLD = 1 << 18;
const BOLD_FROM = 600;
/** A base font name is read up to this many bytes; a longer one is a file's noise. */
const NAME_MAX_BYTES = 128;

/** A look's font: the reader's handle, its own size, the scale its matrix sets it at, and its name. */
export type LookFont = {
  readonly font: number;
  readonly own: number;
  readonly scale: number;
  readonly name: FileFontName;
};

/**
 * What a box's characters choose: each one's run's font and its weight and slant where set, the box's fallback family,
 * and the page's fonts.
 */
export type CharacterChoices = {
  readonly fonts: readonly (string | undefined)[];
  readonly styles?: readonly (Partial<FaceStyle> | undefined)[];
  readonly fallback?: string;
  /** The page's own fonts: a chosen family the page holds is drawn in its face. */
  readonly pageFonts?: readonly PageFont[];
};

/** How a character is drawn: in its look's font, in another look's font of the page, in a face of its chain, or not at all. */
export type CharacterFace =
  | { readonly kind: 'own' }
  | { readonly kind: 'file'; readonly look: number }
  | {
      readonly kind: 'face';
      readonly file: string;
      readonly step: BoxFaceStep;
      /** Why the file's font is never written with, where that set it here rather than a glyph it lacks. */
      readonly lock?: FontLock;
    }
  | { readonly kind: 'none' };

export type AnsweredCharacters = {
  readonly faces: readonly CharacterFace[];
  /** Face files to load before every character can be answered. */
  readonly wanted: ReadonlySet<string>;
};

const isSpace = (character: string) => /\s/.test(character);

/**
 * A character no font maps, so a font draws it with its .notdef: a subset answers every character it lacks with that
 * glyph, and its .notdef mostly has an outline (an empty box), so a missing glyph is known by that outline.
 */
const NOTDEF_PROBE = 0xffff;

/** The outline a font draws a character with, as its segments' kinds and points; null where it draws none. */
function outlineOf(file: ReaderFile, font: LookFont, unit: number): string | null {
  const { p } = file;
  const path = p.FPDFFont_GetGlyphPath(font.font, unit, font.own);
  if (!path) return null;
  const count = p.FPDFGlyphPath_CountGlyphSegments(path);
  if (count <= 0) return null;
  const point = file.alloc(8);
  try {
    const parts: string[] = [];
    for (let at = 0; at < count; at += 1) {
      const segment = p.FPDFGlyphPath_GetGlyphPathSegment(path, at);
      if (!segment || !p.FPDFPathSegment_GetPoint(segment, point, point + 4)) continue;
      const x = file.runtime.getValue(point, 'float');
      const y = file.runtime.getValue(point + 4, 'float');
      parts.push(`${p.FPDFPathSegment_GetType(segment)}:${x},${y}`);
    }
    return parts.join(' ');
  } finally {
    file.free(point);
  }
}

/** A file's font name as a notice may show it: printable, and short. */
export const shownFontName = (name: string): string =>
  name.replace(/[^\x20-\x7e]/g, '').slice(0, PDF_TEXT_FONT_NAME_MAX) || 'its font';

function nameOf(file: ReaderFile, font: number): FileFontName {
  const { p } = file;
  const length = Math.min(p.FPDFFont_GetBaseFontName(font, 0, 0), NAME_MAX_BYTES);
  let base = '';
  if (length > 1) {
    const at = file.alloc(length);
    try {
      p.FPDFFont_GetBaseFontName(font, at, length);
      base = String.fromCharCode(...file.heap.subarray(at, at + length - 1));
    } finally {
      file.free(at);
    }
  }
  const read = FileFontNames.read(base);
  // A font with no descriptor answers -1: no flag is set.
  const flags = Math.max(p.FPDFFont_GetFlags(font), 0);
  const angle = file.alloc(4);
  let slanted = false;
  try {
    slanted = p.FPDFFont_GetItalicAngle(font, angle) && file.runtime.getValue(angle, 'i32') !== 0;
  } finally {
    file.free(angle);
  }
  return {
    family: read.family,
    bold: read.bold || p.FPDFFont_GetWeight(font) >= BOLD_FROM || (flags & FLAG_FORCE_BOLD) !== 0,
    italic: read.italic || slanted || (flags & FLAG_ITALIC) !== 0,
  };
}

/** A reader of each look's font on the loaded `page`, each read once; null for a look that is no text. */
export function lookFonts(file: ReaderFile, page: number): (look: number) => LookFont | null {
  const { p } = file;
  const fonts = new Map<number, LookFont | null>();
  return (look) => {
    if (!fonts.has(look)) {
      const size = file.alloc(4);
      const matrix = file.alloc(24);
      try {
        const object = p.FPDFPage_GetObject(page, look);
        const font =
          object && p.FPDFPageObj_GetType(object) === OBJECT_TEXT
            ? p.FPDFTextObj_GetFont(object)
            : 0;
        if (font && p.FPDFTextObj_GetFontSize(object, size)) {
          const own = file.runtime.getValue(size, 'float');
          const [a = 1, b = 0] = matrixOf(file, object, matrix) ?? [];
          const name = nameOf(file, font);
          fonts.set(look, {
            font,
            own,
            scale: Math.hypot(a, b),
            name,
          });
        } else fonts.set(look, null);
      } finally {
        file.free(size);
        file.free(matrix);
      }
    }
    return fonts.get(look) ?? null;
  };
}

/**
 * Each character's face: its look's own where that draws it (white space always), else the first face of its chain
 * that holds it; with no rack, none. A character of a run in a chosen family, or set in a weight or slant its family
 * holds a face of other than its look's, is never its look's own, but a line break: the page's face of that family
 * nearest the run's weight and slant draws it where the page holds the face, or the family is chosen and served in
 * none, else the family's served face (its stand-in's) heads its chain. Null where a look is no text.
 */
export function answerCharacters(
  file: ReaderFile,
  fontOf: (look: number) => LookFont | null,
  text: string,
  looks: readonly number[],
  rack: BoxFaceRack | null,
  choices: CharacterChoices = { fonts: [] },
): AnsweredCharacters | null {
  const { p } = file;
  const width = file.alloc(4);
  const owns = new Map<string, boolean>();
  const chains = new Map<string, readonly BoxFaceStep[]>();
  const faces: CharacterFace[] = [];
  const wanted = new Set<string>();
  /** Whether the font of look `at` draws the character `index` of the text; a line break is always drawn. */
  const notdefs = new Map<number, string | null>();
  /** The outline the font of look `at` draws a character it has no glyph for with: its .notdef's, or none. */
  const notdefOf = (at: number, font: LookFont) => {
    if (!notdefs.has(at)) notdefs.set(at, outlineOf(file, font, NOTDEF_PROBE));
    return notdefs.get(at)!;
  };
  /** The fonts of the page never written with, by the reader's handle, and why. */
  const locked = new Map(
    (choices.pageFonts ?? []).flatMap(({ faces: each }) =>
      each.flatMap(({ look, lock }) => (lock ? [[fontOf(look)?.font, lock] as const] : [])),
    ),
  );
  const lockOf = (at: number) => locked.get(fontOf(at)?.font) ?? null;
  const holds = (at: number, index: number) => {
    const font = fontOf(at);
    const unit = text.charCodeAt(index);
    const key = `${at}:${unit}`;
    if (!owns.has(key)) {
      const pair = unit >= 0xd800 && unit <= 0xdfff;
      // A glyph the font draws has an outline of its own, never its .notdef's; white space draws none and is measured
      // as it is.
      const drawn = () => {
        const outline = outlineOf(file, font!, unit);
        return outline !== null && outline !== notdefOf(at, font!);
      };
      owns.set(
        key,
        drawsNothing(text[index]) ||
          (!!font &&
            !locked.has(font.font) &&
            !pair &&
            (isSpace(text[index]!) || drawn()) &&
            p.FPDFFont_GetGlyphWidth(font.font, unit, font.own, width)),
      );
    }
    return owns.get(key)!;
  };
  /** The face of a chain that holds `unit`: the look's own, or a page family's in the look's weight and slant. */
  const inFaces = (
    key: string,
    name: FileFontName,
    choice: BoxFaceChoice,
    unit: number,
    lock: FontLock | null,
  ) => {
    let steps = chains.get(key);
    if (!steps) {
      steps = BoxFaces.chain(name, choice);
      chains.set(key, steps);
    }
    const answer = rack ? rack.answer(steps, unit) : null;
    if (answer && 'wanted' in answer) wanted.add(answer.wanted);
    faces.push(
      answer && 'file' in answer
        ? { kind: 'face', ...answer, ...(lock ? { lock } : {}) }
        : { kind: 'none' },
    );
  };
  const { fallback } = choices;
  // A locked face holds no weight or slant Bold and Italic may take.
  const heldFamilies = (choices.pageFonts ?? []).map(({ family, faces: each }) => ({
    family,
    faces: each.filter(({ lock }) => !lock).map(({ name }) => name),
  }));
  try {
    for (let at = 0; at < text.length; at += 1) {
      const look = looks[at]!;
      const font = fontOf(look);
      if (!font) return null;
      const unit = text.charCodeAt(at);
      const broken = drawsNothing(text[at]);
      const chosen = broken ? undefined : choices.fonts[at];
      const set = broken ? undefined : choices.styles?.[at];
      const style = {
        bold: set?.bold ?? font.name.bold,
        italic: set?.italic ?? font.name.italic,
      };
      const restyled = style.bold !== font.name.bold || style.italic !== font.name.italic;
      const named = chosen ?? shownFontName(font.name.family);
      const held = chosen || restyled ? BoxFaces.held(named, style, heldFamilies) : null;
      const family = choices.pageFonts?.find(
        (each) => each.family.toLowerCase() === named.toLowerCase(),
      );
      const styleKey = `${+style.bold}${+style.italic}`;
      if (!chosen && !held) {
        if (holds(look, at)) faces.push({ kind: 'own' });
        else inFaces(`${look}:`, font.name, { fallback }, unit, lockOf(look));
      } else if (family && held !== 'served') {
        const editable = family.faces.filter((each) => !each.lock);
        const face = nearestPageFace(
          editable.length > 0 ? { ...family, faces: editable } : family,
          style.bold,
          style.italic,
        );
        if (holds(face.look, at)) faces.push({ kind: 'file', look: face.look });
        else {
          const name = { ...style, family: face.name.family };
          const key = `${look}:page:${named}:${styleKey}`;
          inFaces(key, name, { fallback }, unit, lockOf(face.look));
        }
      } else {
        const name = { ...font.name, ...style };
        const key = `${look}:${named}:${styleKey}`;
        inFaces(key, name, { font: named, fallback }, unit, null);
      }
    }
    return { faces, wanted };
  } finally {
    file.free(width);
  }
}

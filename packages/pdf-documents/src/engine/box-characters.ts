// Which font each character of a text box is drawn in (docs/specs/035-pdf-documents/editing-text.md "Missing glyphs"):
// its look's own font where that has a glyph for it, else the first face of the look's chain that holds it, else
// none, never handed to the reader. A look's chain is read from its font's name, weight and slant.
import {
  BoxFaces,
  FileFontNames,
  type BoxFaceChoice,
  type BoxFaceStep,
  type FileFontName,
} from '../box-faces';
import type { BoxFaceRack } from './box-face-rack';
import { matrixOf } from './object-matrix';
import type { ReaderFile } from './reader-file';

// FPDF_PAGEOBJ_TEXT.
const OBJECT_TEXT = 1;
// A font descriptor's flags (ISO 32000-2, 9.8.2): italic, and bold forced.
const FLAG_ITALIC = 1 << 6;
const FLAG_FORCE_BOLD = 1 << 18;
const BOLD_FROM = 600;
/** A base font name is read up to this many bytes; a longer one is a file's noise. */
const NAME_MAX_BYTES = 128;
/** The longest name of a file's font a notice shows. */
const NAME_SHOWN_MAX = 64;

/** A look's font: the reader's handle, its own size, the scale its matrix sets it at, and its chain. */
export type LookFont = {
  readonly font: number;
  readonly own: number;
  readonly scale: number;
  readonly name: FileFontName;
  readonly steps: readonly BoxFaceStep[];
};

/** What a box's characters choose of their chains: each one's run's font, and the box's fallback family. */
export type CharacterChoices = {
  readonly fonts: readonly (string | undefined)[];
  readonly fallback?: string;
};

/** How a character is drawn: in its look's font, in a face of its chain, or not at all. */
export type CharacterFace =
  | { readonly kind: 'own' }
  | { readonly kind: 'face'; readonly file: string; readonly step: BoxFaceStep }
  | { readonly kind: 'none' };

export type AnsweredCharacters = {
  readonly faces: readonly CharacterFace[];
  /** Face files to load before every character can be answered. */
  readonly wanted: ReadonlySet<string>;
};

const isSpace = (character: string) => /\s/.test(character);

/** A file's font name as a notice may show it: printable, and short. */
export const shownFontName = (name: string): string =>
  name.replace(/[^\x20-\x7e]/g, '').slice(0, NAME_SHOWN_MAX) || 'its font';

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
            steps: BoxFaces.chain(name),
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
 * that holds it; with no rack, none. A character of a run in a chosen font is never its look's own, but a line break.
 * Null where a look is no text.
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
  /** The face of the look's chain, as the character's run chooses it, that holds `unit`. */
  const inFaces = (look: number, font: LookFont, unit: number, chosen: string | undefined) => {
    const choice: BoxFaceChoice = { font: chosen, fallback: choices.fallback };
    const key = `${look}:${chosen ?? ''}`;
    let steps = chosen || choices.fallback ? chains.get(key) : font.steps;
    if (!steps) {
      steps = BoxFaces.chain(font.name, choice);
      chains.set(key, steps);
    }
    const answer = rack ? rack.answer(steps, unit) : null;
    if (answer && 'wanted' in answer) wanted.add(answer.wanted);
    faces.push(answer && 'file' in answer ? { kind: 'face', ...answer } : { kind: 'none' });
  };
  try {
    for (let at = 0; at < text.length; at += 1) {
      const look = looks[at]!;
      const font = fontOf(look);
      if (!font) return null;
      const unit = text.charCodeAt(at);
      const chosen = choices.fonts[at];
      if (chosen && text[at] !== '\n') {
        inFaces(look, font, unit, chosen);
        continue;
      }
      const key = `${look}:${unit}`;
      if (!owns.has(key)) {
        const pair = unit >= 0xd800 && unit <= 0xdfff;
        // A glyph the font draws has a path; white space draws none and is measured as it is.
        owns.set(
          key,
          text[at] === '\n' ||
            (!pair &&
              (isSpace(text[at]!) || p.FPDFFont_GetGlyphPath(font.font, unit, font.own) !== 0) &&
              p.FPDFFont_GetGlyphWidth(font.font, unit, font.own, width)),
        );
      }
      if (owns.get(key)) {
        faces.push({ kind: 'own' });
        continue;
      }
      inFaces(look, font, unit, undefined);
    }
    return { faces, wanted };
  } finally {
    file.free(width);
  }
}

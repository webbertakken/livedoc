// A page's own fonts, as the Font control lists them (docs/specs/035-pdf-documents/editing-text.md "Formatting": Font):
// each family once, as a notice names it, with its faces (a look that is set in each) and how many glyphs its fullest
// face holds, read from the program the file embeds; a font the file does not embed holds no count. Each face says
// why it is never written with, if it is ("Missing glyphs"): its licence flags forbid editing, or it is a Type 3 font,
// which the reader says is embedded yet holds no program. Read once a page while the file is open: a page
// is laid out on each change, and its own text does not change while it is.
import { fontGlyphCount } from '../font-glyph-count';
import { fontEditable } from '../font-licence';
import type { FileFontName } from '../box-faces';
import type { FontLock } from '../engine-contract';
import { shownFontName, type LookFont } from './box-characters';
import type { ReaderFile } from './reader-file';

// FPDF_PAGEOBJ_TEXT.
const OBJECT_TEXT = 1;
/** (default) The largest font program read for its count, in bytes: a whole CJK face is a few tens of megabytes. */
export const FONT_PROGRAM_MAX_BYTES = 32 * 1024 * 1024;

/**
 * A face of a page's family: a look set in it, its name as a family, a weight and a slant, and why it is never written
 * with, or null.
 */
export type PageFontFace = {
  readonly look: number;
  readonly name: FileFontName;
  readonly lock: FontLock | null;
};

/** A family of a page's own fonts: as a notice names it, its faces, and its fullest face's glyphs where embedded. */
export type PageFont = {
  readonly family: string;
  readonly faces: readonly PageFontFace[];
  readonly glyphs: number | null;
};

/** What a font's embedded program says: its glyphs (null where unread) and why it is never written with, or null. */
type ProgramRead = { readonly glyphs: number | null; readonly lock: FontLock | null };

const UNREAD: ProgramRead = { glyphs: null, lock: null };
const DRAWINGS: ProgramRead = { glyphs: null, lock: 'drawings' };

/** A font's embedded program read: not embedded, too large or unread, it holds no count and allows editing. */
function programOf(file: ReaderFile, font: number): ProgramRead {
  const { p } = file;
  if (p.FPDFFont_GetIsEmbedded(font) !== 1) return UNREAD;
  const length = file.alloc(4);
  try {
    if (!p.FPDFFont_GetFontData(font, 0, 0, length)) return UNREAD;
    const size = file.runtime.getValue(length, 'i32');
    // Embedded with no program: a Type 3 font, its glyphs content streams of the file's own.
    if (size === 0) return DRAWINGS;
    if (size < 0 || size > FONT_PROGRAM_MAX_BYTES) return UNREAD;
    const at = file.alloc(size);
    try {
      if (!p.FPDFFont_GetFontData(font, at, size, length)) return UNREAD;
      const program = file.heap.slice(at, at + size);
      return { glyphs: fontGlyphCount(program), lock: fontEditable(program) ? null : 'licence' };
    } finally {
      file.free(at);
    }
  } finally {
    file.free(length);
  }
}

/** The loaded `page`'s own fonts (`index` its page index), each family once, in the order the page first sets them. */
export function pageFonts(
  file: ReaderFile,
  index: number,
  page: number,
  fontOf: (look: number) => LookFont | null,
): readonly PageFont[] {
  const held = file.pageFonts.get(index);
  if (held) return held;
  const { p } = file;
  const seen = new Set<number>();
  const families = new Map<string, { faces: PageFontFace[]; glyphs: number | null }>();
  const count = p.FPDFPage_CountObjects(page);
  for (let look = 0; look < count; look += 1) {
    const object = p.FPDFPage_GetObject(page, look);
    if (!object || p.FPDFPageObj_GetType(object) !== OBJECT_TEXT) continue;
    const font = fontOf(look);
    if (!font || seen.has(font.font)) continue;
    seen.add(font.font);
    const family = shownFontName(font.name.family);
    const { glyphs, lock } = programOf(file, font.font);
    const face = { look, name: font.name, lock };
    const known = families.get(family);
    if (!known) {
      families.set(family, { faces: [face], glyphs });
      continue;
    }
    known.faces.push(face);
    if (glyphs !== null) known.glyphs = Math.max(known.glyphs ?? 0, glyphs);
  }
  const fonts = [...families].map(([family, { faces, glyphs }]) => ({ family, faces, glyphs }));
  file.pageFonts.set(index, fonts);
  return fonts;
}

/** A page family's face nearest a weight and slant: both alike, then the weight, then the slant, then the first. */
export function nearestPageFace(font: PageFont, bold: boolean, italic: boolean): PageFontFace {
  const score = ({ name }: PageFontFace) =>
    (name.bold === bold ? 2 : 0) + (name.italic === italic ? 1 : 0);
  return font.faces.reduce((best, face) => (score(face) > score(best) ? face : best));
}

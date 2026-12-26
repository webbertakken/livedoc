// A font as far as where its glyphs are drawn asks (ISO 32000-1, 9.2.4 and 9.6.5): how far each code moves the pen, and
// for a Type 3 font the content each code draws, which may be anything a page may draw.
import { PdfArray, PdfDict, PdfName, PdfNumber, PdfStream, type PDF } from '@libpdf/core';
import type { PageMatrix } from '../engine-contract';
import type { Box } from '../mark';
import { IDENTITY } from './object-matrix';
import { resolved } from './page-content';
import { numbersOf } from './scale-annotations';

/** Glyph space to text space, for every font but a Type 3 one. */
const GLYPH_UNIT = 0.001;

export const isType3 = (font: PdfDict): boolean => font.getName('Subtype')?.value === 'Type3';

/** A Type 3 font's own matrix, glyph space to text space. */
function glyphMatrix(pdf: PDF, font: PdfDict): PageMatrix {
  const own = numbersOf(pdf, font.get('FontMatrix'));
  return own?.length === 6 ? (own as unknown as PageMatrix) : IDENTITY;
}

/** The names a Type 3 font gives its codes. */
export function glyphNames(pdf: PDF, font: PdfDict): ReadonlyMap<number, string> {
  const encoding = resolved(pdf, font.get('Encoding'));
  const differences =
    encoding instanceof PdfDict ? resolved(pdf, encoding.get('Differences')) : undefined;
  const names = new Map<number, string>();
  if (!(differences instanceof PdfArray)) return names;
  let code = 0;
  for (const entry of differences) {
    const each = resolved(pdf, entry);
    if (each instanceof PdfNumber) code = each.value;
    else if (each instanceof PdfName) names.set(code++, each.value);
  }
  return names;
}

/** The glyphs a Type 3 font draws, by name. */
export function glyphsOf(pdf: PDF, font: PdfDict): PdfDict | null {
  const glyphs = resolved(pdf, font.get('CharProcs'));
  return glyphs instanceof PdfDict ? glyphs : null;
}

/** The box a font says its glyphs stay within, in glyph space; null where it says none. */
function fontBox(pdf: PDF, font: PdfDict): Box | null {
  const box = numbersOf(pdf, font.get('FontBBox'));
  if (box?.length !== 4 || box[0] === box[2] || box[1] === box[3]) return null;
  return box as unknown as Box;
}

/** What a font says of its glyphs, read once. */
export type FontRead = {
  /** How far a code moves the pen, in text space at size 1; null where the font does not say. */
  readonly advance: (code: number) => number | null;
  /** The content a code draws, for a Type 3 font; null for any other. */
  readonly glyph: ((code: number) => PdfStream | null) | null;
  readonly matrix: PageMatrix;
  readonly box: Box | null;
};

export function readFont(pdf: PDF, font: PdfDict): FontRead {
  const drawsContent = isType3(font);
  const widths = numbersOf(pdf, font.get('Widths'));
  const first = resolved(pdf, font.get('FirstChar'));
  const from = first instanceof PdfNumber ? first.value : null;
  const matrix = drawsContent ? glyphMatrix(pdf, font) : IDENTITY;
  const unit = drawsContent ? matrix[0] : GLYPH_UNIT;
  const names = drawsContent ? glyphNames(pdf, font) : null;
  const glyphs = drawsContent ? glyphsOf(pdf, font) : null;
  return {
    advance: (code) => {
      const width = widths && from !== null ? widths[code - from] : undefined;
      return width === undefined ? null : width * unit;
    },
    glyph:
      names &&
      ((code) => {
        const name = names.get(code);
        const glyph = name === undefined ? undefined : resolved(pdf, glyphs?.get(name));
        return glyph instanceof PdfStream ? glyph : null;
      }),
    matrix,
    box: fontBox(pdf, font),
  };
}

/** Whether a font's glyphs are the file's own drawing, not those of a font every reader has; so for one unread. */
export function drawsOwnGlyphs(pdf: PDF, font: PdfDict | null): boolean {
  const descriptor = resolved(pdf, font?.get('FontDescriptor'));
  if (!font || isType3(font) || font.has('DescendantFonts')) return true;
  return (
    descriptor instanceof PdfDict &&
    ['FontFile', 'FontFile2', 'FontFile3'].some((key) => descriptor.has(key))
  );
}

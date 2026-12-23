// The colours a page's objects are drawn in (docs/specs/035-pdf-documents/editing-text.md "Guards"): each object's as
// the reader holds the page, in the order it draws them, so a page as it is to be written is held against it as it was
// written. The reader writes no colour of a space it does not know (a spot, calibrated or Lab colour), which it draws
// all the same.
import { PDF_EDIT_GUARD_CHANNEL_DELTA } from '../edit-guard';
import type { ReaderFile } from './reader-file';

// FPDF_PAGEOBJ_TEXT and FPDF_PAGEOBJ_PATH: what is drawn in a colour of its own.
const OBJECT_TEXT = 1;
const OBJECT_PATH = 2;
// Text rendering modes that fill and those that draw an outline (ISO 32000-2, 9.3.6).
const TEXT_FILLS: ReadonlySet<number> = new Set([0, 2, 4, 6]);
const TEXT_STROKES: ReadonlySet<number> = new Set([1, 2, 5, 6]);
/** An object's channels as drawn, its inside's then its outline's; none for what is drawn in neither. */
export type ObjectColours = readonly number[];

/** What is filled and what is outlined of an object. */
function drawnOf(file: ReaderFile, object: number, at: number): readonly [boolean, boolean] {
  const { p } = file;
  const type = p.FPDFPageObj_GetType(object);
  if (type === OBJECT_TEXT) {
    const mode = p.FPDFTextObj_GetTextRenderMode(object);
    return [TEXT_FILLS.has(mode), TEXT_STROKES.has(mode)];
  }
  if (type !== OBJECT_PATH || !p.FPDFPath_GetDrawMode(object, at, at + 4)) return [false, false];
  return [file.runtime.getValue(at, 'i32') !== 0, file.runtime.getValue(at + 4, 'i32') !== 0];
}

/** Each object's colours on the loaded `page`, in the order it draws them. */
export function objectColours(file: ReaderFile, page: number): ObjectColours[] {
  const { p } = file;
  const at = file.alloc(16);
  try {
    return Array.from({ length: Math.max(0, p.FPDFPage_CountObjects(page)) }, (_, index) => {
      const object = p.FPDFPage_GetObject(page, index);
      const [filled, outlined] = drawnOf(file, object, at);
      const read = (get: typeof p.FPDFPageObj_GetFillColor): number[] =>
        get(object, at, at + 4, at + 8, at + 12)
          ? [0, 4, 8, 12].map((offset) => file.runtime.getValue(at + offset, 'i32') >>> 0)
          : [];
      return [
        ...(filled ? read(p.FPDFPageObj_GetFillColor) : []),
        ...(outlined ? read(p.FPDFPageObj_GetStrokeColor) : []),
      ];
    });
  } finally {
    file.free(at);
  }
}

/**
 * Whether every object is drawn in the colours it was, as near as the guard's pictures ask; so where the page now holds
 * more objects or fewer, which its picture tells.
 */
export const sameColours = (
  before: readonly ObjectColours[],
  after: readonly ObjectColours[],
): boolean =>
  before.length !== after.length ||
  before.every((colours, index) =>
    colours.every(
      (channel, at) =>
        Math.abs(channel - (after[index]![at] ?? -1)) <= PDF_EDIT_GUARD_CHANNEL_DELTA,
    ),
  );

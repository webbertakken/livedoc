// Where a page's picture changed (docs/specs/035-pdf-documents/reading-surface.md "The pages": a tile is redrawn alone
// when a change touches it). Each time a page's whole-page picture is drawn again at the same size, it is compared with
// the one before, cell by cell of a grid of PDF_PICTURE_CELLS a side laid over the page as it shows; each cell that
// differs counts one more change. A tile's name carries the changes of the cells under it, so a change draws again
// only the tiles it touched, whatever made it: typed text, an object moved, a header set. Pure.
import type { PageBitmap } from '@livedoc/pdf-documents';
import type { PdfPageShare } from './pdf-tiles';

/** (default) Cells a side of a page's grid: 1,024 cells, each under a tile at any zoom a tile is drawn at. */
export const PDF_PICTURE_CELLS = 32;

/** A picture as compared: its size, its turn, and one hash a cell. */
export type PdfPicturePrint = {
  readonly width: number;
  readonly height: number;
  readonly turns: number;
  readonly cells: Uint32Array;
};

/** How many times each cell of a page has changed since it was first drawn; none at first. */
export type PdfPictureChanges = { readonly counts: Uint32Array };

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

const NONE: PdfPictureChanges = { counts: new Uint32Array(PDF_PICTURE_CELLS * PDF_PICTURE_CELLS) };

/** The cell a column or row of `size` pixels falls in, for each. */
function cellOf(size: number): Uint32Array {
  const cells = new Uint32Array(size);
  for (let at = 0; at < size; at += 1) cells[at] = Math.floor((at * PDF_PICTURE_CELLS) / size);
  return cells;
}

export const PdfPictureChanges = {
  none: NONE,

  /** A picture's hash a cell: every pixel counted, so a change of one pixel is a change of its cell. */
  print: (
    bitmap: Pick<PageBitmap, 'width' | 'height' | 'rgba'>,
    turns: number,
  ): PdfPicturePrint => {
    const { width, height, rgba } = bitmap;
    const cells = new Uint32Array(PDF_PICTURE_CELLS * PDF_PICTURE_CELLS).fill(FNV_OFFSET);
    // Read four bytes at a time; pixels not on a four-byte boundary are copied onto one first.
    const aligned = rgba.byteOffset % 4 === 0 ? rgba : rgba.slice();
    const pixels = new Uint32Array(aligned.buffer, aligned.byteOffset, width * height);
    const columns = cellOf(width);
    const rows = cellOf(height);
    for (let y = 0; y < height; y += 1) {
      const row = rows[y]! * PDF_PICTURE_CELLS;
      const from = y * width;
      for (let x = 0; x < width; x += 1) {
        const cell = row + columns[x]!;
        cells[cell] = Math.imul(cells[cell]! ^ pixels[from + x]!, FNV_PRIME) >>> 0;
      }
    }
    return { width, height, turns, cells };
  },

  /**
   * The cells that differ between a page's picture and the one before it; null where the two cannot be compared (no
   * picture before, another size or turn), which counts no change: a new size draws new tiles anyway.
   */
  differing: (before: PdfPicturePrint | null, after: PdfPicturePrint): number[] | null => {
    if (
      !before ||
      before.width !== after.width ||
      before.height !== after.height ||
      before.turns !== after.turns
    )
      return null;
    const differ: number[] = [];
    for (let cell = 0; cell < after.cells.length; cell += 1)
      if (before.cells[cell] !== after.cells[cell]) differ.push(cell);
    return differ;
  },

  /** `changes` with each of `cells` changed once more; the same where none did. */
  counted: (changes: PdfPictureChanges, cells: readonly number[]): PdfPictureChanges => {
    if (cells.length === 0) return changes;
    const counts = Uint32Array.from(changes.counts);
    for (const cell of cells) counts[cell] = counts[cell]! + 1;
    return { counts };
  },

  /** The changes of every cell a share of the page touches: what a tile there has seen. */
  under: (changes: PdfPictureChanges, share: PdfPageShare): number => {
    const first = (at: number) => Math.max(0, Math.floor(at * PDF_PICTURE_CELLS));
    const last = (at: number) =>
      Math.min(PDF_PICTURE_CELLS - 1, Math.ceil(at * PDF_PICTURE_CELLS) - 1);
    let sum = 0;
    for (let row = first(share.top); row <= last(share.top + share.height); row += 1)
      for (let column = first(share.left); column <= last(share.left + share.width); column += 1)
        sum += changes.counts[row * PDF_PICTURE_CELLS + column]!;
    return sum;
  },
} as const;

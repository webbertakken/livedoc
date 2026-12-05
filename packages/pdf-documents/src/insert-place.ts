// Where an Insert text stands (docs/specs/035-pdf-documents/marks.md "Making a mark": Insert text, Replace text): the
// caret place nearest a press, as the text caret would stand, or the end of a selection struck; its glyph a square
// half the height of the character beside the place, its point at the place on the line's foot; and its text, the
// word before the place (the word after it at a line's start), or the text struck. On a page the file turns, the text
// reads upright as the page reads, so the place is reckoned so and the glyph stands at the page's turn (marks.md "On a
// page the file turns"). Pure: it reads a `PageText`.
import type { PagePoint } from './engine-contract';
import { PDF_MARK_TEXT_MAX_CHARS } from './limits';
import type { Box, Quad } from './mark';
import { PageReading } from './page-reading';
import { PageText } from './page-text';
import { TextRange } from './text-range';

/** An Insert text's box, upright, its turn where it stands at its page's, and the text its thread's label quotes. */
export type InsertPlacing = { readonly rect: Box; readonly text: string; readonly turn?: number };

/**
 * The page as it reads for a place reckoned from the page's own text: read from the page and placed back on it, so
 * only the page's turn tells; the page's box is any.
 */
const readingOf = (turn: number): PageReading => PageReading.of([0, 0, 0, 0], turn);

/**
 * The glyph's box as the page reads: half `height` square, its top middle (the caret's point) at `x` on the line's
 * foot; placed on the page standing at its turn.
 */
function placed(
  reading: PageReading,
  x: number,
  foot: number,
  height: number,
  text: string,
): InsertPlacing | null {
  if (!(height > 0)) return null;
  const half = height / 4;
  return {
    ...PageReading.placed(reading, [x - half, foot - height / 2, x + half, foot]),
    text: text.slice(0, PDF_MARK_TEXT_MAX_CHARS),
  };
}

const LAST_WORD = /(\S+)\s*$/u;
const FIRST_WORD = /^\s*(\S+)/u;

export const InsertPlace = {
  /** The Insert text a press places on a page the file turns `turn`, or null where it has no drawn character. */
  at: (page: PageText, point: PagePoint, turn = 0): InsertPlacing | null => {
    const nearest = TextRange.nearest(page, point);
    const caret = TextRange.caretAt(page, point);
    if (nearest === null || caret === null) return null;
    const box = PageText.boxAt(page, nearest)!;
    const [start, end] = TextRange.line(page, nearest);
    const word =
      LAST_WORD.exec(page.text.slice(start, caret))?.[1] ??
      FIRST_WORD.exec(page.text.slice(caret, end))?.[1] ??
      '';
    const reading = readingOf(turn);
    const [left, bottom, right, top] = PageReading.boxAsRead(reading, [
      box.left,
      box.bottom,
      box.right,
      box.top,
    ]);
    return placed(reading, caret === nearest ? left : right, bottom, top - bottom, word);
  },

  /**
   * The Insert text of a Replace text on a page the file turns `turn`: at the last quad's lower right as the page
   * reads, the text struck its text.
   */
  after: (quads: readonly Quad[], text: string, turn = 0): InsertPlacing | null => {
    const last = quads.at(-1);
    if (!last) return null;
    const reading = readingOf(turn);
    const read = [0, 2, 4, 6].map((at) =>
      PageReading.fromPage(reading, { x: last[at]!, y: last[at + 1]! }),
    );
    const [, upperRight, , lowerRight] = read as [PagePoint, PagePoint, PagePoint, PagePoint];
    return placed(reading, lowerRight.x, lowerRight.y, upperRight.y - lowerRight.y, text);
  },
} as const;

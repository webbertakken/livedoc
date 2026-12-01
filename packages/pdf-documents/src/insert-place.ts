// Where an Insert text stands (docs/specs/035-pdf-documents/marks.md "Making a mark": Insert text, Replace text): the
// caret place nearest a press, as the text caret would stand, or the end of a selection struck; its glyph a square
// half the height of the character beside the place, its point at the place on the line's foot; and its text, the
// word before the place (the word after it at a line's start), or the text struck. Pure: it reads a `PageText`.
import type { PagePoint } from './engine-contract';
import { PDF_MARK_TEXT_MAX_CHARS } from './limits';
import type { Box, Quad } from './mark';
import { PageText } from './page-text';
import { TextRange } from './text-range';

/** An Insert text's box and the text its thread's label quotes. */
export type InsertPlacing = { readonly rect: Box; readonly text: string };

/** The glyph's box: half `height` square, its top middle (the caret's point) at `x` on the line's foot. */
function placed(x: number, foot: number, height: number, text: string): InsertPlacing | null {
  if (!(height > 0)) return null;
  const half = height / 4;
  return {
    rect: [x - half, foot - height / 2, x + half, foot],
    text: text.slice(0, PDF_MARK_TEXT_MAX_CHARS),
  };
}

const LAST_WORD = /(\S+)\s*$/u;
const FIRST_WORD = /^\s*(\S+)/u;

export const InsertPlace = {
  /** The Insert text a press places, or null where the page has no drawn character. */
  at: (page: PageText, point: PagePoint): InsertPlacing | null => {
    const nearest = TextRange.nearest(page, point);
    const caret = TextRange.caretAt(page, point);
    if (nearest === null || caret === null) return null;
    const box = PageText.boxAt(page, nearest)!;
    const [start, end] = TextRange.line(page, nearest);
    const word =
      LAST_WORD.exec(page.text.slice(start, caret))?.[1] ??
      FIRST_WORD.exec(page.text.slice(caret, end))?.[1] ??
      '';
    const x = caret === nearest ? box.left : box.right;
    return placed(x, box.bottom, box.top - box.bottom, word);
  },

  /** The Insert text of a Replace text: at the last quad's lower right, the text struck its text. */
  after: (quads: readonly Quad[], text: string): InsertPlacing | null => {
    const last = quads.at(-1);
    if (!last) return null;
    const [, , , top, , , right, bottom] = last;
    return placed(right, bottom, top - bottom, text);
  },
} as const;

// Where Compare's differences sit (docs/specs/035-pdf-documents/document-tools.md "The compare view", "The report"):
// the row each is in, the tints of one side of a row, and each tint's quads in page space. The view draws them over
// its pages and the report over its sheets, so both tint the same places.
import {
  TextRange,
  type CompareBox,
  type CompareDifference,
  type ComparedPages,
  type PageText,
  type Quad,
  type TextSpan,
} from '@livedoc/pdf-documents';

/**
 * A tint on a page: its words' place in the page's text, or a picture's or mark's box; and whether it is the difference
 * stepped to.
 */
export type CompareTint =
  | { readonly span: TextSpan; readonly current: boolean }
  | { readonly box: CompareBox; readonly current: boolean };

/** How far a picture's or mark's outline stands out from its box, in points: clear of what it outlines. */
export const COMPARE_OUTSET = 3;

/** A box as a quad, `COMPARE_OUTSET` out from it: upper left, upper right, lower left, lower right. */
export const outsetQuad = ([left, bottom, right, top]: CompareBox): Quad => [
  left - COMPARE_OUTSET,
  top + COMPARE_OUTSET,
  right + COMPARE_OUTSET,
  top + COMPARE_OUTSET,
  left - COMPARE_OUTSET,
  bottom - COMPARE_OUTSET,
  right + COMPARE_OUTSET,
  bottom - COMPARE_OUTSET,
];

/** A tint's quads in page space: a box's one, a span's one a line; none for a span on a page with no text read. */
export const tintQuads = (tint: CompareTint, text: PageText | null): readonly Quad[] =>
  'box' in tint ? [outsetQuad(tint.box)] : text ? TextRange.quads(text, [tint.span]) : [];

/** The row a difference sits in: its right page's, or a removed page's own; as text only, its words' page's. */
export function rowOf(
  rows: readonly ComparedPages[],
  difference: CompareDifference,
  textOnly: boolean,
): number {
  if (textOnly && 'left' in difference && 'right' in difference)
    return difference.kind === 'deleted' ? difference.left : difference.right;
  return rows.findIndex((row) =>
    difference.kind === 'removed'
      ? row.kind === 'removed' && row.left === difference.left
      : row.kind !== 'removed' && row.right === difference.right,
  );
}

/** The tints of one side of a row: each difference's words or box on that side, the one stepped to marked. */
export function tintsOf(
  differences: readonly CompareDifference[],
  side: 'left' | 'right',
  page: number,
  current: CompareDifference | null,
): CompareTint[] {
  return differences.flatMap((difference): CompareTint[] => {
    if (!('left' in difference) || !('right' in difference)) return [];
    if ((side === 'left' ? difference.left : difference.right) !== page) return [];
    const now = difference === current;
    if (
      difference.kind === 'replaced' ||
      difference.kind === 'inserted' ||
      difference.kind === 'deleted'
    ) {
      const span = side === 'left' ? difference.leftSpan : difference.rightSpan;
      return span ? [{ span, current: now }] : [];
    }
    const box =
      side === 'left'
        ? 'leftBox' in difference
          ? difference.leftBox
          : null
        : 'rightBox' in difference
          ? difference.rightBox
          : null;
    return box ? [{ box, current: now }] : [];
  });
}

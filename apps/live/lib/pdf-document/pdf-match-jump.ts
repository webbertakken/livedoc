// Going to a match found on a page (docs/specs/035-pdf-documents/reading-surface.md "Find"; redaction-and-protection.md
// "Finding text to redact"): its page in view, the match two of its lines below the view's top.
import type { PageInfo, PageTurns, PdfEngine, Quad } from '@livedoc/pdf-documents';
import { placeOnPage } from './pdf-link';
import { PdfView } from './pdf-view';
import type { PdfSpot } from './usePdfView';

export type PdfMatchJump = {
  readonly engine: Pick<PdfEngine, 'pageMatrix'> | null;
  readonly pages: readonly PageInfo[];
  readonly turns: PageTurns;
  /** Goes to a place on a page, keeping where the view was (usePdfViewHistory.ts). */
  readonly jump: (index: number, at?: PdfSpot) => void;
};

/** Goes to the match of `quads` on the page at `index`; to the page alone where its place cannot be reckoned. */
export function jumpToMatch(
  { engine, pages, turns, jump }: PdfMatchJump,
  index: number,
  quads: readonly Quad[],
): void {
  const page = pages[index];
  const first = quads[0];
  if (!engine || !page || !first) return jump(index);
  // Two of the match's lines above it: the match sits two lines below the view's top.
  const lines = Math.abs(first[1] - first[5]);
  void engine.pageMatrix(index, turns).then((matrix) => {
    const y = first[1] + 2 * lines;
    jump(
      index,
      matrix ? placeOnPage(matrix, PdfView.sizeTurned(page, turns), { x: null, y }) : undefined,
    );
  });
}

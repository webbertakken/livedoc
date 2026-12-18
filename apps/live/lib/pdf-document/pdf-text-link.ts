// Linking text (docs/specs/035-pdf-documents/objects.md "Links": Linking text): the lines a selection holds, in a text
// box or on the page, and their rectangles on the page as the file has it, one link a line.
import {
  AddedLink,
  BoxText,
  type ObjectBounds,
  type PageInfo,
  type PageMatrix,
  type PdfEngine,
  type Quad,
} from '@livedoc/pdf-documents';
import type { PdfTextCaretAt } from './pdf-text-caret-store';
import { selectionPolygons } from './pdf-text-caret';
import { pageBoxOf } from './pdf-typed';

/** Text selected to link: its page's index and its lines, a quad each in page space. */
export type PdfTextToLink = { readonly page: number; readonly quads: readonly Quad[] };

// Page space carried into itself: the selection's polygons as the file places them.
const PAGE_SPACE: PageMatrix = [1, 0, 0, 1, 0, 0];

/** The selection in the caret's text box, a quad a line; null with only a caret. `words` are the box's as typed. */
export function pdfBoxSelected(at: PdfTextCaretAt, words: BoxText): PdfTextToLink | null {
  if (at.start === at.end) return null;
  const polygons = selectionPolygons(PAGE_SPACE, at.laid, BoxText.plain(words), at.start, at.end);
  const quads = polygons.flatMap((points): Quad[] => {
    const [a, b, c, d] = points;
    return a && b && c && d ? [[a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y]] : [];
  });
  return quads.length > 0 ? { page: at.page, quads } : null;
}

/** The lines' rectangles on page `index`, held on its box; none where the page or its matrix is not there. */
export async function pdfTextLinkLines(
  engine: Pick<PdfEngine, 'pageMatrix'>,
  page: Pick<PageInfo, 'width' | 'height'> | undefined,
  index: number,
  quads: readonly Quad[],
): Promise<ObjectBounds[]> {
  const matrix = page ? await engine.pageMatrix(index) : null;
  return page && matrix ? AddedLink.lines(quads, pageBoxOf(matrix, page)) : [];
}

// A text box added with the Text box tool (docs/specs/035-pdf-documents/editing-text.md "Boxes as objects": The Text
// box tool, A new box's look): a drag on a page sets its left side and its width, its first line's top where the drag
// starts, at least PDF_TEXT_BOX_MIN_WIDTH_PT wide; a press that never moved makes one PDF_TEXT_BOX_NEW_WIDTH_PT wide.
// It is upright on the page, at PDF_TEXT_BOX_NEW_SIZE_PT, in the person's Default font. Pure geometry: view space in,
// page space out.
import {
  PageView,
  PDF_TEXT_ASCENT_EM,
  PDF_TEXT_BOX_MIN_WIDTH_PT,
  PDF_TEXT_BOX_NEW_SIZE_PT,
  PDF_TEXT_BOX_NEW_WIDTH_PT,
  type AddedTextBoxLook,
  type PageMatrix,
  type PagePoint,
} from '@livedoc/pdf-documents';

/**
 * The look of a box added by a drag from `from` to `to` in view space, `dragged` once it moved past the slop; null
 * where the page cannot be reached from the view.
 */
export function addedLookOf(
  matrix: PageMatrix,
  from: PagePoint,
  to: PagePoint,
  dragged: boolean,
  font: string,
): AddedTextBoxLook | null {
  const start = PageView.toPage(matrix, from);
  const end = PageView.toPage(matrix, to);
  if (!start || !end) return null;
  const size = PDF_TEXT_BOX_NEW_SIZE_PT;
  const left = dragged ? Math.min(start.x, end.x) : start.x;
  const width = dragged
    ? Math.max(PDF_TEXT_BOX_MIN_WIDTH_PT, Math.abs(end.x - start.x))
    : PDF_TEXT_BOX_NEW_WIDTH_PT;
  // The drag starts at the first line's top: its baseline an ascent below.
  return { at: { x: left, y: start.y - PDF_TEXT_ASCENT_EM * size }, width, size, font };
}

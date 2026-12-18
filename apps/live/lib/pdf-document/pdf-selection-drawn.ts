// The person's text selection as the pages draw it (docs/specs/035-pdf-documents/reading-surface.md "The pages":
// Selecting text; editing-text.md "Typing"): its lines' boxes in the window, read from the polygons the pages' overlay
// or the caret's text box draws it with, for what is placed beside it.
import type { Box } from '@/lib/office/popup-place';

// The page's selection, polygons in a group; a text box's, each polygon marked.
const SELECTION_DRAWN = '[data-pdf-text-selection] polygon, polygon[data-pdf-text-selection]';

/** The boxes of the selection's lines in the window; none where nothing selected is drawn. */
export const pdfSelectionRects = (pages: ParentNode): DOMRect[] =>
  [...pages.querySelectorAll(SELECTION_DRAWN)].map((polygon) =>
    polygon.getBoundingClientRect(),
  );

/** The box around the selection drawn, where a popup opens beside it; null where nothing selected is drawn. */
export function pdfSelectionBox(pages: ParentNode): Box | null {
  const rects = pdfSelectionRects(pages);
  if (rects.length === 0) return null;
  return {
    left: Math.min(...rects.map((rect) => rect.left)),
    top: Math.min(...rects.map((rect) => rect.top)),
    bottom: Math.max(...rects.map((rect) => rect.bottom)),
  };
}

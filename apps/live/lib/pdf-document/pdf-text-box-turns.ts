// Format > Rotate on the text box holding the caret (docs/specs/035-pdf-documents/editing-text.md "Boxes as objects"):
// Clockwise and Counterclockwise turn it a quarter about its middle as read, as they turn a mark; the rotate handle's
// keyboard and single-pointer equal. The caret's field is focused again after, so typing goes on.
import { BoxPlace } from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { TURN_ITEMS } from './pdf-mark-turns';
import type { PdfTextCaretAt } from './pdf-text-caret-store';
import { placeTextBox } from './pdf-text-box-place';
import { type PdfTextEdits } from './usePdfTextEdits';
import { textEditKey } from './pdf-text-edit-changes';

/** A quarter turn's degrees, anticlockwise. */
const QUARTER = 90;

export function textBoxTurns(
  edits: Pick<PdfTextEdits, 'texts' | 'formats' | 'restyle' | 'settle'>,
  at: PdfTextCaretAt,
  refocus: () => void,
): OfficeActions {
  const format = edits.formats.get(textEditKey(at.page, at.box));
  return Object.fromEntries(
    Object.entries(TURN_ITEMS).map(([item, way]) => [
      item,
      {
        run: () => {
          const to = at.laid.shape.angle + (way === 'clockwise' ? -QUARTER : QUARTER);
          placeTextBox(
            edits,
            at.page,
            at.box,
            BoxPlace.turnedTo(format, at.box.angle, to),
            'rotated',
          );
          refocus();
        },
      },
    ]),
  );
}

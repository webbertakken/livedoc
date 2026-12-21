'use client';

// The names over the text boxes others type in (docs/specs/035-pdf-documents/editing-text.md "Together"): each
// person's name over the box they hold, for PDF_PRESENCE_FRESH_MS after the hold starts and while the pointer is over
// the box, as a held mark's. The outline is the page's boxes' own; presses fall through to it.
import {
  PDF_TEXT_BOX_GAP_PT,
  TextBoxes,
  type PageMatrix,
  type TextBox,
} from '@livedoc/pdf-documents';
import type { PdfTextBoxTaker } from '@/lib/pdf-document/pdf-text-box-taken';
import { textBoxId } from '@/lib/pdf-document/pdf-text-edit-changes';
import { PeerBox } from './PdfPeerHolds';

/** The box round a text box's outline, in page space. */
function boundsOf(box: TextBox): readonly [number, number, number, number] {
  const corners = TextBoxes.outline(box, PDF_TEXT_BOX_GAP_PT);
  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

export function PdfTextBoxTakers({
  boxes,
  taken,
  hovered,
  matrix,
  width,
  height,
}: {
  // The page's boxes as they are outlined now.
  boxes: readonly TextBox[];
  // Who holds each box held, by name; and the held box under the pointer.
  taken: ReadonlyMap<string, PdfTextBoxTaker>;
  hovered: string | null;
  matrix: PageMatrix;
  width: number;
  height: number;
}) {
  if (taken.size === 0) return null;
  return boxes.flatMap((box) => {
    const first = textBoxId(box);
    const taker = taken.get(first);
    if (!taker) return [];
    return [
      <PeerBox
        key={`${taker.id} ${first}`}
        kind="typing"
        held={first}
        person={taker}
        color={taker.color}
        bounds={boundsOf(box)}
        outlined={false}
        hover={hovered === first}
        {...{ matrix, width, height }}
      />,
    ];
  });
}

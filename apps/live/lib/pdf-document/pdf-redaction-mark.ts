// Making a redaction mark (docs/specs/035-pdf-documents/redaction-and-protection.md "Marking", "A redaction mark"): the
// text a selection or a drag covers, or the area a drag spans where it began on no text, as one redaction mark in its
// first look, in one change. Nothing is removed until the marks are applied.
import type * as Y from 'yjs';
import { standardColours } from '@livedoc/document';
import {
  Mark,
  PDF_SHAPE_MIN_PT,
  RedactionLook,
  type Box,
  type PageName,
  type PagePoint,
  type PdfLimitRefusal,
  type Quad,
} from '@livedoc/pdf-documents';
import { addMadeMark, type PdfStoredFile } from './pdf-mark-add';
import type { TextMarkLook } from './pdf-text-mark';

/** (default) A redaction mark's outline: the colour picker's strong Red for light paper, at full opacity. */
export const REDACTION_LOOK: TextMarkLook = {
  colour: standardColours('strong', 'light').find((colour) => colour.name === 'red')!.hex,
  opacity: 1,
};

/** How a redaction mark was made, its name in telemetry (`Pdf · Added · RedactionMark.<How>`). */
export type RedactionHow = 'Text' | 'Area';

/** What a redaction mark covers: its quads and the text it will remove. */
export type RedactionCovered = { readonly quads: readonly Quad[]; readonly text: string };

export type RedactionMade =
  { ok: true; mark: Mark } | { ok: false; reason: PdfLimitRefusal | 'nothing_covered' };

/** The area a drag from `from` to `to` spans; null where it is too small to be one, as a press. */
export function redactionArea(from: PagePoint, to: PagePoint): Box | null {
  if (Math.abs(to.x - from.x) < PDF_SHAPE_MIN_PT || Math.abs(to.y - from.y) < PDF_SHAPE_MIN_PT)
    return null;
  return [
    Math.min(from.x, to.x),
    Math.min(from.y, to.y),
    Math.max(from.x, to.x),
    Math.max(from.y, to.y),
  ];
}

/** An area as what a redaction mark covers, `text` the text under it. */
export const areaCovered = (area: Box, text: string): RedactionCovered => ({
  quads: [Mark.quadOf(area)],
  text,
});

/** One redaction mark over what is covered, in its tool's look, as one change. */
export function addRedaction(
  doc: Y.Doc,
  where: { page: PageName; stored: PdfStoredFile },
  covered: RedactionCovered,
  by: { author: string; authorKey?: string | null; now: number; id: string },
  look: TextMarkLook = REDACTION_LOOK,
): RedactionMade {
  const mark =
    covered.quads.length === 0
      ? null
      : Mark.redaction({
          id: by.id,
          page: where.page,
          quads: covered.quads,
          text: covered.text,
          ...look,
          ...RedactionLook.first(),
          author: by.author,
          ...Mark.keyed(by.authorKey),
          createdAt: by.now,
        });
  if (!mark) return { ok: false, reason: 'nothing_covered' };
  const refusal = addMadeMark(doc, where.stored, mark);
  return refusal ? { ok: false, reason: refusal } : { ok: true, mark };
}

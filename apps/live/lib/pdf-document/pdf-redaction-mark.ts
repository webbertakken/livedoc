// Making a redaction mark (docs/specs/035-pdf-documents/redaction-and-protection.md "Marking", "A redaction mark"): the
// text a selection or a drag covers, or the area a drag spans where it began on no text, as one redaction mark in its
// first look, in one change; or several at once (whole pages, results found), as one change. Nothing is removed until the marks
// are applied.
import type * as Y from 'yjs';
import { standardColours } from '@livedoc/document';
import {
  Mark,
  PageView,
  PdfLiveChanges,
  PDF_SHAPE_MIN_PT,
  RedactionLook,
  type Box,
  type PageMatrix,
  type PageName,
  type PagePoint,
  type PdfLimitRefusal,
  type Quad,
} from '@livedoc/pdf-documents';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';
import { addMadeMark, type PdfStoredFile } from './pdf-mark-add';
import type { TextMarkLook } from './pdf-text-mark';

/** (default) A redaction mark's outline: the colour picker's strong Red for light paper, at full opacity. */
export const REDACTION_LOOK: TextMarkLook = {
  colour: standardColours('strong', 'light').find((colour) => colour.name === 'red')!.hex,
  opacity: 1,
};

/** How a redaction mark was made, its name in telemetry (`Pdf · Added · RedactionMark.<How>`). */
export type RedactionHow = 'Text' | 'Area' | 'Page';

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

/**
 * The page as shown, its crop box, in the page's own space: the view's corners, `width` by `height` points, turned back
 * by `matrix`; null for a matrix that cannot be turned back.
 */
export function pageShown(matrix: PageMatrix, width: number, height: number): Box | null {
  const corners = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: 0, y: height },
    { x: width, y: height },
  ].map((corner) => PageView.toPage(matrix, corner));
  if (corners.some((corner) => corner === null)) return null;
  const xs = corners.map((corner) => corner!.x);
  const ys = corners.map((corner) => corner!.y);
  // `+ 0` makes a turned-back -0 a plain 0.
  return [Math.min(...xs) + 0, Math.min(...ys) + 0, Math.max(...xs) + 0, Math.max(...ys) + 0];
}

/** A redaction mark in its tool's look, made by `by`; null where it covers nothing. */
function redactionOf(
  page: PageName,
  covered: RedactionCovered,
  by: { author: string; authorKey?: string | null; now: number; id: string },
  look: TextMarkLook,
): Mark | null {
  return covered.quads.length === 0
    ? null
    : Mark.redaction({
        id: by.id,
        page,
        quads: covered.quads,
        text: covered.text,
        ...look,
        ...RedactionLook.first(),
        author: by.author,
        ...Mark.keyed(by.authorKey),
        createdAt: by.now,
      });
}

/** One redaction mark over what is covered, in its tool's look, as one change. */
export function addRedaction(
  doc: Y.Doc,
  where: { page: PageName; stored: PdfStoredFile },
  covered: RedactionCovered,
  by: { author: string; authorKey?: string | null; now: number; id: string },
  look: TextMarkLook = REDACTION_LOOK,
): RedactionMade {
  const mark = redactionOf(where.page, covered, by, look);
  if (!mark) return { ok: false, reason: 'nothing_covered' };
  const refusal = addMadeMark(doc, where.stored, mark);
  return refusal ? { ok: false, reason: refusal } : { ok: true, mark };
}

export type RedactionsMade =
  { ok: true; marks: readonly Mark[] } | { ok: false; reason: PdfLimitRefusal | 'nothing_covered' };

/**
 * A redaction mark over each of what is covered, on its page, as one change: refused whole where they would pass the
 * document's limit of marks, or where the file's certification forbids marks. `id` names each mark.
 */
export function addRedactions(
  doc: Y.Doc,
  stored: PdfStoredFile,
  pages: readonly { page: PageName; covered: RedactionCovered }[],
  by: { author: string; authorKey?: string | null; now: number; id: () => string },
  look: TextMarkLook = REDACTION_LOOK,
): RedactionsMade {
  const marks = pages.flatMap(({ page, covered }) => {
    const mark = redactionOf(page, covered, { ...by, id: by.id() }, look);
    return mark ? [mark] : [];
  });
  if (marks.length === 0) return { ok: false, reason: 'nothing_covered' };
  if (marks.length > PdfLiveChanges.marksRoom(doc))
    return { ok: false, reason: 'pdf_too_many_marks' };
  let refusal: PdfLimitRefusal | null = null;
  doc.transact(() => {
    for (const mark of marks) {
      refusal = addMadeMark(doc, stored, mark);
      if (refusal) return;
    }
  }, PDF_LOCAL_ORIGIN);
  return refusal ? { ok: false, reason: refusal } : { ok: true, marks };
}

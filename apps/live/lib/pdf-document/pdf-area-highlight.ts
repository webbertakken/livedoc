// An Area highlight (docs/specs/035-pdf-documents/marks.md "Kinds", "Making a mark"): the highlight's colour over the box
// a drag spans where there is no text to mark, as one change; and what a tool that marks areas hands the pages, Mark for
// redaction's too (redaction-and-protection.md "Marking").
import type * as Y from 'yjs';
import {
  Mark,
  PDF_SHAPE_MIN_PT,
  type Box,
  type MarkBy,
  type MarkWhere,
  type PagePoint,
  type PdfLimitRefusal,
  type TextMarkLook,
} from '@livedoc/pdf-documents';
import { addMadeMark } from './pdf-mark-add';

/** What marks an area with the tool in hand: a drag begun on no text, handed over once let go. */
export type PdfAreaMarking = {
  /** Whether an area may hold text; where not, a drag that meets text marks the text. */
  readonly overText: boolean;
  /** The colour an area is shown in as it is dragged; null for a dashed box. */
  readonly look: TextMarkLook | null;
  readonly mark: (index: number, area: Box, text: string) => void;
};

/** The area a drag from `from` to `to` spans; null where it is too small to be one, as a press. */
export function areaBetween(from: PagePoint, to: PagePoint): Box | null {
  if (Math.abs(to.x - from.x) < PDF_SHAPE_MIN_PT || Math.abs(to.y - from.y) < PDF_SHAPE_MIN_PT)
    return null;
  return [
    Math.min(from.x, to.x),
    Math.min(from.y, to.y),
    Math.max(from.x, to.x),
    Math.max(from.y, to.y),
  ];
}

export type AreaMade =
  { ok: true; mark: Mark } | { ok: false; reason: PdfLimitRefusal | 'no_area' };

/** An Area highlight over `area`, in `look`: one change, or why none was made. */
export function addAreaHighlight(
  doc: Y.Doc,
  where: MarkWhere,
  area: Box,
  by: MarkBy,
  look: TextMarkLook,
): AreaMade {
  const mark = Mark.area({
    id: by.id,
    page: where.page,
    rect: area,
    colour: look.colour,
    opacity: look.opacity,
    author: by.author,
    ...Mark.keyed(by.authorKey),
    createdAt: by.now,
  });
  if (!mark) return { ok: false, reason: 'no_area' };
  const refusal = addMadeMark(doc, where.stored, mark);
  return refusal ? { ok: false, reason: refusal } : { ok: true, mark };
}

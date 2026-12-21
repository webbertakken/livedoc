// Making a text mark (docs/specs/035-pdf-documents/marks.md "Making a mark"): the text between two points of a page,
// or a selection, as one mark of a kind in the live changes, one step of the person's undo (`MadeMarks.text`).
import type * as Y from 'yjs';
import {
  MadeMarks,
  TEXT_MARK_LOOKS,
  type MarkBy,
  type MarkWhere,
  type TextMarkKind,
  type TextMarkLook,
  type TextMarkMade,
  type TextSelection,
} from '@livedoc/pdf-documents';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';

/** Each kind's name in telemetry (marks.md "Telemetry and observability": `Mark.<Kind>`, `Tool.<Name>`). */
export const TEXT_MARK_NAMES = {
  highlight: 'Highlight',
  underline: 'Underline',
  strikeout: 'Strikethrough',
  squiggly: 'SquigglyUnderline',
} as const satisfies Readonly<Record<TextMarkKind, string>>;

export function addTextMark(
  doc: Y.Doc,
  kind: TextMarkKind,
  where: MarkWhere,
  selection: TextSelection | null,
  by: MarkBy,
  // The look the tool has now (pdf-mark-looks.ts); the kind's first look by default.
  look: TextMarkLook = TEXT_MARK_LOOKS[kind],
): TextMarkMade {
  return MadeMarks.text(doc, kind, where, selection, by, look, PDF_LOCAL_ORIGIN);
}

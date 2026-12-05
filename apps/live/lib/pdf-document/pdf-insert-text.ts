// Insert text and Replace text (docs/specs/035-pdf-documents/marks.md "Making a mark"): an Insert text where its tool
// was pressed, or a Strikethrough over a selection with an Insert text at its end, grouped, the insert the group's
// head; each made with its thread begun, the words to insert its first comment, in one change, one step of the
// person's undo. Their first look is the Strikethrough's, so a Replace text reads as one colour.
import type * as Y from 'yjs';
import type { BlobKey, OfficeComment } from '@livedoc/document';
import {
  InsertPlace,
  Mark,
  PdfLiveChanges,
  PdfThreads,
  type InsertPlacing,
  type PageName,
  type PdfLimitRefusal,
  type TextSelection,
} from '@livedoc/pdf-documents';
import { TEXT_MARK_LOOKS, type TextMarkMade } from './pdf-text-mark';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';

/** (default) An Insert text's first look: the Strikethrough's, the strong red at full opacity. */
export const INSERT_LOOK = TEXT_MARK_LOOKS.strikeout;

/** Where it goes: its page, the stored file, and how far the file turns the page (marks.md "On a page the file turns"). */
type Where = { page: PageName; stored: { blob: BlobKey; pages: number }; turn?: number };
type By = { author: string; authorKey: string | null; now: number; id: string };

/** The marks added, the first the thread's, and the thread begun on it, in one change; or why none was. */
function addWithThread(
  doc: Y.Doc,
  where: Where,
  marks: readonly Mark[],
  comment: OfficeComment,
): TextMarkMade {
  const head = marks.at(-1)!;
  let refusal: PdfLimitRefusal | null = null;
  doc.transact(() => {
    if (!PdfLiveChanges.stored(doc)) PdfLiveChanges.setStored(doc, where.stored, PDF_LOCAL_ORIGIN);
    const added: string[] = [];
    for (const mark of marks) {
      refusal ??= PdfLiveChanges.addMark(doc, mark, PDF_LOCAL_ORIGIN);
      if (!refusal) added.push(mark.id);
    }
    // A Replace text is whole or not at all: a Strikethrough whose insert was refused is taken back.
    if (refusal) for (const id of added) PdfLiveChanges.removeMark(doc, id, PDF_LOCAL_ORIGIN);
    else PdfThreads.begin(doc, head.id, comment, PDF_LOCAL_ORIGIN);
  }, PDF_LOCAL_ORIGIN);
  return refusal ? { ok: false, reason: refusal } : { ok: true, mark: head };
}

const insertOf = (where: Where, place: InsertPlacing, by: By, group?: string) =>
  Mark.insert({
    id: by.id,
    page: where.page,
    rect: place.rect,
    text: place.text,
    ...(place.turn ? { turn: place.turn } : {}),
    ...INSERT_LOOK,
    author: by.author,
    ...Mark.keyed(by.authorKey),
    ...(group ? { group } : {}),
    createdAt: by.now,
  });

/** The Insert text placed and its thread, or why neither was made. */
export function addInsertText(
  doc: Y.Doc,
  where: Where,
  place: InsertPlacing,
  by: By,
  comment: OfficeComment,
): TextMarkMade {
  const mark = insertOf(where, place, by);
  return mark ? addWithThread(doc, where, [mark], comment) : { ok: false, reason: 'no_text' };
}

/** The Replace text over a selection, its Strikethrough `by.strikeId`, its thread on its insert; or why none was. */
export function addReplaceText(
  doc: Y.Doc,
  where: Where,
  selection: TextSelection,
  by: By & { strikeId: string },
  comment: OfficeComment,
): TextMarkMade {
  const place = InsertPlace.after(selection.quads, selection.text, where.turn);
  const strike =
    selection.quads.length > 0
      ? Mark.ofText('strikeout', {
          id: by.strikeId,
          page: where.page,
          quads: selection.quads,
          text: selection.text,
          ...INSERT_LOOK,
          author: by.author,
          ...Mark.keyed(by.authorKey),
          group: by.id,
          createdAt: by.now,
        })
      : null;
  const insert = place && insertOf(where, place, by, by.id);
  return strike && insert
    ? addWithThread(doc, where, [strike, insert], comment)
    : { ok: false, reason: 'no_text' };
}

// What a PDF's comment threads put in the collaboration index (docs/specs/013-workspace/inbox.md §2.7, D708): a row per
// thread with a comment, labelled by what its mark is, and an action row per thread a comment assigns
// (comments.md "Notifications"). Pure, built from the live changes when the tab's push refreshes its digest. A row's
// label never names a page: the room does not read the stored file, which alone orders its pages. Authors stay adder
// keys here: the api turns them into the identities they were made from.
import { inboxQuote, officeCollabRows, type CollabIndexRows } from '@livedoc/document';
import { Mark } from './mark';
import type { PdfThread } from './threads';

/** What a Note's thread is called in a row. */
export const NOTE_LABEL = 'Note';

/** What a thread on any other mark, or on a mark gone or not LiveDoc's, is called in a row (inbox.md D231). */
export const POINT_LABEL = 'Comment';

/** A thread's row label: a stretch of text's words (an Insert text's its text), "Note" for a Note, else "Comment". */
export function pdfThreadLabel(mark: Mark | undefined): string {
  if (mark?.kind === 'note') return NOTE_LABEL;
  const quoted = mark && (Mark.isText(mark) || mark.kind === 'insert') ? inboxQuote(mark.text) : '';
  return quoted || POINT_LABEL;
}

/** The rows the threads make, by their marks (`marks`, by id); `teamId` the document's team, for the action rows. */
export function pdfCollabRows(
  threads: readonly PdfThread[],
  marks: ReadonlyMap<string, Mark>,
  teamId: string | null,
): CollabIndexRows {
  return officeCollabRows(
    threads.map((t) => ({
      id: t.mark,
      label: pdfThreadLabel(marks.get(t.mark)),
      resolved: t.resolved,
      comments: t.comments,
    })),
    teamId,
  );
}

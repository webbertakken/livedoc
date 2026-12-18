'use client';

// A PDF's thread drafts and the marks their sending makes (docs/specs/035-pdf-documents/comments.md "Anchors";
// marks.md "Making a mark"): the draft held until it is sent or dropped; the Note's and the Insert text's tools'
// presses opening theirs; and sending a draft that makes its mark, its thread begun with the words, one step of the
// person's undo: a highlight on the selected text, a Replace text over it, a Note or an Insert text where its tool
// was pressed. A draft on a mark already made begins its thread with usePdfThreads.
import { useCallback, useMemo, useState } from 'react';
import type { CommentMention, OfficeComment } from '@livedoc/document';
import {
  InsertPlace,
  type PageReading,
  type InsertPlacing,
  type Mark,
  type PagePoint,
  type TextSelection,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeCommenter } from '@/lib/office/review/office-commenter';
import { track } from '@/lib/telemetry';
import { addCommentedHighlight } from './pdf-comment';
import { addInsertText, addReplaceText } from './pdf-insert-text';
import { addNote } from './pdf-note';
import type { PdfPageTexts } from './pdf-page-texts';
import { NO_TEXT_TO_INSERT_COPY, TOO_MANY_MARKS_COPY } from './pdf-surface-copy';
import type { TextMarkMade } from './pdf-text-mark';
import type { PdfPageStamping } from './usePdfStampTool';
import type { PdfDocumentOpen } from './usePdfDocument';

/** A draft: the selected text Comment or Replace text took, on its page; a mark with no thread, its field focused or
 *  not; a Note to be placed where the Note tool was pressed, in its page's box; or an Insert text where its tool was
 *  pressed. Kept until it is sent or dropped. */
export type PdfThreadDraft =
  | { readonly page: number; readonly selection: TextSelection; readonly replace?: true }
  | { readonly mark: string; readonly focus: boolean }
  | { readonly page: number; readonly at: PagePoint; readonly reading: PageReading }
  | { readonly page: number; readonly insert: InsertPlacing };

/** The tools whose press opens a draft (marks.md "Making a mark"): which is in hand, taking the Note, and Select taken
 *  again once a placed draft ends. */
export type PdfPlacingTools = {
  readonly inHand: 'note' | 'insert' | null;
  readonly takeNote: () => void;
  readonly done: () => void;
};

type PdfReady = Extract<PdfDocumentOpen, { phase: 'ready' }>;
type Comment = OfficeComment;

/** A placed draft's kind, as its logs and telemetry name it. */
const placedKind = (draft: PdfThreadDraft): 'note' | 'insert' | 'replace' | null =>
  'at' in draft ? 'note' : 'insert' in draft ? 'insert' : 'replace' in draft ? 'replace' : null;

export function usePdfThreadDrafts({
  ready,
  commenter,
  marks,
  tools,
  texts,
  clearSelection,
  onProblem,
  onMade,
}: {
  ready: Pick<PdfReady, 'binding' | 'pages' | 'storedPages' | 'storedFile' | 'undo'> | null;
  commenter: OfficeCommenter | null;
  /** Every mark a draft may be on, by id: a draft on a mark gone is hidden. */
  marks: ReadonlyMap<string, Mark>;
  tools: PdfPlacingTools | null;
  /** The pages' text, where an Insert text's press finds its place. */
  texts: PdfPageTexts | null;
  clearSelection: () => void;
  onProblem: (problem: string | null) => void;
  /** A mark made with its thread begun, by its id, with what the first comment mentions and assigns. */
  onMade: (
    id: string,
    first: Comment,
    mentions: readonly CommentMention[],
    assignee?: CommentMention,
  ) => void;
}) {
  const [held, setDraft] = useState<PdfThreadDraft | null>(null);
  // Whether words were typed in the draft: a press elsewhere drops only an untyped mark's draft.
  const [typedIn, typed] = useState(false);
  // A mark's draft is hidden while its mark is gone, and nothing is sent (comments.md "Anchors").
  const draft = held && 'mark' in held && !marks.has(held.mark) ? null : held;
  const gone = held !== null && draft === null ? (held as { mark: string }).mark : null;

  const open = useCallback((next: PdfThreadDraft | null) => {
    setDraft(next);
    typed(false);
  }, []);

  // A placed draft ended, sent or not: Select in hand again.
  const endPlaced = useCallback(() => {
    open(null);
    tools?.done();
  }, [open, tools]);

  /** The Note's and the Insert text's tools' press on a page: their draft opened there; a press while one is open
   *  drops it. An Insert text goes between two characters: a page with no text says so. */
  const inHand = commenter !== null ? (tools?.inHand ?? null) : null;
  const placing = useMemo<PdfPageStamping | null>(() => {
    if (!inHand) return null;
    /** A draft opened, not a mark made: Enter's placing selects nothing (accessibility.md "Keyboard alone"). */
    const press = (index: number, at: PagePoint, reading: PageReading) => {
      if (held && ('at' in held || 'insert' in held)) {
        debugLog(`[pdf] typing-dropped kind=${placedKind(held)}`);
        return endPlaced();
      }
      if (inHand === 'note') {
        open({ page: index, at, reading });
        return debugLog(`[pdf] thread-draft-opened page=${index + 1} note`);
      }
      void texts?.read(index).then((text) => {
        const insert = text ? InsertPlace.at(text, at, reading.turn) : null;
        if (!insert) {
          debugLog(`[pdf] insert-refused reason=no_text page=${index + 1}`);
          onProblem(NO_TEXT_TO_INSERT_COPY);
          return endPlaced();
        }
        onProblem(null);
        open({ page: index, insert });
        debugLog(`[pdf] thread-draft-opened page=${index + 1} insert`);
      });
    };
    return {
      onStamp: (index, at, reading) => {
        press(index, at, reading);
        return Promise.resolve(null);
      },
    };
  }, [inHand, held, texts, open, endPlaced, onProblem]);

  /** Sends a draft that makes its mark: the mark made with its thread, one step of undo. */
  const send = useCallback(
    (
      sent: Exclude<PdfThreadDraft, { mark: string }>,
      first: Comment,
      mentions: readonly CommentMention[],
      assignee: CommentMention | undefined,
    ) => {
      const kind = placedKind(sent);
      if (kind === 'note' || kind === 'insert') endPlaced();
      else open(null);
      const page = ready?.pages[sent.page];
      if (!ready || !page || !commenter) return;
      const where = {
        page: page.name,
        stored: { blob: ready.storedFile, pages: ready.storedPages.length },
        turn: page.rotation,
      };
      const by = {
        author: commenter.name,
        authorKey: commenter.key,
        now: Date.now(),
        id: crypto.randomUUID(),
      };
      const made: TextMarkMade | ReturnType<typeof addNote> = ready.undo.step(
        { page: page.name },
        () => {
          const doc = ready.binding.doc;
          if ('at' in sent)
            return addNote(doc, { ...where, reading: sent.reading }, sent.at, by, first);
          if ('insert' in sent) return addInsertText(doc, where, sent.insert, by, first);
          if (sent.replace)
            return addReplaceText(
              doc,
              where,
              sent.selection,
              { ...by, strikeId: crypto.randomUUID() },
              first,
            );
          return addCommentedHighlight(doc, where, sent.selection, by, first);
        },
      );
      if ('selection' in sent) clearSelection();
      if (!made.ok) {
        debugLog(`[pdf] thread-refused reason=${made.reason}`);
        if (made.reason === 'pdf_too_many_marks') onProblem(TOO_MANY_MARKS_COPY);
        return;
      }
      onProblem(null);
      if (kind) {
        track(
          'Pdf',
          'Added',
          kind === 'note' ? 'Mark.Note' : kind === 'insert' ? 'Mark.Insert' : 'Mark.Replace',
        );
        debugLog(`[pdf] mark-added kind=${kind}`);
      }
      onMade(made.mark.id, first, mentions, assignee);
    },
    [ready, commenter, open, endPlaced, clearSelection, onProblem, onMade],
  );

  /** Cancel or Escape: the draft dropped; a placed one puts Select in hand again. */
  const cancel = useCallback(() => {
    const kind = held && placedKind(held);
    if (kind) debugLog(`[pdf] typing-dropped kind=${kind}`);
    if (kind === 'note' || kind === 'insert') endPlaced();
    else open(null);
  }, [held, open, endPlaced]);

  return { held, draft, gone, typedIn, typed, open, placing, send, cancel };
}

'use client';

// A PDF's comment threads in the surface (docs/specs/035-pdf-documents/comments.md "Anchors", "How a thread is kept",
// "Threads", "The comments panel"): the threads read from the live changes as anyone changes them; Comment on the
// selected text opening a draft, its sending making the highlight and the thread as one undo step; the selected
// thread, its replies, edits, deletions, resolving and reactions made beside the marks, never an undo step; and the
// comments panel's rows and filters. A session with no commenter reads the threads alone.
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { mentionsInText, sanitizeMentions, type CommentMention } from '@livedoc/document';
import {
  PDF_THREAD_MAX_COMMENTS,
  PdfThreads,
  type Mark,
  type Box,
  type PageInfo,
  type PagePoint,
  type PdfThread,
  type TextSelection,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { ReviewFilters } from '@/lib/office/review/comment-filters';
import { reactorNames } from '@/lib/office/review/comment-reactions';
import type { OfficeCommenter } from '@/lib/office/review/office-commenter';
import { sharedComment } from '@/lib/office/review/office-comments';
import { track } from '@/lib/telemetry';
import { TOO_MANY_MARKS_COPY } from './pdf-surface-copy';
import type { PdfChangeableStore } from './pdf-changeable-marks';
import { addCommentedHighlight, PDF_THREADS_ORIGIN } from './pdf-comment';
import { pdfCommentRows } from './pdf-comment-rows';
import { addNote } from './pdf-note';
import type { PdfPageStamping } from './usePdfStampTool';
import { INSERT_COMMENT } from './pdf-menus';
import type { PdfDocumentOpen } from './usePdfDocument';
import type { PdfTextSelected } from './usePdfTextSelection';

/** What is said when a thread holds the most comments it may (comments.md "Errors"). */
export const THREAD_FULL_COPY = 'This thread is full. Start a new comment.';

/** A draft: the selected text Comment took, on its page; a mark with no thread, its field focused or not; or a Note
 *  to be placed where the Note tool was pressed, in its page's box. Kept until it is sent or dropped. */
export type PdfThreadDraft =
  | { readonly page: number; readonly selection: TextSelection }
  | { readonly mark: string; readonly focus: boolean }
  | { readonly page: number; readonly at: PagePoint; readonly box: Box };

/** The Note tool, as the threads see it: whether it is in hand, taking it, and Select taken again once a Note's draft
 *  ends (marks.md "Making a mark"). */
export type PdfNoteTool = {
  readonly inHand: boolean;
  readonly take: () => void;
  readonly done: () => void;
};

const NO_THREADS: readonly PdfThread[] = [];
const neverChanges = () => () => {};
const NO_MARKS = new Map<never, never>();

type PdfReady = Extract<PdfDocumentOpen, { phase: 'ready' }>;

export function usePdfThreads({
  ready,
  commenter,
  marks,
  selectedText,
  clearSelection,
  chosen,
  showPage,
  onProblem,
  noteTool = null,
}: {
  ready: Pick<PdfReady, 'binding' | 'pages' | 'storedFile' | 'undo'> | null;
  /** Who comments in this session; none reads the threads alone (office-commenter.ts). */
  commenter: OfficeCommenter | null;
  /** Every mark a thread may be on, the file's own among them. */
  marks: PdfChangeableStore | null;
  /** The text selected on the pages: what Comment comments on. */
  selectedText: PdfTextSelected | null;
  clearSelection: () => void;
  /** The marks chosen: one with a thread shows its card. */
  chosen: readonly string[];
  /** Brings a page into view, by its index. */
  showPage: (index: number) => void;
  onProblem: (problem: string | null) => void;
  /** The Note tool: Comment with nothing selected takes it, and its press opens a Note's draft. */
  noteTool?: PdfNoteTool | null;
}) {
  const doc = ready?.binding.doc ?? null;
  const [threads, setThreads] = useState<readonly PdfThread[]>(NO_THREADS);
  const [picked, setPicked] = useState<string | null>(null);
  const [held, setDraft] = useState<PdfThreadDraft | null>(null);
  // Whether words were typed in the draft: a press elsewhere drops only an untyped mark's draft.
  const [typedIn, typed] = useState(false);
  const [filters, setFilters] = useState<ReviewFilters>(ReviewFilters.initial);

  // The threads, read again whenever any of them changes, by anyone.
  useEffect(() => {
    if (!doc) return undefined;
    const map = doc.getMap('threads');
    const read = () => setThreads(PdfThreads.read(doc));
    read();
    map.observeDeep(read);
    return () => map.unobserveDeep(read);
  }, [doc]);

  const byPage = useSyncExternalStore(
    marks?.subscribe ?? neverChanges,
    () => marks?.get() ?? NO_MARKS,
    () => NO_MARKS,
  );
  const markById = useMemo(() => {
    const out = new Map<string, Mark>();
    for (const { marks: onPage } of byPage.values())
      for (const mark of onPage) out.set(mark.id, mark);
    return out;
  }, [byPage]);
  const pages = ready?.pages;
  const pageIndex = useMemo(
    () => new Map((pages ?? []).map((page: PageInfo, at) => [page.name, at])),
    [pages],
  );
  // A mark's draft is hidden while its mark is gone, and nothing is sent (comments.md "Anchors").
  const draft = held && 'mark' in held && !markById.has(held.mark) ? null : held;
  const gone = held !== null && draft === null ? (held as { mark: string }).mark : null;
  useEffect(() => {
    if (gone) debugLog(`[pdf] thread-refused reason=mark_gone mark=${gone}`);
  }, [gone]);
  const openDraft = useCallback((next: PdfThreadDraft | null) => {
    setDraft(next);
    typed(false);
  }, []);
  const rows = useMemo(
    () => pdfCommentRows(threads, markById, (name) => (pageIndex.get(name) ?? -1) + 1 || null),
    [threads, markById, pageIndex],
  );

  // The thread shown: the one picked (sent, gone to), else the one chosen mark's; a resolved or gone one is let go.
  const open = (id: string | null) =>
    id !== null && threads.some((t) => t.mark === id && !t.resolved) ? id : null;
  const selected = open(picked) ?? (chosen.length === 1 ? open(chosen[0]!) : null);

  const comment = useCallback(
    (text: string, mentions: readonly CommentMention[], assignee?: CommentMention) => ({
      id: crypto.randomUUID(),
      text,
      at: Date.now(),
      author: { key: commenter!.key, name: commenter!.name, colour: commenter!.colour },
      ...(mentions.length ? { mentions } : {}),
      ...(assignee ? { assignee } : {}),
    }),
    [commenter],
  );

  // The one chosen mark Comment opens a draft on, where nothing is selected: one with no thread at all.
  const chosenBare =
    chosen.length === 1 && !threads.some((t) => t.mark === chosen[0]) ? chosen[0]! : null;

  const addComment = useCallback(() => {
    if (!commenter) return;
    if (selectedText) {
      setPicked(null);
      openDraft({
        page: selectedText.page,
        selection: { text: selectedText.text, quads: selectedText.quads },
      });
      debugLog(`[pdf] thread-draft-opened page=${selectedText.page + 1}`);
    } else if (chosenBare) {
      setPicked(null);
      openDraft({ mark: chosenBare, focus: true });
      debugLog(`[pdf] thread-draft-opened mark=${chosenBare}`);
    } else noteTool?.take();
  }, [commenter, selectedText, chosenBare, openDraft, noteTool]);

  // A Note's draft ended, sent or not: Select in hand again.
  const endNote = useCallback(() => {
    openDraft(null);
    noteTool?.done();
  }, [openDraft, noteTool]);

  /** The Note tool's press on a page: a Note's draft opened there; a press while one is open drops it. */
  const noteInHand = commenter !== null && noteTool?.inHand === true;
  const noting = useMemo<PdfPageStamping | null>(
    () =>
      noteInHand
        ? {
            onStamp: (index, at, box) => {
              if (held && 'at' in held) {
                debugLog('[pdf] typing-dropped kind=note');
                return endNote();
              }
              setPicked(null);
              openDraft({ page: index, at, box });
              debugLog(`[pdf] thread-draft-opened page=${index + 1} note`);
            },
          }
        : null,
    [noteInHand, held, endNote, openDraft],
  );

  /** A press with Select in hand, on a mark or on none: a mark's open thread shown, a draft opened on a mark with no
   *  thread for one who comments; a press on none drops a mark's draft nothing was typed in. */
  const press = useCallback(
    (mark: string | null) => {
      const thread = mark === null ? undefined : threads.find((t) => t.mark === mark);
      if (mark === null || thread?.resolved || (!thread && !commenter)) {
        if (held && 'mark' in held && !typedIn) openDraft(null);
        return;
      }
      if (thread) {
        if (!typedIn) openDraft(null);
        setPicked(mark);
        return;
      }
      if (held && 'mark' in held && held.mark === mark) return;
      setPicked(null);
      openDraft({ mark, focus: false });
      debugLog(`[pdf] thread-draft-opened mark=${mark}`);
    },
    [threads, commenter, held, typedIn, openDraft],
  );

  // A Note made where its tool was pressed, its thread begun with the words: one step of undo (marks.md "Making a
  // mark").
  const sendNote = useCallback(
    (
      draft: { readonly page: number; readonly at: PagePoint; readonly box: Box },
      first: ReturnType<typeof comment>,
      mentioned: number,
    ) => {
      const page = ready?.pages[draft.page];
      endNote();
      if (!ready || !page || !commenter) return;
      const id = crypto.randomUUID();
      const made = ready.undo.step({ page: page.name }, () =>
        addNote(
          ready.binding.doc,
          {
            page: page.name,
            stored: { blob: ready.storedFile, pages: ready.pages.length },
            box: draft.box,
          },
          draft.at,
          { author: commenter.name, authorKey: commenter.key, now: Date.now(), id },
          first,
        ),
      );
      if (!made.ok) {
        debugLog(`[pdf] thread-refused reason=${made.reason}`);
        if (made.reason === 'pdf_too_many_marks') onProblem(TOO_MANY_MARKS_COPY);
        return;
      }
      setPicked(id);
      onProblem(null);
      track('Pdf', 'Added', 'Mark.Note');
      track('Comment', 'Added', 'Pdf');
      debugLog('[pdf] mark-added kind=note');
      debugLog(`[pdf] thread-begun mark=${id} mentions=${mentioned}`);
    },
    [ready, commenter, endNote, onProblem],
  );

  const send = useCallback(
    (text: string, mentions: readonly CommentMention[] = [], assignee?: CommentMention) => {
      if (!ready || !draft || !commenter) return;
      if ('mark' in draft) {
        openDraft(null);
        if (
          !PdfThreads.begin(
            ready.binding.doc,
            draft.mark,
            comment(text, mentions, assignee),
            PDF_THREADS_ORIGIN,
          )
        )
          return debugLog(`[pdf] thread-refused reason=thread_exists mark=${draft.mark}`);
        setPicked(draft.mark);
        onProblem(null);
        track('Comment', 'Added', 'Pdf');
        return debugLog(`[pdf] thread-begun mark=${draft.mark} mentions=${mentions.length}`);
      }
      if ('at' in draft) return sendNote(draft, comment(text, mentions, assignee), mentions.length);
      const page = ready.pages[draft.page];
      if (!page) return;
      const id = crypto.randomUUID();
      const made = ready.undo.step({ page: page.name }, () =>
        addCommentedHighlight(
          ready.binding.doc,
          { page: page.name, stored: { blob: ready.storedFile, pages: ready.pages.length } },
          draft.selection,
          { author: commenter.name, authorKey: commenter.key, now: Date.now(), id },
          comment(text, mentions, assignee),
        ),
      );
      openDraft(null);
      clearSelection();
      if (!made.ok) {
        debugLog(`[pdf] thread-refused reason=${made.reason}`);
        if (made.reason === 'pdf_too_many_marks') onProblem(TOO_MANY_MARKS_COPY);
        return;
      }
      setPicked(id);
      onProblem(null);
      track('Comment', 'Added', 'Pdf');
      debugLog(`[pdf] thread-begun mark=${id} mentions=${mentions.length}`);
    },
    [ready, draft, commenter, comment, clearSelection, onProblem, openDraft, sendNote],
  );

  const cancel = useCallback(() => {
    if (!held || !('at' in held)) return openDraft(null);
    debugLog('[pdf] typing-dropped kind=note');
    endNote();
  }, [held, openDraft, endNote]);

  const reply = useCallback(
    (
      mark: string,
      text: string,
      mentions: readonly CommentMention[] = [],
      assignee?: CommentMention,
    ) => {
      if (!doc || !commenter) return;
      const thread = threads.find((t) => t.mark === mark);
      if (thread && thread.comments.length >= PDF_THREAD_MAX_COMMENTS) {
        debugLog('[pdf] thread-refused reason=thread_full');
        return onProblem(THREAD_FULL_COPY);
      }
      if (!PdfThreads.reply(doc, mark, comment(text, mentions, assignee), PDF_THREADS_ORIGIN))
        return;
      track('Comment', 'Added', 'Pdf');
      debugLog(`[pdf] thread-replied mark=${mark} mentions=${mentions.length}`);
    },
    [doc, commenter, threads, comment, onProblem],
  );

  const edit = useCallback(
    (mark: string, commentId: string, text: string) => {
      if (!doc || !commenter) return;
      // An edit keeps the mentions whose handle is still in its text, and adds none.
      const held = threads
        .find((t) => t.mark === mark)
        ?.comments.find((c) => c.id === commentId)?.mentions;
      const kept = held ? mentionsInText(text, sanitizeMentions(held) ?? []) : undefined;
      const done = PdfThreads.edit(
        doc,
        mark,
        commentId,
        { text, at: Date.now(), ...(kept ? { mentions: kept } : {}) },
        PDF_THREADS_ORIGIN,
      );
      debugLog(`[pdf] comment-edited mark=${mark} done=${done}`);
    },
    [doc, commenter, threads],
  );

  const remove = useCallback(
    (mark: string, commentId: string) => {
      if (!doc || !commenter) return;
      const done = PdfThreads.remove(doc, mark, commentId, PDF_THREADS_ORIGIN);
      if (done) track('Comment', 'Deleted', 'Pdf');
      debugLog(`[pdf] comment-deleted mark=${mark} done=${done}`);
    },
    [doc, commenter],
  );

  const resolve = useCallback(
    (mark: string, resolved: boolean) => {
      if (!doc || !commenter) return;
      if (!PdfThreads.resolve(doc, mark, resolved, PDF_THREADS_ORIGIN)) return;
      if (resolved) setPicked((was) => (was === mark ? null : was));
      track('Comment', resolved ? 'Resolved' : 'Unresolved', 'Pdf');
      debugLog(`[pdf] thread-resolved mark=${mark} resolved=${resolved}`);
    },
    [doc, commenter],
  );

  const react = useCallback(
    (mark: string, commentId: string, emoji: string, on: boolean) => {
      if (!doc || !commenter) return;
      const done = PdfThreads.react(
        doc,
        mark,
        commentId,
        { emoji, key: commenter.key, on },
        PDF_THREADS_ORIGIN,
      );
      if (done && on) track('Comment', 'Added', 'PdfReaction');
      debugLog(`[pdf] comment-reacted mark=${mark} on=${on} done=${done}`);
    },
    [doc, commenter],
  );

  /** Goes to a thread: its page in view and its card shown. */
  const go = useCallback(
    (mark: string) => {
      const at = markById.get(mark);
      const index = at ? pageIndex.get(at.page) : undefined;
      if (index !== undefined) showPage(index);
      openDraft(null);
      setPicked(mark);
      debugLog(`[pdf] thread-gone-to mark=${mark} placed=${index !== undefined}`);
    },
    [markById, pageIndex, showPage, openDraft],
  );

  /** J and K: the next or the previous open thread in the panel's order, from the one shown. */
  const step = useCallback(
    (forward: boolean) => {
      const open = rows.filter((row) => !row.resolved && !row.deleted);
      if (open.length === 0) return;
      const at = open.findIndex((row) => row.id === selected);
      const next = at < 0 ? 0 : (at + (forward ? 1 : open.length - 1)) % open.length;
      go(open[next]!.id);
    },
    [rows, selected, go],
  );

  const reopen = useCallback((mark: string) => resolve(mark, false), [resolve]);
  const letGo = useCallback(() => setPicked(null), []);
  /** Shows a thread already in view (its card pressed): no page moves. */
  const select = useCallback(
    (mark: string) => {
      openDraft(null);
      setPicked(mark);
    },
    [openDraft],
  );

  // Who reacted, by key: each author's latest name in this PDF.
  const names = useMemo(
    () => reactorNames(threads.flatMap((t) => t.comments.map(sharedComment))),
    [threads],
  );

  const actions: OfficeActions = useMemo(
    () =>
      commenter
        ? {
            [INSERT_COMMENT]: {
              run: addComment,
              disabled: !selectedText && !chosenBare && !noteTool,
            },
          }
        : {},
    [commenter, addComment, selectedText, chosenBare, noteTool],
  );

  return {
    threads,
    rows,
    marks: markById,
    selected,
    draft,
    filters,
    setFilters,
    actions,
    send,
    noting,
    cancel,
    press,
    typed,
    reply,
    edit,
    remove,
    resolve,
    react,
    go,
    step,
    reopen,
    letGo,
    select,
    names,
  };
}

export type PdfThreadsState = ReturnType<typeof usePdfThreads>;

'use client';

// A thread's comments changed beside the marks (docs/specs/035-pdf-documents/comments.md "How a thread is kept",
// "Threads", "Errors", "Notifications"): a reply (refused past PDF_THREAD_MAX_COMMENTS; once added, those it mentions
// and its assignee told), an edit keeping the mentions still named, a
// deletion, a state given (Resolve giving Completed, Reopen None), and reactions; never a step of anyone's undo, each counted and logged. A session
// with no commenter changes nothing.
import { useCallback } from 'react';
import type * as Y from 'yjs';
import {
  mentionsInText,
  sanitizeMentions,
  type CommentMention,
  type OfficeComment,
} from '@livedoc/document';
import {
  PDF_THREAD_MAX_COMMENTS,
  PdfThreads,
  PdfThreadStates,
  type PdfReviewState,
  type PdfThread,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeCommenter } from '@/lib/office/review/office-commenter';
import type { CommentNotify } from '@/lib/office/review/useCommentNotify';
import { track } from '@/lib/telemetry';
import { PDF_THREADS_ORIGIN } from './pdf-comment';
import { stateGiven } from './pdf-thread-state';

/** What is said when a thread holds the most comments it may (comments.md "Errors"). */
export const THREAD_FULL_COPY = 'This thread is full. Start a new comment.';

export function usePdfThreadReplies({
  doc,
  commenter,
  threads,
  comment,
  onProblem,
  onResolved,
  notify,
}: {
  doc: Y.Doc | null;
  commenter: OfficeCommenter | null;
  threads: readonly PdfThread[];
  /** A new comment of this session's commenter. */
  comment: (
    text: string,
    mentions: readonly CommentMention[],
    assignee?: CommentMention,
  ) => OfficeComment;
  onProblem: (problem: string | null) => void;
  /** A thread resolved (Resolve, Accepted or Completed): its card lets go. */
  onResolved: (mark: string) => void;
  /** A comment added: those it mentions, and its assignee, told. */
  notify: CommentNotify;
}) {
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
      const made = comment(text, mentions, assignee);
      // A thread only the file holds: the reply begins LiveDoc's thread on its mark (comments.md "In the file").
      if (PdfThreads.reply(doc, mark, made, PDF_THREADS_ORIGIN))
        debugLog(`[pdf] thread-replied mark=${mark} mentions=${mentions.length}`);
      else if (thread && PdfThreads.begin(doc, mark, made, PDF_THREADS_ORIGIN))
        debugLog(`[pdf] thread-begun mark=${mark} mentions=${mentions.length} on=file`);
      else return;
      track('Comment', 'Added', 'Pdf');
      notify(text, mentions, assignee);
    },
    [doc, commenter, threads, comment, onProblem, notify],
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
      const given = stateGiven(commenter, resolved ? 'Completed' : 'None');
      if (!PdfThreads.give(doc, mark, given, PDF_THREADS_ORIGIN)) return;
      if (resolved) onResolved(mark);
      track('Comment', resolved ? 'Resolved' : 'Unresolved', 'Pdf');
      debugLog(`[pdf] thread-resolved mark=${mark} resolved=${resolved}`);
    },
    [doc, commenter, onResolved],
  );

  const setState = useCallback(
    (mark: string, state: PdfReviewState) => {
      if (!doc || !commenter) return;
      const done = PdfThreads.give(doc, mark, stateGiven(commenter, state), PDF_THREADS_ORIGIN);
      debugLog(`[pdf] thread-state mark=${mark} state=${state} done=${done}`);
      if (!done) return;
      if (PdfThreadStates.resolves(state)) onResolved(mark);
      track('Comment', 'Changed', `PdfState.${state}`);
    },
    [doc, commenter, onResolved],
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

  return { reply, edit, remove, resolve, setState, react };
}

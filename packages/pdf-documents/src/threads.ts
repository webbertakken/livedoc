// A PDF document's comment threads (docs/specs/035-pdf-documents/comments.md "How a thread is kept"): the live
// changes' `threads` map holds each thread by its mark's id, one a mark, in every live kind's one shape
// (@livedoc/live-updates comment-threads.ts). A thread outlives its mark: the mark says where, the thread says what.
import type * as Y from 'yjs';
import type { OfficeComment } from '@livedoc/document';
import {
  byFirstComment,
  CommentThreads,
  THREAD_COMMENTS_MAX,
  type CommentThreadBody,
  type CommentThreadsRoot,
  type LiveThread,
} from '@livedoc/live-updates';

/** (default) Comments in one thread; a longer one is closed for new replies (comments.md "Limits"). */
export const PDF_THREAD_MAX_COMMENTS = THREAD_COMMENTS_MAX;

/** A thread: its mark's id, whether it is resolved, its comments, the first first. */
export type PdfThread = {
  readonly mark: string;
  readonly resolved: boolean;
  readonly comments: readonly OfficeComment[];
};

const threadsOf = (doc: Y.Doc): CommentThreadsRoot => doc.getMap<LiveThread>('threads');

export const PdfThreads = {
  /** Every thread with comments, by its first comment's time, then its mark's id. */
  read: (doc: Y.Doc): PdfThread[] => {
    const threads: PdfThread[] = [];
    for (const [mark, thread] of threadsOf(doc).entries()) {
      const body = CommentThreads.body(thread);
      if (body) threads.push({ mark, ...body });
    }
    return threads.sort((a, b) =>
      byFirstComment({ id: a.mark, comments: a.comments }, { id: b.mark, comments: b.comments }),
    );
  },

  /** A mark's thread as it stands, or null where it has none. */
  one: (doc: Y.Doc, mark: string): CommentThreadBody | null => {
    const thread = threadsOf(doc).get(mark);
    return thread ? CommentThreads.body(thread) : null;
  },

  /**
   * Every thread of `from` made again on `to`, whole: each comment as it stands, its reactions and the thread's state,
   * by its mark's id (live-editing-and-storage.md "Replacing the stored file").
   */
  copy: (from: Y.Doc, to: Y.Doc, origin: unknown): void => {
    for (const { mark, resolved, comments } of PdfThreads.read(from)) {
      const [first, ...replies] = comments;
      if (!first || !PdfThreads.begin(to, mark, first, origin)) continue;
      for (const reply of replies) PdfThreads.reply(to, mark, reply, origin);
      if (resolved) PdfThreads.resolve(to, mark, true, origin);
    }
  },

  /** Begins the thread on a mark with its first comment; false where the mark has one. */
  begin: (doc: Y.Doc, mark: string, comment: OfficeComment, origin: unknown): boolean =>
    CommentThreads.begin(threadsOf(doc), mark, {}, comment, origin),

  /** Adds a comment to a mark's thread; false where it has none. */
  reply: (doc: Y.Doc, mark: string, comment: OfficeComment, origin: unknown): boolean =>
    CommentThreads.reply(threadsOf(doc), mark, comment, origin),

  /** A comment's new text, its edit's time noted, and the mentions kept; false where it is not there. */
  edit: (
    doc: Y.Doc,
    mark: string,
    comment: string,
    change: { readonly text: string; readonly at: number; readonly mentions?: readonly unknown[] },
    origin: unknown,
  ): boolean => CommentThreads.edit(threadsOf(doc), mark, comment, change, origin),

  /** Removes a comment; the first removes the thread. False where it is not there. */
  remove: (doc: Y.Doc, mark: string, comment: string, origin: unknown): boolean =>
    CommentThreads.remove(threadsOf(doc), mark, comment, origin),

  /** Resolves or reopens a mark's thread; false where it has none. */
  resolve: (doc: Y.Doc, mark: string, resolved: boolean, origin: unknown): boolean =>
    CommentThreads.resolve(threadsOf(doc), mark, resolved, origin),

  /** Resolve all (comments.md "The comments panel"): every open thread of the marks named, in one change; how many. */
  resolveAll: (doc: Y.Doc, marks: readonly string[], origin: unknown): number => {
    let done = 0;
    doc.transact(() => {
      for (const mark of marks) {
        const body = PdfThreads.one(doc, mark);
        if (body && !body.resolved && PdfThreads.resolve(doc, mark, true, origin)) done += 1;
      }
    }, origin);
    return done;
  },

  /** Delete all (comments.md "The comments panel"): every thread of the marks named, replies and all, in one change;
   *  how many. */
  removeAll: (doc: Y.Doc, marks: readonly string[], origin: unknown): number => {
    let done = 0;
    doc.transact(() => {
      for (const mark of marks) {
        const first = PdfThreads.one(doc, mark)?.comments[0];
        if (first && PdfThreads.remove(doc, mark, first.id, origin)) done += 1;
      }
    }, origin);
    return done;
  },

  /** Adds or takes back one reactor's emoji on a comment; false where it cannot (comment-threads.ts `react`). */
  react: (
    doc: Y.Doc,
    mark: string,
    comment: string,
    reaction: { readonly emoji: string; readonly key: string; readonly on: boolean },
    origin: unknown,
  ): boolean => CommentThreads.react(threadsOf(doc), mark, comment, { ...reaction }, origin),
} as const;

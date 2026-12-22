// A PDF document's comment threads (docs/specs/035-pdf-documents/comments.md "How a thread is kept"): the live
// changes' `threads` map holds each thread by its mark's id, one a mark, in every live kind's one shape
// (@livedoc/live-updates comment-threads.ts). A thread outlives its mark: the mark says where, the thread says what.
import type * as Y from 'yjs';
import type { OfficeComment } from '@livedoc/document';
import {
  byFirstComment,
  CommentThreads,
  CopiedThreads,
  type CopiedReviewChoice,
  THREAD_COMMENTS_MAX,
  type CommentThreadBody,
  type CommentThreadsRoot,
  type LiveThread,
} from '@livedoc/live-updates';
import { PdfCertifiedChanges } from './certified-changes';
import { PdfThreadStates, type PdfThreadState } from './thread-states';

/** (default) Comments in one thread; a longer one is closed for new replies (comments.md "Limits"). */
export const PDF_THREAD_MAX_COMMENTS = THREAD_COMMENTS_MAX;

/**
 * A thread: its mark's id, whether it is resolved, its comments, the first first, and its states, oldest first;
 * `flattened` where its mark was written into the page (document-tools.md "Flattening").
 */
export type PdfThread = {
  readonly mark: string;
  readonly resolved: boolean;
  readonly comments: readonly OfficeComment[];
  readonly states: readonly PdfThreadState[];
  readonly flattened?: true;
};

/** A thread as it stands, without its mark's id. */
export type PdfThreadBody = CommentThreadBody & {
  readonly states: readonly PdfThreadState[];
  readonly flattened?: true;
};

/** The entry that says a thread's mark was flattened. */
const FLATTENED = 'flattened';

const bodyOf = (thread: LiveThread): PdfThreadBody | null => {
  const body = CommentThreads.body(thread);
  return (
    body && {
      ...body,
      states: PdfThreadStates.read(thread),
      ...(thread.get(FLATTENED) === true ? { flattened: true as const } : {}),
    }
  );
};

const threadsOf = (doc: Y.Doc): CommentThreadsRoot => doc.getMap<LiveThread>('threads');

export const PdfThreads = {
  /**
   * A tab's live changes as a copy keeps them (live-editing-and-storage.md "Copies, the Trash and versions"): no
   * thread without Copy comments, the open ones alone without Include resolved; marks and the rest as they are.
   */
  copied: (state: Uint8Array, choice: CopiedReviewChoice): Uint8Array =>
    CopiedThreads.applied(state, choice),

  /** Every thread with comments, by its first comment's time, then its mark's id. */
  read: (doc: Y.Doc): PdfThread[] => {
    const threads: PdfThread[] = [];
    for (const [mark, thread] of threadsOf(doc).entries()) {
      const body = bodyOf(thread);
      if (body) threads.push({ mark, ...body });
    }
    return threads.sort((a, b) =>
      byFirstComment({ id: a.mark, comments: a.comments }, { id: b.mark, comments: b.comments }),
    );
  },

  /** A mark's thread as it stands, or null where it has none. */
  one: (doc: Y.Doc, mark: string): PdfThreadBody | null => {
    const thread = threadsOf(doc).get(mark);
    return thread ? bodyOf(thread) : null;
  },

  /**
   * Every thread of `from` made again on `to`, whole: each comment as it stands, its reactions, its states in order
   * and whether it is resolved, by its mark's id (live-editing-and-storage.md "Replacing the stored file").
   */
  copy: (from: Y.Doc, to: Y.Doc, origin: unknown): void => {
    const flattened: string[] = [];
    for (const { mark, resolved, comments, states, ...rest } of PdfThreads.read(from)) {
      if (rest.flattened) flattened.push(mark);
      const [first, ...replies] = comments;
      if (!first || !PdfThreads.begin(to, mark, first, origin)) continue;
      for (const reply of replies) PdfThreads.reply(to, mark, reply, origin);
      for (const state of states) PdfThreads.give(to, mark, state, origin);
      if (resolved !== (PdfThreads.one(to, mark)?.resolved ?? false))
        PdfThreads.resolve(to, mark, resolved, origin);
    }
    PdfThreads.markFlattened(to, flattened, origin);
  },

  /**
   * Marks the threads of the marks named as on flattened content (document-tools.md "Flattening"), in one change; how
   * many. A mark with no thread is passed over.
   */
  markFlattened: (doc: Y.Doc, marks: readonly string[], origin: unknown): number => {
    const threads = marks.flatMap((mark) => {
      const thread = threadsOf(doc).get(mark);
      return thread && CommentThreads.body(thread) && thread.get(FLATTENED) !== true
        ? [thread]
        : [];
    });
    if (threads.length > 0)
      doc.transact(() => {
        for (const thread of threads) thread.set(FLATTENED, true);
      }, origin);
    return threads.length;
  },

  /** Begins the thread on a mark with its first comment; false where the mark has one. */
  begin: (doc: Y.Doc, mark: string, comment: OfficeComment, origin: unknown): boolean =>
    !PdfCertifiedChanges.refusesComments(doc) &&
    CommentThreads.begin(threadsOf(doc), mark, {}, comment, origin),

  /** Adds a comment to a mark's thread; false where it has none. */
  reply: (doc: Y.Doc, mark: string, comment: OfficeComment, origin: unknown): boolean =>
    !PdfCertifiedChanges.refusesComments(doc) &&
    CommentThreads.reply(threadsOf(doc), mark, comment, origin),

  /** A comment's new text, its edit's time noted, and the mentions kept; false where it is not there. */
  edit: (
    doc: Y.Doc,
    mark: string,
    comment: string,
    change: { readonly text: string; readonly at: number; readonly mentions?: readonly unknown[] },
    origin: unknown,
  ): boolean =>
    !PdfCertifiedChanges.refusesComments(doc) &&
    CommentThreads.edit(threadsOf(doc), mark, comment, change, origin),

  /** Removes a comment; the first removes the thread. False where it is not there. */
  remove: (doc: Y.Doc, mark: string, comment: string, origin: unknown): boolean =>
    !PdfCertifiedChanges.refusesComments(doc) &&
    CommentThreads.remove(threadsOf(doc), mark, comment, origin),

  /**
   * Resolves or reopens a mark's thread with no state given: only for a thread resolved before it kept states, made
   * again as it stood (`copy`, a carried change). Resolve and Reopen give a state (`give`).
   */
  resolve: (doc: Y.Doc, mark: string, resolved: boolean, origin: unknown): boolean =>
    !PdfCertifiedChanges.refusesComments(doc) &&
    CommentThreads.resolve(threadsOf(doc), mark, resolved, origin),

  /**
   * Gives a mark's thread a state, resolving it on Completed or Accepted, in one change (comments.md "How a thread is
   * kept"); false where it has none.
   */
  give: (doc: Y.Doc, mark: string, given: PdfThreadState, origin: unknown): boolean => {
    const thread = threadsOf(doc).get(mark);
    if (!thread || !CommentThreads.body(thread)) return false;
    if (PdfCertifiedChanges.refusesComments(doc)) return false;
    doc.transact(() => PdfThreadStates.give(thread, given), origin);
    return true;
  },

  /**
   * Resolve all (comments.md "The comments panel"): every open thread of the marks named given Completed, each its
   * own state from `completed`, in one change; how many.
   */
  resolveAll: (
    doc: Y.Doc,
    marks: readonly string[],
    completed: () => PdfThreadState,
    origin: unknown,
  ): number => {
    if (PdfCertifiedChanges.refusesComments(doc)) return 0;
    let done = 0;
    doc.transact(() => {
      for (const mark of marks) {
        const body = PdfThreads.one(doc, mark);
        if (body && !body.resolved && PdfThreads.give(doc, mark, completed(), origin)) done += 1;
      }
    }, origin);
    return done;
  },

  /** Delete all (comments.md "The comments panel"): every thread of the marks named, replies and all, in one change;
   *  how many. */
  removeAll: (doc: Y.Doc, marks: readonly string[], origin: unknown): number => {
    if (PdfCertifiedChanges.refusesComments(doc)) return 0;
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

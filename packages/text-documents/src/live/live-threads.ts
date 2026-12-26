// Comment threads in the live state (docs/specs/034-text-documents/review.md "How a comment is kept"): the root map
// `threads` beside the writing holds each thread by id, a Y.Map of its tab, its anchor (the stretch's start and end as
// encoded Yjs relative positions), its quote, whether it is resolved, and its comments by id, each a Y.Map, so that
// two people replying, editing and reacting at once all keep what they did. The thread's body is every live kind's
// one shape (@livedoc/live-updates comment-threads.ts); its anchor is the text document's own. Nothing here ever
// touches the writing.
import * as Y from 'yjs';
import type { OfficeComment, OfficeCommentAuthor } from '@livedoc/document';
import {
  byFirstComment,
  COMMENT_TEXT_MAX,
  CommentThreads,
  THREAD_COMMENTS_MAX,
  type CommentThreadsRoot,
  type LiveThread,
} from '@livedoc/live-updates';
import { THREADS_MAP } from './live-names';

export { THREADS_MAP };

/** The longest comment, as LiveDoc's comments (api-schema's COMMENT_TEXT_MAX). */
export const TEXT_DOCUMENT_COMMENT_TEXT_MAX = COMMENT_TEXT_MAX;
/** The most threads one document holds (review.md, (default)). */
export const TEXT_DOCUMENT_THREADS_MAX = 2000;
/** The most comments one thread holds (review.md, (default)). */
export const TEXT_DOCUMENT_THREAD_COMMENTS_MAX = THREAD_COMMENTS_MAX;
// The reactions' limits are the model's, so a file read holds to them too (review.md "Reactions").
export { REACTION_EMOJI_MAX, TEXT_DOCUMENT_REACTIONS_MAX } from '../model/comments';

/** Who wrote a comment: their adder key on the document, or a file's name for them with no key. */
export type TextDocumentCommentAuthor = OfficeCommentAuthor;

/** A thread's comment: the office kinds' one shape (`@livedoc/document` office-comment.ts). */
export type TextDocumentComment = OfficeComment;

export type TextDocumentThread = {
  readonly id: string;
  readonly tab: string;
  readonly start: Uint8Array;
  readonly end: Uint8Array;
  readonly quote: string;
  readonly resolved: boolean;
  readonly comments: readonly TextDocumentComment[];
  /** The suggestion it is tied to (review.md "Suggestion cards", Replies); never changed once begun. */
  readonly suggestion?: string;
};

/** What begins a thread: its anchor, quote and first comment. */
export type TextDocumentThreadStart = Omit<TextDocumentThread, 'resolved' | 'comments'> & {
  readonly comment: TextDocumentComment;
};

/** A thread's anchor as it stands, or `deleted` once its start and end meet (every character gone). */
export type TextDocumentThreadAnchor = {
  readonly start: Y.AbsolutePosition;
  readonly end: Y.AbsolutePosition;
  readonly deleted: boolean;
};

const stringOf = (value: unknown): string => (typeof value === 'string' ? value : '');

const threadsOf = (doc: Y.Doc): CommentThreadsRoot => doc.getMap<LiveThread>(THREADS_MAP);

function readThread(id: string, thread: LiveThread): TextDocumentThread | null {
  const body = CommentThreads.body(thread);
  if (!body) return null;
  const bytes = (key: string): Uint8Array => {
    const value = thread.get(key);
    return value instanceof Uint8Array ? value : new Uint8Array();
  };
  return {
    id,
    tab: stringOf(thread.get('tab')),
    start: bytes('start'),
    end: bytes('end'),
    quote: stringOf(thread.get('quote')),
    resolved: body.resolved,
    ...(typeof thread.get('suggestion') === 'string'
      ? { suggestion: thread.get('suggestion') as string }
      : {}),
    comments: body.comments,
  };
}

const resolveAt = (doc: Y.Doc, bytes: Uint8Array): Y.AbsolutePosition | null => {
  if (bytes.byteLength === 0) return null;
  try {
    return Y.createAbsolutePositionFromRelativePosition(Y.decodeRelativePosition(bytes), doc);
  } catch {
    return null;
  }
};

export const LiveThreads = {
  /** Every thread with comments, by its first comment's time, then id; its first comment first, the rest by time. */
  read: (doc: Y.Doc): TextDocumentThread[] =>
    [...threadsOf(doc).entries()]
      .map(([id, thread]) => readThread(id, thread))
      .filter((t): t is TextDocumentThread => t !== null)
      .sort(byFirstComment),

  /**
   * The anchor of the stretch `from` to `to` of one run of text: the start tied to its first character, so text typed
   * before it stays out, and the end to its last, so text typed after it stays out.
   */
  anchorFor: (
    type: Y.XmlText | Y.XmlElement | Y.XmlFragment | Y.Text,
    from: number,
    to: number,
  ): { start: Uint8Array; end: Uint8Array } => ({
    start: Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(type, from, 0)),
    end: Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(type, to, -1)),
  }),

  /** Where a thread's stretch stands now, or null where its positions no longer resolve. */
  anchor: (doc: Y.Doc, thread: TextDocumentThread): TextDocumentThreadAnchor | null => {
    const start = resolveAt(doc, thread.start);
    const end = resolveAt(doc, thread.end);
    if (!start) return null;
    // An end inside a deleted paragraph resolves nowhere once its content is dropped ("What the room loads").
    return {
      start,
      end: end ?? start,
      deleted:
        end !== null && thread.quote !== '' && start.type === end.type && start.index >= end.index,
    };
  },

  /** Begins a thread with its first comment; false when one with its id is there already. */
  begin: (doc: Y.Doc, start: TextDocumentThreadStart, origin: unknown): boolean =>
    CommentThreads.begin(
      threadsOf(doc),
      start.id,
      {
        tab: start.tab,
        start: start.start,
        end: start.end,
        quote: start.quote,
        ...(start.suggestion !== undefined ? { suggestion: start.suggestion } : {}),
      },
      start.comment,
      origin,
    ),

  /** Adds a comment to a thread; false when the thread is not there. */
  reply: (doc: Y.Doc, threadId: string, comment: TextDocumentComment, origin: unknown): boolean =>
    CommentThreads.reply(threadsOf(doc), threadId, comment, origin),

  /** A comment's new text, its edit's time noted; false when it is not there. */
  edit: (
    doc: Y.Doc,
    threadId: string,
    commentId: string,
    text: string,
    at: number,
    origin: unknown,
    mentions?: readonly unknown[],
  ): boolean =>
    CommentThreads.edit(
      threadsOf(doc),
      threadId,
      commentId,
      { text, at, ...(mentions !== undefined ? { mentions } : {}) },
      origin,
    ),

  /** Removes a comment; the thread's first comment removes the whole thread. False when it is not there. */
  remove: (doc: Y.Doc, threadId: string, commentId: string, origin: unknown): boolean =>
    CommentThreads.remove(threadsOf(doc), threadId, commentId, origin),

  /** Resolves or reopens a thread; false when it is not there. */
  resolve: (doc: Y.Doc, threadId: string, resolved: boolean, origin: unknown): boolean =>
    CommentThreads.resolve(threadsOf(doc), threadId, resolved, origin),

  /**
   * Adds (`on`) or takes back one reactor's emoji on a comment; false when the comment is not there, the emoji is
   * longer than `REACTION_EMOJI_MAX` or empty, or a new emoji would pass `TEXT_DOCUMENT_REACTIONS_MAX`.
   */
  react: (
    doc: Y.Doc,
    threadId: string,
    commentId: string,
    reaction: { emoji: string; key: string; on: boolean },
    origin: unknown,
  ): boolean => CommentThreads.react(threadsOf(doc), threadId, commentId, reaction, origin),
} as const;

// Comment threads in a live tab's Yjs state (docs/specs/034-text-documents/review.md "How a comment is kept";
// docs/specs/035-pdf-documents/comments.md "How a thread is kept"): a root map holding each thread by id, a Y.Map of
// the kind's own fields (a text document's anchor, a PDF's none: its id is its mark's), whether it is resolved, its
// first comment's id and its comments by id, each a Y.Map, so that two people replying, editing and reacting at once
// all keep what they did. One shape for every live kind, read and written here alone.
import * as Y from 'yjs';
import { isDateTime, type OfficeComment, type OfficeCommentAuthor } from '@livedoc/document';

/** The longest comment, as LiveDoc's comments (api-schema's COMMENT_TEXT_MAX). */
export const COMMENT_TEXT_MAX = 2000;
/** The most comments one thread holds (review.md, comments.md "Limits", (default)). */
export const THREAD_COMMENTS_MAX = 500;
/** (default) The most different emoji one comment holds as reactions (review.md "Reactions"). */
export const REACTIONS_MAX = 20;
/** The longest emoji a reaction holds, in UTF-16 code units: a family or flag sequence fits. */
export const REACTION_EMOJI_MAX = 16;

/** A thread's body: whether it is resolved and its comments, its first comment first, the rest by time. */
export type CommentThreadBody = {
  readonly resolved: boolean;
  readonly comments: readonly OfficeComment[];
};

/** A thread as the root holds it. */
export type LiveThread = Y.Map<unknown>;
/** The root holding the threads by id. */
export type CommentThreadsRoot = Y.Map<LiveThread>;

// A reaction's entry in a comment's `reactions`: its emoji and its reactor's key, one entry each, so two people
// reacting at once never replace each other's map.
const reactionEntry = (emoji: string, key: string) => `${emoji}\n${key}`;

const stringOf = (value: unknown): string => (typeof value === 'string' ? value : '');
const timeOf = (value: unknown): number => (isDateTime(value) ? value : 0);

/** A thread's comments by id, or undefined where what stands there is no thread. */
const commentsOf = (thread: unknown): Y.Map<unknown> | undefined => {
  const comments = thread instanceof Y.Map ? (thread.get('comments') as unknown) : undefined;
  return comments instanceof Y.Map ? (comments as Y.Map<unknown>) : undefined;
};

// Two comments never share an id, nor two threads: the order is total without a tie.
const byTimeThenId = (a: { at: number; id: string }, b: { at: number; id: string }): number =>
  a.at - b.at || (a.id < b.id ? -1 : 1);

/** Threads by their first comment's time, then id. */
export const byFirstComment = (
  a: { readonly id: string; readonly comments: readonly OfficeComment[] },
  b: { readonly id: string; readonly comments: readonly OfficeComment[] },
): number => byTimeThenId({ at: a.comments[0]!.at, id: a.id }, { at: b.comments[0]!.at, id: b.id });

/** The comments with the thread's first one first, whatever the clocks of those who replied said. */
const firstThen = (first: string, comments: OfficeComment[]): OfficeComment[] => {
  const at = comments.findIndex((c) => c.id === first);
  return at <= 0 ? comments : [comments[at]!, ...comments.slice(0, at), ...comments.slice(at + 1)];
};

function commentMap(comment: OfficeComment): Y.Map<unknown> {
  const map = new Y.Map<unknown>();
  map.set('text', comment.text);
  map.set('at', comment.at);
  if (comment.edited !== undefined) map.set('edited', comment.edited);
  map.set('author', { ...comment.author });
  if (comment.mentions?.length) map.set('mentions', [...comment.mentions]);
  if (comment.assignee !== undefined) map.set('assignee', comment.assignee);
  const reactions = new Y.Map<boolean>();
  for (const [emoji, keys] of Object.entries(comment.reactions ?? {}))
    for (const key of keys) reactions.set(reactionEntry(emoji, key), true);
  map.set('reactions', reactions);
  return map;
}

function readReactions(map: Y.Map<unknown>): OfficeComment['reactions'] {
  const reactions = map.get('reactions');
  if (!(reactions instanceof Y.Map)) return undefined;
  const out: Record<string, string[]> = {};
  for (const entry of (reactions as Y.Map<unknown>).keys()) {
    const at = entry.lastIndexOf('\n');
    if (at <= 0) continue;
    (out[entry.slice(0, at)] ??= []).push(entry.slice(at + 1));
  }
  for (const keys of Object.values(out)) keys.sort();
  return Object.keys(out).length ? out : undefined;
}

/** Who wrote a comment, in words alone: what stands there comes from other people's browsers. */
function readAuthor(value: unknown): OfficeCommentAuthor {
  if (typeof value !== 'object' || value === null) return { name: '', colour: '' };
  const { key, name, initials, colour, fromFile, fromComparison } = value as Record<
    string,
    unknown
  >;
  return {
    ...(typeof key === 'string' ? { key } : {}),
    name: stringOf(name),
    ...(typeof initials === 'string' ? { initials } : {}),
    colour: stringOf(colour),
    ...(fromFile === true ? { fromFile } : {}),
    ...(fromComparison === true ? { fromComparison } : {}),
  };
}

function readComment(id: string, map: Y.Map<unknown>): OfficeComment {
  const edited = map.get('edited');
  const mentions = map.get('mentions');
  const assignee = map.get('assignee');
  const reactions = readReactions(map);
  return {
    id,
    text: stringOf(map.get('text')),
    at: timeOf(map.get('at')),
    ...(isDateTime(edited) ? { edited } : {}),
    author: readAuthor(map.get('author')),
    ...(Array.isArray(mentions) ? { mentions } : {}),
    ...(assignee !== undefined ? { assignee } : {}),
    ...(reactions ? { reactions } : {}),
  };
}

/** A comment's map in a thread, or undefined. */
function commentAt(
  root: CommentThreadsRoot,
  threadId: string,
  commentId: string,
): Y.Map<unknown> | undefined {
  const comment = commentsOf(root.get(threadId))?.get(commentId);
  return comment instanceof Y.Map ? (comment as Y.Map<unknown>) : undefined;
}

/** Runs `act` as one transaction of the root's document with `origin`, or alone where the root is in none. */
const transact = (root: CommentThreadsRoot, act: () => void, origin: unknown): void => {
  if (root.doc) root.doc.transact(act, origin);
  else act();
};

export const CommentThreads = {
  /** A thread's body, or null where it holds no comment; what stands among them and is none is passed over. */
  body: (thread: LiveThread): CommentThreadBody | null => {
    const comments = [...(commentsOf(thread)?.entries() ?? [])].flatMap(([id, comment]) =>
      comment instanceof Y.Map ? [readComment(id, comment)] : [],
    );
    if (comments.length === 0) return null;
    return {
      resolved: thread.get('resolved') === true,
      comments: firstThen(stringOf(thread.get('first')), comments.sort(byTimeThenId)),
    };
  },

  /**
   * Begins a thread with its first comment and the kind's own fields, open; false when one with its id is there
   * already.
   */
  begin: (
    root: CommentThreadsRoot,
    id: string,
    fields: Readonly<Record<string, unknown>>,
    first: OfficeComment,
    origin: unknown,
  ): boolean => {
    if (root.has(id)) return false;
    transact(
      root,
      () => {
        const thread = new Y.Map<unknown>();
        for (const [key, value] of Object.entries(fields)) thread.set(key, value);
        thread.set('resolved', false);
        thread.set('first', first.id);
        const comments = new Y.Map<Y.Map<unknown>>();
        comments.set(first.id, commentMap(first));
        thread.set('comments', comments);
        root.set(id, thread);
      },
      origin,
    );
    return true;
  },

  /** Adds a comment to a thread; false when the thread is not there. */
  reply: (
    root: CommentThreadsRoot,
    threadId: string,
    comment: OfficeComment,
    origin: unknown,
  ): boolean => {
    const thread = root.get(threadId);
    const comments = thread && commentsOf(thread);
    if (!comments) return false;
    transact(root, () => comments.set(comment.id, commentMap(comment)), origin);
    return true;
  },

  /** A comment's new text, its edit's time noted; false when it is not there. */
  edit: (
    root: CommentThreadsRoot,
    threadId: string,
    commentId: string,
    change: { readonly text: string; readonly at: number; readonly mentions?: readonly unknown[] },
    origin: unknown,
  ): boolean => {
    const map = commentAt(root, threadId, commentId);
    if (!map) return false;
    const { text, at, mentions } = change;
    transact(
      root,
      () => {
        map.set('text', text);
        map.set('edited', at);
        if (mentions === undefined) return;
        if (mentions.length) map.set('mentions', [...mentions]);
        else map.delete('mentions');
      },
      origin,
    );
    return true;
  },

  /** Removes a comment; the thread's first comment removes the whole thread. False when it is not there. */
  remove: (
    root: CommentThreadsRoot,
    threadId: string,
    commentId: string,
    origin: unknown,
  ): boolean => {
    const thread = root.get(threadId);
    const body = thread && CommentThreads.body(thread);
    if (!body || !body.comments.some((c) => c.id === commentId)) return false;
    transact(
      root,
      () => {
        if (body.comments[0]!.id === commentId) root.delete(threadId);
        else commentsOf(thread)!.delete(commentId);
      },
      origin,
    );
    return true;
  },

  /** Resolves or reopens a thread; false when it is not there. */
  resolve: (
    root: CommentThreadsRoot,
    threadId: string,
    resolved: boolean,
    origin: unknown,
  ): boolean => {
    const thread = root.get(threadId);
    if (!thread) return false;
    transact(root, () => thread.set('resolved', resolved), origin);
    return true;
  },

  /**
   * Adds (`on`) or takes back one reactor's emoji on a comment; false when the comment is not there, the emoji is
   * longer than `REACTION_EMOJI_MAX` or empty, or a new emoji would pass `REACTIONS_MAX`.
   */
  react: (
    root: CommentThreadsRoot,
    threadId: string,
    commentId: string,
    { emoji, key, on }: { emoji: string; key: string; on: boolean },
    origin: unknown,
  ): boolean => {
    const map = commentAt(root, threadId, commentId);
    if (!map || emoji === '' || emoji.length > REACTION_EMOJI_MAX || emoji.includes('\n'))
      return false;
    const held = readReactions(map) ?? {};
    if (on && !held[emoji] && Object.keys(held).length >= REACTIONS_MAX) return false;
    transact(
      root,
      () => {
        let reactions = map.get('reactions');
        if (!(reactions instanceof Y.Map)) {
          reactions = new Y.Map<boolean>();
          map.set('reactions', reactions);
        }
        const entries = reactions as Y.Map<boolean>;
        if (on) entries.set(reactionEntry(emoji, key), true);
        else entries.delete(reactionEntry(emoji, key));
      },
      origin,
    );
    return true;
  },
} as const;

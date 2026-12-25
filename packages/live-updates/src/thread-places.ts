// The maps a root's threads stand in, as they were before an update (docs/specs/034-text-documents/review.md "How a
// comment is kept"; docs/specs/035-pdf-documents/comments.md "How a thread is kept"). A thread taken out and written
// again with the same words reads the same and is another one: a reply or an edit on its way to the old one is lost. A
// room that compares words alone lets a Participant do that to anyone's, so it asks here as well.
import * as Y from 'yjs';
import type { CommentThreadsRoot, LiveThread } from './comment-threads';

type CommentPlace = {
  readonly comment: Y.Map<unknown>;
  readonly reactions: unknown;
  readonly key: unknown;
};

type ThreadPlace = {
  readonly thread: LiveThread;
  readonly comments: Y.Map<unknown>;
  /** The key of who began it, who may delete it whole. */
  readonly beganBy: unknown;
  readonly each: ReadonlyMap<string, CommentPlace>;
};

export type ThreadPlaces = {
  readonly threads: ReadonlyMap<string, ThreadPlace>;
  /** How many entries hold what no reader reads: no thread, a thread without a comment, no comment. */
  readonly unread: number;
};

/** The adder key a comment carries, if any. */
const keyOf = (comment: Y.Map<unknown> | undefined): unknown => {
  const author = comment?.get('author');
  return typeof author === 'object' && author !== null && 'key' in author ? author.key : undefined;
};

const placesOf = (comments: Y.Map<unknown>): ReadonlyMap<string, CommentPlace> => {
  const each = new Map<string, CommentPlace>();
  for (const [id, comment] of comments.entries())
    if (comment instanceof Y.Map)
      each.set(id, { comment, reactions: comment.get('reactions'), key: keyOf(comment) });
  return each;
};

/** Whether each comment that is not `key`'s is the map it was, its reactions too, or is gone. */
const commentsKept = (was: ThreadPlace, key: string): boolean =>
  [...was.each].every(([id, { comment, reactions, key: writer }]) => {
    const now = was.comments.get(id);
    if (writer === key || now === undefined) return true;
    return now === comment && (reactions === undefined || comment.get('reactions') === reactions);
  });

export const ThreadPlaces = {
  /** Where the threads stand now. */
  of: (root: CommentThreadsRoot): ThreadPlaces => {
    const threads = new Map<string, ThreadPlace>();
    let unread = 0;
    for (const [id, thread] of root.entries()) {
      const comments = thread instanceof Y.Map ? thread.get('comments') : undefined;
      const each = comments instanceof Y.Map ? placesOf(comments) : new Map<string, CommentPlace>();
      if (!(comments instanceof Y.Map) || each.size === 0) {
        unread += 1;
        continue;
      }
      unread += comments.size - each.size;
      const beganBy = each.get(String(thread.get('first')))?.key;
      threads.set(id, { thread, comments, beganBy, each });
    }
    return { threads, unread };
  },

  /**
   * Whether what is not `key`'s to delete stands in the maps it stood in, or is gone, and nothing came that nobody
   * reads. Whether it may be gone, and what it says, the words tell (comment-thread-owners.ts).
   */
  kept: (before: ThreadPlaces, root: CommentThreadsRoot, key: string): boolean => {
    if (ThreadPlaces.of(root).unread > before.unread) return false;
    return [...before.threads].every(([id, was]) => {
      const now = root.get(id);
      if (was.beganBy === key || now === undefined) return true;
      return now === was.thread && now.get('comments') === was.comments && commentsKept(was, key);
    });
  },
} as const;

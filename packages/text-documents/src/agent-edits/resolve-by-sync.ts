// A thread the file removed is never deleted by a sync (docs/specs/027-repositories/native-files.md "A thread the file
// removed"): many tools drop comments on save without anyone meaning to, and a deleted thread cannot come back. It is
// resolved instead, with a reply by the person syncing that names the file, and returns to the file resolved.
import * as Y from 'yjs';
import {
  LiveThreads,
  TEXT_DOCUMENT_COMMENT_TEXT_MAX,
  TEXT_DOCUMENT_THREAD_COMMENTS_MAX,
  type TextDocumentCommentAuthor,
  type TextDocumentThread,
} from '../live/live-threads';
import { AGENT_TEXT_ORIGIN } from './apply';

/** Who resolves, and with which words. */
export type SyncResolver = {
  /** The file's path, as the reply names it. */
  readonly path: string;
  /** The person or token syncing. */
  readonly author: TextDocumentCommentAuthor & { readonly key: string };
  readonly now: number;
  readonly newId: () => string;
};

/** The reply a sync leaves on a thread it resolved, cut to a comment's length. */
export function syncResolvedWords(path: string): string {
  const words = `Resolved by sync: ${path} no longer holds this comment`;
  return words.length <= TEXT_DOCUMENT_COMMENT_TEXT_MAX
    ? words
    : `${words.slice(0, TEXT_DOCUMENT_COMMENT_TEXT_MAX - 1)}…`;
}

/** Whether a sync of the file at `path` resolved the thread already, and nobody reopened it. */
export const resolvedBySync = (thread: TextDocumentThread, path: string): boolean =>
  thread.resolved && thread.comments.some((c) => c.text === syncResolvedWords(path));

/**
 * Resolves a thread the file removed, with the sync's reply (none past `TEXT_DOCUMENT_THREAD_COMMENTS_MAX`
 * comments); one already resolved is left as it is. True when it resolved it.
 */
export function resolveBySync(
  doc: Y.Doc,
  thread: TextDocumentThread,
  resolver: SyncResolver,
): boolean {
  if (thread.resolved) return false;
  const last = Math.max(...thread.comments.map((c) => c.at));
  if (thread.comments.length < TEXT_DOCUMENT_THREAD_COMMENTS_MAX)
    LiveThreads.reply(
      doc,
      thread.id,
      {
        id: resolver.newId(),
        text: syncResolvedWords(resolver.path),
        at: Math.max(resolver.now, last + 1),
        author: { ...resolver.author },
      },
      AGENT_TEXT_ORIGIN,
    );
  LiveThreads.resolve(doc, thread.id, true, AGENT_TEXT_ORIGIN);
  return true;
}

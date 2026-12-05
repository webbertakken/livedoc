// A file sent back whole keeps the threads LiveDoc holds that the file lacks (docs/specs/027-repositories/native-files.md
// "Only the file moved", "A thread the file removed"): read before the file's model replaces the state, each is begun
// again under its own id at the same words of the paragraph its own pairs with, and resolved by the sync. With `take`
// (`--take file`, the one act that deletes threads) they are only counted.
import * as Y from 'yjs';
import { tabFragment } from '../live/live-root';
import { paragraphElementsOf } from '../live/live-tables';
import { liveTabList } from '../live/live-tabs';
import {
  LiveThreads,
  type TextDocumentComment,
  type TextDocumentThread,
} from '../live/live-threads';
import type { FileThread } from '../model/comments';
import type { TextDocument } from '../model/text-document';
import { AGENT_TEXT_ORIGIN } from './apply';
import {
  carriedAnchor,
  pairedTexts,
  stretchRead,
  threadPlace,
  type StretchRead,
} from './comment-places';
import { commentKey, minus, threadKey } from './merge-comments';
import { paragraphText } from './merge-side';
import { noteConflicts, type MergeConflict } from './merge-notes';
import {
  everyReplyWords,
  removedReply,
  resolveBySync,
  type RemovedReply,
  type SyncResolver,
} from './resolve-by-sync';

/** A thread the file lacks, as it stood: where it read, by its paragraphs' places in the first document tab. */
type HeldThread = {
  readonly thread: TextDocumentThread;
  readonly at: { readonly read: StretchRead; readonly start: number; readonly end: number } | null;
};

/** A thread both hold whose every reply the file removed: stripping, so the state's replies are kept, noted. */
type StrippedThread = {
  /** The file's thread, as the written state holds it. */
  readonly id: string;
  readonly first: string;
  readonly replies: readonly TextDocumentComment[];
};

/**
 * What the state held that the file lacks: its threads, its threads' replies the file removed (one by one, an edit),
 * its threads whose every reply the file removed, and its first document tab's paragraph texts.
 */
export type ThreadsHeld = {
  readonly threads: readonly HeldThread[];
  readonly repliesRemoved: readonly RemovedReply[];
  readonly stripped: readonly StrippedThread[];
  readonly texts: readonly string[];
};

/** The state's threads whose first comment (author and words) the file's threads do not hold, as many times. */
export function threadsTheFileLacks(doc: Y.Doc, document: TextDocument): ThreadsHeld {
  const owed = new Map<string, FileThread[]>();
  for (const thread of document.comments ?? []) {
    const first = thread.comments[0];
    if (!first) continue;
    const key = commentKey(first);
    const list = owed.get(key);
    if (list) list.push(thread);
    else owed.set(key, [thread]);
  }
  const tab = liveTabList(doc)[0]!.id;
  const paragraphs = paragraphElementsOf(tabFragment(doc, tab));
  const threads: HeldThread[] = [];
  const repliesRemoved: RemovedReply[] = [];
  const stripped: StrippedThread[] = [];
  for (const thread of LiveThreads.read(doc)) {
    const theirs = owed.get(threadKey(thread))?.shift();
    if (theirs) {
      const replies = thread.comments.slice(1);
      const kept = theirs.comments.slice(1).map(commentKey);
      // Every reply gone, the first comment kept: stripping, not an edit; one by one: the file's edit, named.
      if (kept.length === 0) {
        if (replies.length > 0)
          stripped.push({ id: theirs.id, first: thread.comments[0]!.text, replies });
        continue;
      }
      const gone = minus(replies.map(commentKey), kept);
      for (const reply of replies) {
        const k = gone.indexOf(commentKey(reply));
        if (k < 0) continue;
        gone.splice(k, 1);
        repliesRemoved.push(removedReply(reply));
      }
      continue;
    }
    const place = thread.tab === tab ? threadPlace(doc, thread, paragraphs) : null;
    threads.push({
      thread,
      at: place && {
        read: stretchRead(place),
        start: paragraphs.indexOf(place.start.paragraph),
        end: paragraphs.indexOf(place.end.paragraph),
      },
    });
  }
  return { threads, repliesRemoved, stripped, texts: paragraphs.map(paragraphText) };
}

/**
 * The held threads begun again once the file's model is written: each at the same words of the paragraph its own
 * pairs with, else at the start of the first document tab; then resolved by the sync. The number it resolved.
 */
export function keepThreads(doc: Y.Doc, held: ThreadsHeld, resolver: SyncResolver): number {
  const tab = liveTabList(doc)[0]!.id;
  const fragment = tabFragment(doc, tab);
  const paragraphs = paragraphElementsOf(fragment);
  const pairs = pairedTexts(held.texts, paragraphs.map(paragraphText));
  let resolved = 0;
  for (const { thread, at } of held.threads) {
    const start = at ? pairs.get(at.start) : undefined;
    const end = at ? pairs.get(at.end) : undefined;
    const anchor =
      at && start !== undefined
        ? carriedAnchor(at.read, {
            start: paragraphs[start]!,
            end: end === undefined ? null : paragraphs[end]!,
          })
        : LiveThreads.anchorFor(paragraphs[0] ?? fragment, 0, 0);
    const [first, ...replies] = thread.comments;
    LiveThreads.begin(
      doc,
      {
        id: thread.id,
        tab,
        start: anchor.start,
        end: anchor.end,
        quote: thread.quote,
        comment: first!,
        ...(thread.suggestion === undefined ? {} : { suggestion: thread.suggestion }),
      },
      AGENT_TEXT_ORIGIN,
    );
    for (const reply of replies) LiveThreads.reply(doc, thread.id, reply, AGENT_TEXT_ORIGIN);
    if (thread.resolved) LiveThreads.resolve(doc, thread.id, true, AGENT_TEXT_ORIGIN);
    if (resolveBySync(doc, thread, resolver)) resolved++;
  }
  return resolved;
}

/**
 * Each thread whose every reply the file removed, its replies given back once the file's model is written, and a note
 * on its paragraph saying so; the conflicts noted, and the note threads begun.
 */
export function keepStrippedReplies(
  doc: Y.Doc,
  held: ThreadsHeld,
  resolver: SyncResolver,
): { conflicts: MergeConflict[]; threads: string[] } {
  const tab = liveTabList(doc)[0]!.id;
  const fragment = tabFragment(doc, tab);
  const paragraphs = paragraphElementsOf(fragment);
  const written = LiveThreads.read(doc);
  const notes = held.stripped.flatMap(({ id, first, replies }) => {
    const thread = written.find((t) => t.id === id);
    if (!thread) return [];
    for (const reply of replies) LiveThreads.reply(doc, id, reply, AGENT_TEXT_ORIGIN);
    const place = threadPlace(doc, thread, paragraphs);
    return [
      {
        element: place?.start.paragraph ?? null,
        text: everyReplyWords(first),
        kind: 'comment' as const,
      },
    ];
  });
  const { conflicts, threads } = noteConflicts({ ...resolver, doc, tab, fragment }, notes);
  return { conflicts, threads };
}

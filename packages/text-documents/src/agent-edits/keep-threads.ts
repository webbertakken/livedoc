// A file sent back whole keeps the threads LiveDoc holds that the file lacks (docs/specs/027-repositories/native-files.md
// "Only the file moved", "A thread the file removed"): read before the file's model replaces the state, each is begun
// again under its own id at the same words of the paragraph its own pairs with, and resolved by the sync. With `take`
// (`--take file`, the one act that deletes threads) they are only counted.
import * as Y from 'yjs';
import { tabFragment } from '../live/live-root';
import { paragraphElementsOf } from '../live/live-tables';
import { liveTabList } from '../live/live-tabs';
import { LiveThreads, type TextDocumentThread } from '../live/live-threads';
import type { TextDocument } from '../model/text-document';
import { AGENT_TEXT_ORIGIN } from './apply';
import {
  carriedAnchor,
  pairedTexts,
  stretchRead,
  threadPlace,
  type StretchRead,
} from './comment-places';
import { commentKey, threadKey } from './merge-comments';
import { paragraphText } from './merge-side';
import { resolveBySync, type SyncResolver } from './resolve-by-sync';

/** A thread the file lacks, as it stood: where it read, by its paragraphs' places in the first document tab. */
type HeldThread = {
  readonly thread: TextDocumentThread;
  readonly at: { readonly read: StretchRead; readonly start: number; readonly end: number } | null;
};

/** What the state held that the file lacks: its threads, and its first document tab's paragraph texts. */
export type ThreadsHeld = {
  readonly threads: readonly HeldThread[];
  readonly texts: readonly string[];
};

/** The state's threads whose first comment (author and words) the file's threads do not hold, as many times. */
export function threadsTheFileLacks(doc: Y.Doc, document: TextDocument): ThreadsHeld {
  const owed = new Map<string, number>();
  for (const thread of document.comments ?? []) {
    const first = thread.comments[0];
    if (!first) continue;
    const key = commentKey(first);
    owed.set(key, (owed.get(key) ?? 0) + 1);
  }
  const tab = liveTabList(doc)[0]!.id;
  const paragraphs = paragraphElementsOf(tabFragment(doc, tab));
  const threads: HeldThread[] = [];
  for (const thread of LiveThreads.read(doc)) {
    const key = threadKey(thread);
    const n = owed.get(key) ?? 0;
    if (n > 0) {
      owed.set(key, n - 1);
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
  return { threads, texts: paragraphs.map(paragraphText) };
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

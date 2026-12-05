// Comments merged thread by thread (docs/specs/027-repositories/native-files.md "A text document", both moved:
// Comments). A thread is the same thread on each side by its first comment's author and words. One the file added is
// anchored at the same characters of the tab's paragraph its own pairs with; in one all three hold, the file's replies
// added and removed, and its resolved, are taken where the tab left them as the base had them; one the file removed
// is resolved where the tab left it alone (never deleted: resolve-by-sync.ts), else it stays open, noted. What cannot be anchored is listed, never dropped.
import * as Y from 'yjs';
import { stableKey } from '../compare/compare-tokens';
import { tabFragment } from '../live/live-root';
import { paragraphElementsOf } from '../live/live-tables';
import { liveTabList } from '../live/live-tabs';
import {
  LiveThreads,
  TEXT_DOCUMENT_THREAD_COMMENTS_MAX,
  TEXT_DOCUMENT_THREADS_MAX,
  type TextDocumentThread,
} from '../live/live-threads';
import { ParagraphRefs } from '../model/paragraph-refs';
import { AGENT_TEXT_ORIGIN } from './apply';
import {
  carriedAnchor,
  pairedParagraphs,
  stretchRead,
  threadPlace,
  type ThreadPlace,
} from './comment-places';
import type { MergeNote } from './merge-notes';
import {
  everyReplyWords,
  firstWords,
  removedReply,
  resolveBySync,
  resolvedBySync,
  type RemovedReply,
  type SyncResolver,
} from './resolve-by-sync';
import type { UnappliedChange } from './unapplied-changes';

/** (default) The characters of a removed thread's first comment its note quotes. */
export const MERGE_COMMENT_QUOTE_MAX = 60;

const UNIT = '\u001f';

/** A comment's identity across sides: its author's name and its words. */
export const commentKey = (comment: {
  readonly author: { readonly name: string };
  readonly text: string;
}): string => `${comment.author.name}${UNIT}${comment.text}`;

/** A thread's identity across sides: its first comment's. */
export const threadKey = (thread: TextDocumentThread): string => commentKey(thread.comments[0]!);

/** All a thread holds that a file keeps: its comments' identities and whether it is resolved. */
const wholeKey = (thread: TextDocumentThread): string =>
  stableKey([thread.comments.map(commentKey), thread.resolved]);

/** A side's thread, with its place in the first document tab's body where it stands there. */
type SideThread = { readonly thread: TextDocumentThread; readonly place: ThreadPlace | null };

/** Index into `a` → index into `b`, the i-th thread of a key in `a` with the i-th of it in `b`. */
export function pairThreads(
  a: readonly SideThread[],
  b: readonly SideThread[],
): Map<number, number> {
  const queues = new Map<string, number[]>();
  b.forEach((t, j) => {
    const key = threadKey(t.thread);
    const list = queues.get(key);
    if (list) list.push(j);
    else queues.set(key, [j]);
  });
  const pairs = new Map<number, number>();
  a.forEach((t, i) => {
    const j = queues.get(threadKey(t.thread))?.shift();
    if (j !== undefined) pairs.set(i, j);
  });
  return pairs;
}

/** What is in `a` and not in `b`, counted: each key as often as `a` holds it more. */
export function minus(a: readonly string[], b: readonly string[]): string[] {
  const left = new Map<string, number>();
  for (const key of b) left.set(key, (left.get(key) ?? 0) + 1);
  return a.filter((key) => {
    const n = left.get(key) ?? 0;
    if (n > 0) left.set(key, n - 1);
    return n === 0;
  });
}

type Side = {
  readonly doc: Y.Doc;
  readonly paragraphs: Y.XmlElement[];
  /** Threads anchored in the first document tab's body. */
  readonly threads: SideThread[];
  /** Every other thread's whole key. */
  readonly elsewhere: string[];
};

function sideOf(doc: Y.Doc): Side {
  const tab = liveTabList(doc)[0]!.id;
  const paragraphs = paragraphElementsOf(tabFragment(doc, tab));
  const threads: SideThread[] = [];
  const elsewhere: string[] = [];
  for (const thread of LiveThreads.read(doc)) {
    const place = thread.tab === tab ? threadPlace(doc, thread, paragraphs) : null;
    if (place) threads.push({ thread, place });
    else elsewhere.push(wholeKey(thread));
  }
  return { doc, paragraphs, threads, elsewhere };
}

export type CommentsInput = SyncResolver & {
  /** The tab, merged so far. */
  readonly doc: Y.Doc;
  readonly base: Y.Doc;
  readonly file: Y.Doc;
  /** The file's paragraphs by their number in its reading order. */
  readonly fileNumbers: ReadonlyMap<Y.XmlElement, number>;
  readonly now: number;
  readonly newId: () => string;
};

export type CommentsMerged = {
  /** The threads it began, resolved on revert. */
  readonly threads: string[];
  readonly lines: string[];
  readonly notes: MergeNote[];
  readonly leftovers: UnappliedChange[];
  /** Threads the file removed, resolved in the tab rather than deleted. */
  threadsResolved: number;
  /** Replies the file removed, gone from the tab too, as the report names them. */
  readonly repliesRemoved: RemovedReply[];
};

/** The comments of the file merged into the tab (a based merge's); call inside the merge's transaction. */
export function mergeComments(input: CommentsInput): CommentsMerged {
  const { doc } = input;
  const tab = liveTabList(doc)[0]!.id;
  const [base, file] = [sideOf(input.base), sideOf(input.file)];
  const ours = sideOf(doc);
  const oursThreads: SideThread[] = LiveThreads.read(doc)
    .filter((thread) => thread.tab === tab)
    .map(
      (thread) => ours.threads.find((t) => t.thread.id === thread.id) ?? { thread, place: null },
    );
  const merged: CommentsMerged = {
    threads: [],
    lines: [],
    notes: [],
    leftovers: [],
    threadsResolved: 0,
    repliesRemoved: [],
  };
  const fileParagraphOf = (t: SideThread) =>
    t.place ? input.fileNumbers.get(t.place.start.paragraph) : undefined;
  const leaveOver = (t: SideThread) => {
    const paragraph = fileParagraphOf(t);
    merged.leftovers.push(
      paragraph === undefined ? { kind: 'a comment' } : { kind: 'a comment', paragraph },
    );
  };
  const numberOf = (t: SideThread) => {
    const n = t.place ? ours.paragraphs.indexOf(t.place.start.paragraph) + 1 : 0;
    return ParagraphRefs.text(n > 0 ? n : 1);
  };

  if (stableKey([...base.elsewhere].sort()) !== stableKey([...file.elsewhere].sort()))
    merged.leftovers.push({ kind: 'a comment' });

  /** Replies of `from` that `into` lacks, added after its own, in order. */
  const addReplies = (into: SideThread, from: SideThread, keys: readonly string[]) => {
    const wanted = [...keys];
    let last = Math.max(...into.thread.comments.map((c) => c.at));
    let added = 0;
    for (const comment of from.thread.comments.slice(1)) {
      const k = wanted.indexOf(commentKey(comment));
      if (k < 0) continue;
      wanted.splice(k, 1);
      if (into.thread.comments.length + added >= TEXT_DOCUMENT_THREAD_COMMENTS_MAX) {
        leaveOver(from);
        break;
      }
      last = Math.max(comment.at, last + 1);
      LiveThreads.reply(
        doc,
        into.thread.id,
        { ...comment, id: input.newId(), at: last },
        AGENT_TEXT_ORIGIN,
      );
      added++;
    }
    if (added > 0) merged.lines.push(`replied ${numberOf(into)} ${into.thread.id}`);
  };

  const replyKeys = (t: SideThread) => t.thread.comments.slice(1).map(commentKey);

  const toFile = pairThreads(base.threads, file.threads);
  const toOurs = pairThreads(base.threads, oursThreads);
  base.threads.forEach((b, i) => {
    const [f, o] = [toFile.get(i), toOurs.get(i)];
    const [theirs, mine] = [
      f === undefined ? undefined : file.threads[f]!,
      o === undefined ? undefined : oursThreads[o]!,
    ];
    if (theirs && mine) {
      addReplies(mine, theirs, minus(minus(replyKeys(theirs), replyKeys(b)), replyKeys(mine)));
      const gone = new Set<string>();
      const removed = minus(replyKeys(b), replyKeys(theirs));
      // Every reply gone, the first comment kept: stripping, not an edit. The replies stay, noted.
      const stripped = replyKeys(theirs).length === 0 && removed.length > 0;
      if (stripped && replyKeys(mine).length > 0)
        merged.notes.push({
          element: mine.place?.start.paragraph ?? null,
          text: everyReplyWords(b.thread.comments[0]!.text),
          kind: 'comment',
        });
      for (const key of stripped ? [] : removed) {
        const reply = mine.thread.comments
          .slice(1)
          .find((c) => !gone.has(c.id) && commentKey(c) === key);
        if (!reply) continue;
        gone.add(reply.id);
        LiveThreads.remove(doc, mine.thread.id, reply.id, AGENT_TEXT_ORIGIN);
        merged.repliesRemoved.push(removedReply(reply));
      }
      const resolved = theirs.thread.resolved;
      if (resolved !== b.thread.resolved && mine.thread.resolved === b.thread.resolved) {
        LiveThreads.resolve(doc, mine.thread.id, resolved, AGENT_TEXT_ORIGIN);
        merged.lines.push(
          `${resolved ? 'resolved' : 'reopened'} ${numberOf(mine)} ${mine.thread.id}`,
        );
      }
    } else if (mine) {
      // Never deleted by inference: resolved, as the file left it, unless someone changed it in LiveDoc since.
      if (wholeKey(mine.thread) === wholeKey(b.thread)) {
        if (resolveBySync(doc, mine.thread, input)) merged.threadsResolved++;
      } else if (!resolvedBySync(mine.thread, input.path)) {
        const quote = firstWords(b.thread.comments[0]!.text, MERGE_COMMENT_QUOTE_MAX);
        merged.notes.push({
          element: mine.place?.start.paragraph ?? null,
          text: `removed the comment "${quote}"`,
          kind: 'comment',
        });
      }
    } else if (theirs && wholeKey(theirs.thread) !== wholeKey(b.thread)) leaveOver(theirs);
  });

  const fileAdded = file.threads.filter((_, j) => ![...toFile.values()].includes(j));
  const oursAdded = oursThreads.filter((_, j) => ![...toOurs.values()].includes(j));
  const alike = pairThreads(fileAdded, oursAdded);
  let paragraphs: Map<Y.XmlElement, Y.XmlElement> | null = null;
  fileAdded.forEach((theirs, i) => {
    const o = alike.get(i);
    if (o !== undefined) {
      const mine = oursAdded[o]!;
      addReplies(mine, theirs, minus(replyKeys(theirs), replyKeys(mine)));
      return;
    }
    paragraphs ??= pairedParagraphs(file.paragraphs, ours.paragraphs);
    const begun = beginThread(input, tab, theirs, paragraphs);
    if (!begun) return leaveOver(theirs);
    merged.threads.push(begun.id);
    merged.lines.push(
      `commented ${ParagraphRefs.text(ours.paragraphs.indexOf(begun.paragraph) + 1)} ${begun.id}`,
    );
  });

  if (merged.threadsResolved > 0)
    merged.lines.push(
      `resolved ${merged.threadsResolved} comment thread${merged.threadsResolved === 1 ? '' : 's'}`,
    );
  const replies = merged.repliesRemoved.length;
  if (replies > 0) merged.lines.push(`removed ${replies} repl${replies === 1 ? 'y' : 'ies'}`);
  return merged;
}

/** The file's thread begun in the tab at the same characters of the paragraph its own pairs with; null when none. */
function beginThread(
  input: CommentsInput,
  tab: string,
  theirs: SideThread,
  paragraphs: ReadonlyMap<Y.XmlElement, Y.XmlElement>,
): { id: string; paragraph: Y.XmlElement } | null {
  const { start, end } = theirs.place!;
  const paragraph = paragraphs.get(start.paragraph);
  const comments = theirs.thread.comments;
  if (
    !paragraph ||
    comments.length > TEXT_DOCUMENT_THREAD_COMMENTS_MAX ||
    LiveThreads.read(input.doc).length >= TEXT_DOCUMENT_THREADS_MAX
  )
    return null;
  const anchor = carriedAnchor(stretchRead(theirs.place!), {
    start: paragraph,
    end: paragraphs.get(end.paragraph) ?? null,
  });
  const id = input.newId();
  const [first, ...replies] = comments;
  LiveThreads.begin(
    input.doc,
    {
      id,
      tab,
      start: anchor.start,
      end: anchor.end,
      quote: anchor.quote ?? theirs.thread.quote,
      comment: { ...first!, id: input.newId() },
    },
    AGENT_TEXT_ORIGIN,
  );
  for (const reply of replies)
    LiveThreads.reply(input.doc, id, { ...reply, id: input.newId() }, AGENT_TEXT_ORIGIN);
  if (theirs.thread.resolved) LiveThreads.resolve(input.doc, id, true, AGENT_TEXT_ORIGIN);
  return { id, paragraph };
}

// The level an update to a PDF document's live changes asks (docs/specs/035-pdf-documents/
// live-editing-and-storage.md "The room's op kinds"): the room judges a Participant's update by what it touches,
// never by what its sender says. Read by applying the update to the stored state and asking Yjs which roots it
// landed in; `marks`, `removed` and `stored` are judged by what they hold, before against after. A Participant changes
// only their own marks (marks.md "Share roles"): those carrying the adder key their session holds; and in `threads`
// only their own comments, as a text document's (comments.md "How a thread is kept"); a redaction mark is Editing's
// (redaction-and-protection.md "A redaction mark"), anyone's.
import type * as Y from 'yjs';
import { ownThreadChange, ownThreadStart, touchedRoots } from '@livedoc/live-updates';
import { canonical } from './canonical';
import { PDF_MAX_MARKS } from './limits';
import { PdfLiveChanges, type PdfRoot } from './live-changes';
import { Mark } from './mark';
import { PdfThreadStates } from './thread-states';
import { PdfThreads, type PdfThread } from './threads';

/**
 * The least level an update needs; that it changes a mark not its sender's own (`not_your_mark`); or that it stands on
 * changes the stored state lacks and cannot be judged.
 */
export type PdfLevelAsked = 'participate' | 'edit' | 'not_your_mark' | 'unreadable';

/** The roots Reviewing changes; of `removed`, only what was a mark of the stored file. */
export const PDF_REVIEWING_ROOTS = [
  'marks',
  'threads',
  'fieldValues',
  'recognised',
  'removed',
] as const satisfies readonly PdfRoot[];

type Held = Record<string, unknown>;

const kindOf = (entry: unknown): unknown =>
  typeof entry === 'object' && entry !== null && 'kind' in entry ? entry.kind : undefined;

/** A Participant may add or take back only what was a mark of the stored file. */
function removedAsksEdit(before: Held, after: Held): boolean {
  for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (canonical(before[id]) === canonical(after[id])) continue;
    for (const entry of [before[id], after[id]])
      if (entry !== undefined && kindOf(entry) !== 'mark') return true;
  }
  return false;
}

/** Whether an entry of `marks` carries `key`. */
const carries = (entry: unknown, key: string | null): boolean =>
  key !== null &&
  typeof entry === 'object' &&
  entry !== null &&
  'authorKey' in entry &&
  entry.authorKey === key;

/** Whether every mark added, changed or deleted carried `key` where it was and carries it where it is. */
function marksOwn(before: Held, after: Held, key: string | null): boolean {
  for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (canonical(before[id]) === canonical(after[id])) continue;
    for (const entry of [before[id], after[id]])
      if (entry !== undefined && !carries(entry, key)) return false;
  }
  return true;
}

/** Whether a redaction mark was added, changed or deleted: Editing's, whoever's it is. */
function redactionsChanged(before: Held, after: Held): boolean {
  for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (canonical(before[id]) === canonical(after[id])) continue;
    if (kindOf(before[id]) === 'redaction' || kindOf(after[id]) === 'redaction') return true;
  }
  return false;
}

/**
 * Whether the threads changed only as `key`'s holder may change them: no more than one a mark, each on a mark's id,
 * every change to a thread their own (comment-thread-owners.ts), every state given their own (thread-states.ts), a
 * thread begun with none; none for a session with no key.
 */
export function threadsOwn(
  before: readonly PdfThread[],
  after: readonly PdfThread[],
  key: string | null,
): boolean {
  if (key === null || after.length > PDF_MAX_MARKS) return false;
  const was = new Map(before.map((t) => [t.mark, t]));
  const now = new Set(after.map((t) => t.mark));
  for (const thread of before)
    if (!now.has(thread.mark) && thread.comments[0]!.author.key !== key) return false;
  for (const thread of after) {
    const held = was.get(thread.mark);
    if (
      held
        ? !ownThreadChange(held, thread, key) ||
          !PdfThreadStates.ownChange(held.states, thread.states, key)
        : !Mark.isId(thread.mark) || !ownThreadStart(thread, key) || thread.states.length > 0
    )
      return false;
  }
  return true;
}

/** A Participant may name the stored file once, as the tab names it; after that it must read as it did. */
function storedAsksEdit(doc: Y.Doc, before: Held, after: Held, tabBlob: string | null): boolean {
  if (canonical(before) === canonical(after)) return false;
  if (Object.keys(before).length > 0 || Object.keys(after).length !== 2) return true;
  const stored = PdfLiveChanges.stored(doc);
  return stored === null || stored.blob !== tabBlob;
}

/**
 * The least level `update` needs on the state `stored` makes. `tabBlob`: the stored file the tab names, the only
 * one a Participant's update may say the changes are on. `adderKey`: the sender's, which their own marks carry; none
 * owns nothing.
 */
export function pdfLevelAsked(
  stored: readonly Uint8Array[],
  update: Uint8Array,
  tabBlob: string | null,
  adderKey: string | null,
): PdfLevelAsked {
  const doc = PdfLiveChanges.load(stored);
  const storedRoot = doc.getMap<unknown>('stored');
  const removedRoot = doc.getMap<unknown>('removed');
  const marksRoot = doc.getMap<unknown>('marks');
  const marksBefore: Held = marksRoot.toJSON();
  const storedBefore: Held = storedRoot.toJSON();
  const removedBefore: Held = removedRoot.toJSON();
  const threadsRoot = doc.getMap<unknown>('threads');
  const threadsBefore = PdfThreads.read(doc);
  // Entries holding no comment, which no thread begun here leaves: one more of them asks an Editor.
  const hollowBefore = threadsRoot.size - threadsBefore.length;
  const touched = touchedRoots(doc, update);
  if (touched === 'unreadable') return 'unreadable';
  const reviewing: readonly string[] = PDF_REVIEWING_ROOTS;
  for (const name of touched) {
    if (name !== 'stored' && !reviewing.includes(name)) return 'edit';
  }
  if (removedAsksEdit(removedBefore, removedRoot.toJSON())) return 'edit';
  if (storedAsksEdit(doc, storedBefore, storedRoot.toJSON(), tabBlob)) return 'edit';
  // What is left of `removed` is a file's own mark changed or deleted: nobody's own.
  if (canonical(removedBefore) !== canonical(removedRoot.toJSON())) return 'not_your_mark';
  if (redactionsChanged(marksBefore, marksRoot.toJSON())) return 'edit';
  if (!marksOwn(marksBefore, marksRoot.toJSON(), adderKey)) return 'not_your_mark';
  if (touched.has('threads')) {
    const after = PdfThreads.read(doc);
    if (threadsRoot.size - after.length > hollowBefore) return 'edit';
    if (!threadsOwn(threadsBefore, after, adderKey)) return 'edit';
  }
  return 'participate';
}

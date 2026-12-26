// The level an update to a PDF document's live changes asks (docs/specs/035-pdf-documents/
// live-editing-and-storage.md "The room's op kinds"): the room judges a Participant's update by what it touches,
// never by what its sender says. Read by applying the update to the stored state and asking Yjs which roots it
// landed in; each entry of `marks`, `removed`, `fieldValues` and `recognised` is judged by what it holds and as the map it
// is, before against after, and must be one its reader reads. A Participant changes
// only their own marks (marks.md "Share roles"): those carrying the adder key their session holds; and in `threads`
// only their own comments, as a text document's (comments.md "How a thread is kept"); a redaction mark is Editing's
// (redaction-and-protection.md "A redaction mark"), anyone's.
import * as Y from 'yjs';
import { ownThreadChange, ownThreadStart, ThreadPlaces, touchedRoots } from '@livedoc/live-updates';
import { canonical } from './canonical';
import { FieldValue } from './field-value';
import { PDF_MAX_MARKS } from './limits';
import { PdfLiveChanges, type PdfRoot } from './live-changes';
import { Mark } from './mark';
import { PageName } from './page-name';
import { RecognisedPage } from './recognised-page';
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

/** What a root of entries held: each entry itself, and what it reads as. */
type Held = ReadonlyMap<string, { readonly entry: unknown; readonly reads: unknown }>;

const heldOf = (root: Y.Map<unknown>): Held =>
  new Map(
    [...root.entries()].map(([id, entry]) => [
      id,
      { entry, reads: entry instanceof Y.Map ? entry.toJSON() : entry },
    ]),
  );

/** An entry that an update added, changed, wrote again or deleted: what it read as before and what it holds after. */
type Changed = {
  readonly id: string;
  /** Before and after; undefined where there was or is none. */
  readonly reads: readonly unknown[];
  readonly after: unknown;
};

/**
 * The entries an update changed. One written again with the same values is another one, so it is among them: a change
 * on its way to the old one is lost, and values that stand in no map are read by nobody.
 */
function changedEntries(before: Held, after: Held): readonly Changed[] {
  return [...new Set([...before.keys(), ...after.keys()])].flatMap((id) => {
    const was = before.get(id);
    const is = after.get(id);
    if (was && is && was.entry === is.entry && canonical(was.reads) === canonical(is.reads))
      return [];
    return [{ id, reads: [was?.reads, is?.reads], after: is?.entry }];
  });
}

const kindOf = (entry: unknown): unknown =>
  typeof entry === 'object' && entry !== null && 'kind' in entry ? entry.kind : undefined;

/** Whether an entry of `marks` carries `key`. */
const carries = (entry: unknown, key: string | null): boolean =>
  key !== null &&
  typeof entry === 'object' &&
  entry !== null &&
  'authorKey' in entry &&
  entry.authorKey === key;

/**
 * Whether what an entry holds is read under its name, root by root of what Reviewing writes entry by entry: what no
 * reader reads is invisible to everyone and in nobody's reach.
 */
const READ_AS = {
  marks: (id, entry) => Mark.parse(entry)?.id === id,
  fieldValues: (id, entry) => FieldValue.parse(entry)?.field === id,
  recognised: (id, entry) => PageName.parse(id) !== null && RecognisedPage.read(entry) !== null,
} as const satisfies Partial<Record<PdfRoot, (id: string, entry: unknown) => boolean>>;

const isRead = (root: keyof typeof READ_AS, { id, after }: Changed): boolean =>
  after === undefined || (after instanceof Y.Map && READ_AS[root](id, after.toJSON()));

/**
 * Whether the threads changed only as `key`'s holder may change them: no more than one a mark, each on a mark's id,
 * every change to a thread their own (comment-thread-owners.ts), every state given their own (thread-states.ts), a
 * thread begun with none; whether its mark was flattened as it was; none for a session with no key.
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
    if (thread.flattened !== held?.flattened) return false;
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
function storedAsksEdit(
  doc: Y.Doc,
  before: object,
  after: object,
  tabBlob: string | null,
): boolean {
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
  const storedBefore = doc.getMap<unknown>('stored').toJSON();
  const held = (root: PdfRoot): Held => heldOf(doc.getMap<unknown>(root));
  const [removedBefore, marksBefore] = [held('removed'), held('marks')];
  const [filledBefore, recognisedBefore] = [held('fieldValues'), held('recognised')];
  const threadsBefore = PdfThreads.read(doc);
  const threadPlaces = ThreadPlaces.of(doc.getMap<Y.Map<unknown>>('threads'));
  const touched = touchedRoots(doc, update);
  if (touched === 'unreadable') return 'unreadable';
  const reviewing: readonly string[] = PDF_REVIEWING_ROOTS;
  for (const name of touched) {
    if (name !== 'stored' && !reviewing.includes(name)) return 'edit';
  }
  // Of `removed` a Participant changes nothing: what was a mark of the stored file is nobody's own, the rest Editing's.
  const removed = changedEntries(removedBefore, held('removed'));
  if (
    removed.some(({ reads }) =>
      reads.some((entry) => entry !== undefined && kindOf(entry) !== 'mark'),
    )
  )
    return 'edit';
  if (storedAsksEdit(doc, storedBefore, doc.getMap<unknown>('stored').toJSON(), tabBlob))
    return 'edit';
  if (removed.length > 0) return 'not_your_mark';
  const marks = changedEntries(marksBefore, held('marks'));
  if (marks.some(({ reads }) => reads.some((entry) => kindOf(entry) === 'redaction')))
    return 'edit';
  if (
    marks.some(({ reads }) =>
      reads.some((entry) => entry !== undefined && !carries(entry, adderKey)),
    )
  )
    return 'not_your_mark';
  const filled = changedEntries(filledBefore, held('fieldValues'));
  const recognised = changedEntries(recognisedBefore, held('recognised'));
  if (
    !marks.every((change) => isRead('marks', change)) ||
    !filled.every((change) => isRead('fieldValues', change)) ||
    !recognised.every((change) => isRead('recognised', change))
  )
    return 'edit';
  if (touched.has('threads')) {
    if (!threadsOwn(threadsBefore, PdfThreads.read(doc), adderKey)) return 'edit';
    const threads = doc.getMap<Y.Map<unknown>>('threads');
    if (adderKey === null || !ThreadPlaces.kept(threadPlaces, threads, adderKey)) return 'edit';
  }
  return 'participate';
}

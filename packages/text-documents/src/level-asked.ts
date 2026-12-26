// The level an update to a text document asks (docs/specs/034-text-documents/review.md "How a comment is kept"): the
// room judges a Participant's update by what it touches, never by what its sender says. Only `threads`, and in it only
// what is the sender's own: comments carrying its adder key added, edited or removed (the first removing its thread),
// threads begun with one, any thread resolved or reopened, its own key added to or taken from a reaction; and in the
// document tabs' bodies only its own suggestions ("How a suggestion is kept"), the writing reading the same with them
// rejected; and in `media` only new media its own suggested pictures name. Read by applying the update to the stored
// state, the threads, bodies and media before against after.
import * as Y from 'yjs';
import { MAX_IMAGE_BYTES } from '@livedoc/api-schema';
import {
  ownThreadChange,
  ownThreadStart,
  ThreadPlaces,
  touchedRoots,
  type CommentThreadsRoot,
} from '@livedoc/live-updates';
import {
  LiveThreads,
  TEXT_DOCUMENT_THREADS_MAX,
  THREADS_MAP,
  type TextDocumentThread,
} from './live/live-threads';
import { BODY_FRAGMENT, tabFragmentName } from './live/live-root';
import {
  LiveSuggestions,
  SUGGESTION_ID_MAX,
  TEXT_DOCUMENT_SUGGESTIONS_MAX,
} from './live/live-suggestions';
import { liveTabIds } from './live/live-tabs';
import { liveStoryIds, STORY_PREFIX } from './live/live-stories';
import { liveMediaOf } from './live/live-read';
import { LiveShape } from './live/live-shape';
import { leavesTheirs } from './live/live-suggestions-theirs';
import {
  DELETION_MARK,
  FOOTNOTE,
  INSERTION_MARK,
  MEDIA_MAP,
  PARAGRAPH,
  PARAGRAPH_FORMAT_CHANGE,
  PICTURE,
  TABLE,
  TABLE_PARTS,
} from './live/live-names';
import { TextDocumentState } from './text-document-state';

/** The least level an update needs, or that it stands on changes the stored state lacks and cannot be judged. */
export type TextDocumentLevelAsked = 'participate' | 'edit' | 'unreadable';

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean =>
  a.byteLength === b.byteLength && a.every((byte, i) => byte === b[i]);

/** Whether a thread's change is the sender's to make: its anchor as it was, its comments as theirs to change. */
function ownChange(before: TextDocumentThread, after: TextDocumentThread, key: string): boolean {
  if (before.tab !== after.tab || before.quote !== after.quote) return false;
  if (before.suggestion !== after.suggestion) return false;
  if (!sameBytes(before.start, after.start) || !sameBytes(before.end, after.end)) return false;
  return ownThreadChange(before, after, key);
}

/** Whether a thread begun by the sender is theirs, open and anchored. */
const ownStart = (thread: TextDocumentThread, key: string): boolean =>
  (thread.suggestion === undefined || thread.suggestion.length <= SUGGESTION_ID_MAX) &&
  thread.start.byteLength > 0 &&
  thread.end.byteLength > 0 &&
  ownThreadStart(thread, key);

/**
 * The least level `update` needs on the state `stored` makes, sent by a session holding `adderKey` (none: it may
 * read, never comment).
 */
export function textDocumentLevelAsked(
  stored: readonly Uint8Array[],
  update: Uint8Array,
  adderKey: string | null,
): TextDocumentLevelAsked {
  const doc = TextDocumentState.loadStanding(stored);
  const before = new Map(LiveThreads.read(doc).map((t) => [t.id, t]));
  const threads: CommentThreadsRoot = doc.getMap(THREADS_MAP);
  const places = ThreadPlaces.of(threads);
  const bodies = new Set(liveTabIds(doc).map(tabFragmentName)).add(BODY_FRAGMENT);
  const touched = touchedRoots(doc, update);
  if (touched === 'unreadable') return 'unreadable';
  // A header's, footer's or note's writing is judged as a body's (review.md "How a suggestion is kept"): the stories
  // the document names once the update is in; a fragment nothing names is no writing of its own.
  for (const id of liveStoryIds(doc)) bodies.add(`${STORY_PREFIX}${id}`);
  if ([...touched].some((root) => root !== THREADS_MAP && root !== MEDIA_MAP && !bodies.has(root)))
    return 'edit';
  if (adderKey === null) return 'edit';
  if (touched.has(MEDIA_MAP) && !ownMedia(stored, update, doc, bodies, adderKey)) return 'edit';
  if (
    touched.has(THREADS_MAP) &&
    !(
      ThreadPlaces.kept(places, threads, adderKey) &&
      ownThreads(before, LiveThreads.read(doc), adderKey)
    )
  )
    return 'edit';
  const writing = [...touched].filter((root) => bodies.has(root));
  if (writing.length > 0 && !ownSuggestions(stored, update, doc, writing, adderKey)) return 'edit';
  return 'participate';
}

/** Whether the threads changed only as the sender may change them. */
function ownThreads(
  before: ReadonlyMap<string, TextDocumentThread>,
  after: readonly TextDocumentThread[],
  adderKey: string,
): boolean {
  if (after.length > TEXT_DOCUMENT_THREADS_MAX) return false;
  const now = new Map(after.map((t) => [t.id, t]));
  for (const [id, thread] of before)
    if (!now.has(id) && thread.comments[0]!.author.key !== adderKey) return false;
  for (const thread of after) {
    const was = before.get(thread.id);
    if (was ? !ownChange(was, thread, adderKey) : !ownStart(thread, adderKey)) return false;
  }
  return true;
}

/**
 * Whether the writing changed only by the sender's own suggestions (review.md "How a suggestion is kept"): each touched
 * body holds nothing new that is not on the list of what the writing may hold, leaves what is not theirs where it was,
 * and reads the same before and after once their suggestions are rejected as Reject does it; and the document holds no
 * more suggestions than it may, none of theirs under the id of somebody else's. Last, since rejecting changes `after`.
 */
function ownSuggestions(
  stored: readonly Uint8Array[],
  update: Uint8Array,
  after: ReturnType<typeof TextDocumentState.load>,
  roots: readonly string[],
  adderKey: string,
): boolean {
  const before = TextDocumentState.loadStanding(stored);
  const known = new Set(liveStoryIds(before).map((id) => `${STORY_PREFIX}${id}`));
  const isNewNote = (root: string) => root.startsWith(STORY_PREFIX) && !known.has(root);
  const writers = new Set(Y.decodeUpdate(update).structs.map((struct) => struct.id.client));
  for (const root of roots) {
    const was = before.getXmlFragment(root);
    const now = after.getXmlFragment(root);
    if (!LiveSuggestions.ownMarksWellFormed(now, adderKey)) return false;
    if (bringsFaults(was, now)) return false;
    if (!leavesTheirs(was, now, adderKey, writers)) return false;
    // A note new in the update, named only by the sender's own suggested footnotes, is theirs whole: what is left with
    // their suggestions rejected is its empty paragraphs (review.md "Headers, footers and notes").
    if (isNewNote(root) && !ownNewNote(after, root.slice(STORY_PREFIX.length), now, adderKey))
      return false;
  }
  if (!ownIds(after, adderKey)) return false;
  const count = LiveSuggestions.count(after);
  if (count > TEXT_DOCUMENT_SUGGESTIONS_MAX && count > LiveSuggestions.count(before)) return false;
  return roots.every((root) => {
    if (isNewNote(root)) return true;
    const [was, now] = [before.getXmlFragment(root), after.getXmlFragment(root)];
    LiveSuggestions.rejectOwn(was, adderKey);
    LiveSuggestions.rejectOwn(now, adderKey);
    return LiveSuggestions.reading(was) === LiveSuggestions.reading(now);
  });
}

/** Whether a writing holds something not on the list of what it may hold that it did not hold before. */
function bringsFaults(before: Y.XmlFragment, after: Y.XmlFragment): boolean {
  const now = LiveShape.faults(after);
  if (now.length === 0) return false;
  const held = new Set(LiveShape.faults(before));
  return now.some((fault) => !held.has(fault));
}

/** Whether no suggestion's id is carried by the sender's marks and by somebody else's. */
function ownIds(doc: Y.Doc, adderKey: string): boolean {
  const own = new Set<string>();
  const others = new Set<string>();
  for (const { id, author } of LiveSuggestions.marks(doc))
    (author.key === adderKey ? own : others).add(id);
  return [...own].every((id) => !others.has(id));
}

/**
 * Whether what a new note leaves once its author's suggestions are rejected holds no words and nobody's suggestion:
 * nothing, or one empty paragraph, whatever its look (a note's own size, page-layout.md "Footnotes").
 */
function isEmptyNote(reading: string): boolean {
  const blocks = JSON.parse(reading) as readonly {
    element?: string;
    attributes?: object;
    children?: unknown[];
  }[];
  return blocks.every(
    ({ element, attributes, children }, index) =>
      index === 0 &&
      element === PARAGRAPH &&
      children?.length === 0 &&
      ![INSERTION_MARK, DELETION_MARK, PARAGRAPH_FORMAT_CHANGE].some(
        (mark) => mark in (attributes ?? {}),
      ),
  );
}

/** What is written in plainly where one's own suggestion put it in: a table, its rows and its cells. */
const WRITTEN_IN_PLAINLY = new Set<string>([TABLE, ...TABLE_PARTS]);

/**
 * Whether an object in the line is the sender's own suggestion: by its own mark, or, where it carries none, as part of
 * their own suggested table, row or cell round it (review.md "Inside a suggested block", "Rows and columns").
 */
function ownObject(object: Y.XmlElement, adderKey: string): boolean {
  const mark = object.getAttribute(INSERTION_MARK) as unknown;
  if (mark !== undefined) return LiveSuggestions.isOwnMark(mark, adderKey);
  for (let around = object.parent; around instanceof Y.XmlElement; around = around.parent)
    if (
      WRITTEN_IN_PLAINLY.has(around.nodeName) &&
      LiveSuggestions.isOwnMark(around.getAttribute(INSERTION_MARK) as unknown, adderKey)
    )
      return true;
  return false;
}

/** Whether a note new in the update is named only by the sender's own suggested footnotes and holds only theirs. */
function ownNewNote(doc: Y.Doc, story: string, note: Y.XmlFragment, adderKey: string): boolean {
  const marks = liveTabIds(doc).flatMap(
    (tab) =>
      [
        ...doc
          .getXmlFragment(tabFragmentName(tab))
          .createTreeWalker(
            (n) =>
              n instanceof Y.XmlElement &&
              n.nodeName === FOOTNOTE &&
              n.getAttribute('story') === story,
          ),
      ] as Y.XmlElement[],
  );
  if (marks.length === 0 || !marks.every((m) => ownObject(m, adderKey))) return false;
  return isEmptyNote(LiveSuggestions.ownRejected(note, adderKey));
}

/** The media keys the pictures of the sender's own suggested insertion name, in the bodies. */
function ownPictureMedia(doc: Y.Doc, bodies: ReadonlySet<string>, adderKey: string): Set<string> {
  const keys = new Set<string>();
  for (const root of bodies)
    for (const node of doc
      .getXmlFragment(root)
      .createTreeWalker((n) => n instanceof Y.XmlElement && n.nodeName === PICTURE)) {
      const picture = node as Y.XmlElement;
      const key = picture.getAttribute('media') as unknown;
      if (ownObject(picture, adderKey) && typeof key === 'string') keys.add(key);
    }
  return keys;
}

/**
 * Whether the media changed only as the sender may change it (review.md "How a suggestion is kept"): each key the update
 * writes is new, reads as media within the upload cap, and is named by a picture of the sender's own suggested
 * insertion in the writing after the update.
 */
function ownMedia(
  stored: readonly Uint8Array[],
  update: Uint8Array,
  after: Y.Doc,
  bodies: ReadonlySet<string>,
  adderKey: string,
): boolean {
  const replay = TextDocumentState.loadStanding(stored);
  const media = replay.getMap<unknown>(MEDIA_MAP);
  const held = new Set(media.keys());
  const written = new Set<string>();
  media.observe((event) => {
    for (const key of event.keysChanged as Set<string>) written.add(key);
  });
  Y.applyUpdate(replay, update);
  const named = ownPictureMedia(after, bodies, adderKey);
  for (const key of written) {
    if (held.has(key) || !named.has(key)) return false;
    const value = liveMediaOf(after, key);
    if (!value || (value.bytes && value.bytes.byteLength > MAX_IMAGE_BYTES)) return false;
  }
  return true;
}

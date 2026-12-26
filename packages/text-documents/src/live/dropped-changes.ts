// What a text document keeps of a change the room refused (docs/specs/034-text-documents/live-editing-and-storage.md
// "Refused edits"): the changes made after it point at the writing as it is now, and the words that went with it are
// read for their author, who copies them where they please.
import {
  CarriedUpdates,
  lostItems,
  lostWriting,
  type CarriedPlace,
  type ClockRange,
} from '@livedoc/live-updates';
import * as Y from 'yjs';

// A thread's anchor: the stretch's start and end as encoded relative positions (live-threads.ts).
const ANCHOR_KEYS: ReadonlySet<string> = new Set(['start', 'end']);
// A comment's words.
const TEXT_KEY = 'text';

export const DroppedTextChanges = {
  /** A thread's anchor, pointing at the writing as it was carried; any other value as it is. */
  carriedValue: (value: unknown, key: string, place: CarriedPlace): unknown =>
    ANCHOR_KEYS.has(key) && value instanceof Uint8Array
      ? CarriedUpdates.position(value, place)
      : value,

  /** The words that went with the changes the room will never hold: the writing's, then the comments'. */
  words: (live: Y.Doc, lost: readonly ClockRange[]): string[] => {
    const comments = [...lostItems(live, lost)].flatMap(({ item }) =>
      item.parentSub === TEXT_KEY && item.content instanceof Y.ContentAny
        ? item.content.arr.filter((text): text is string => typeof text === 'string' && text !== '')
        : [],
    );
    return [...lostWriting(live, lost), ...comments];
  },
} as const;

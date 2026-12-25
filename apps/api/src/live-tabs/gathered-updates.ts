// A live tab's updates between their relay and their one stored row (docs/specs/006-document/kinds-outside-the-canvas.md
// "Live state"): what arrives within ROOM_GATHERS_MS is kept here, merged, with who is still to be told it is stored.
import type { LiveTabAuthor } from './room-live-tabs';

/**
 * How long a room gathers before it stores (default). Long enough that a person's typing is a few rows a second, short
 * of the 500 ms after which a page keeps its own copy. Safe range 250 to 1,000, well under the page's wait for its
 * confirmation (ROOM_SEQUENCE_ACK_TIMEOUT_MS).
 */
export const ROOM_GATHERS_MS = 400;
/** Bytes at which it stores at once, so a crowd's changes never outgrow a row. */
export const ROOM_GATHERS_BYTES = 256 * 1024;

export type LiveTabPlace = { readonly documentId: string; readonly tabId: string };

/** An update that adds and deletes nothing, as Yjs writes one: no client's structs, no deletions. */
export const changesNothing = (update: Uint8Array): boolean =>
  update.byteLength === 2 && update[0] === 0 && update[1] === 0;

export class GatheredUpdates {
  readonly place: LiveTabPlace;
  /** Everything gathered, as one update. */
  update: Uint8Array;
  /** The same by who wrote it, for the record of who changed what. */
  readonly byAuthor = new Map<string, { author: LiveTabAuthor; update: Uint8Array }>();
  /** Told, in the order they came, once the row has landed. */
  readonly confirm: (() => void)[] = [];
  private readonly merge: (updates: Uint8Array[]) => Uint8Array;

  constructor(place: LiveTabPlace, merge: (updates: Uint8Array[]) => Uint8Array) {
    this.place = place;
    this.merge = merge;
    this.update = merge([]);
  }

  /** What the tab would be asked to store with `update` added. */
  with(update: Uint8Array): Uint8Array {
    return this.confirm.length === 0 ? update : this.merge([this.update, update]);
  }

  add(update: Uint8Array, author: LiveTabAuthor, confirm: () => void): void {
    this.update = this.with(update);
    const key = JSON.stringify([author.key, author.name, author.color]);
    const theirs = this.byAuthor.get(key);
    this.byAuthor.set(key, {
      author,
      update: theirs ? this.merge([theirs.update, update]) : update,
    });
    this.confirm.push(confirm);
  }
}

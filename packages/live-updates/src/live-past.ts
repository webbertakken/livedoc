// What a live state holds of its past (docs/specs/006-document/kinds-outside-the-canvas.md "What a reader receives of
// the past"): Yjs keeps every deleted word, for the versions are drawn from the state. A reader who may not see them
// receives the state or an update without. Every id stays, so what such a reader writes goes on merging with the state
// the room keeps whole.
import * as Y from 'yjs';
import type { DeleteSet } from './versions/version-snapshots';
import {
  deletionsOfUpdate,
  structsOf,
  withoutDeletedContent,
  type Struct,
} from './without-deleted-content';

/** Whether an item stands, however deep, in one of the document's roots of these names. */
const standsIn = (roots: readonly string[]) => (item: Y.Item) => {
  let type = item.parent as Y.AbstractType<unknown>;
  while (type._item) type = type._item.parent as Y.AbstractType<unknown>;
  return roots.includes(Y.findRootTypeKey(type));
};

/** How much of a struct the set deletes. */
function deletedOf({ id, length }: Struct, deleted: DeleteSet): 'none' | 'part' | 'whole' {
  const end = id.clock + length;
  for (const { clock, len } of deleted.clients.get(id.client) ?? [])
    if (clock < end && clock + len > id.clock)
      return clock <= id.clock && clock + len >= end ? 'whole' : 'part';
  return 'none';
}

export const LivePast = {
  /**
   * The state holding nothing that was deleted, or, with `roots`, nothing that was deleted in those. A document is
   * built for it, since the updates alone do not say everything that is gone: part of a longer piece, a value that
   * lost to one set at the same time, what was written into something deleted meanwhile.
   */
  cleared: (state: Uint8Array, roots?: readonly string[]): Uint8Array => {
    const doc = new Y.Doc({ gc: true, ...(roots ? { gcFilter: standsIn(roots) } : {}) });
    try {
      // What is dropped unread first is never built, so memory follows what stands, not how often it was rewritten.
      Y.applyUpdate(doc, roots ? state : withoutDeletedContent(state));
      return Y.encodeStateAsUpdate(doc);
    } finally {
      doc.destroy();
    }
  },

  /** The state holding nothing of these roots, neither what stands in them nor what was deleted. */
  withoutRoots: (state: Uint8Array, roots: readonly string[]): Uint8Array => {
    const doc = new Y.Doc({ gc: true, gcFilter: standsIn(roots) });
    try {
      Y.applyUpdate(doc, state);
      doc.transact(() => {
        for (const root of roots) doc.getMap(root).clear();
      });
      return Y.encodeStateAsUpdate(doc);
    } finally {
      doc.destroy();
    }
  },

  /**
   * One update without what it deletes of its own writing (somebody typed and took back offline); the update itself
   * when it takes nothing back, and null when only the state can tell: part of a longer piece is deleted.
   */
  clearedUpdate: (update: Uint8Array): Uint8Array | null => {
    const deleted = deletionsOfUpdate(update);
    if (deleted.clients.size === 0) return update;
    let some = false;
    for (const { reader } = structsOf(update); reader.curr !== null; reader.next()) {
      const part = deletedOf(reader.curr, deleted);
      if (part === 'part') return null;
      some ||= part === 'whole';
    }
    return some ? withoutDeletedContent(update) : update;
  },
} as const;

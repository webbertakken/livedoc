// Which deleted text a live tab's state may let go of (docs/specs/034-text-documents/live-editing-and-storage.md
// "Thinning"), worked out on delete sets and state vectors alone, without a document.
import * as Y from 'yjs';
import {
  deleteRange,
  VersionSnapshots,
  type DeleteSet,
  type UndoStep,
} from '@livedoc/live-updates';

/** A kept version as the room holds it: what it had written, and the deletions it adds over the one before. */
export type KeptVersion = {
  readonly term: number;
  readonly stateVector: Uint8Array;
  readonly deletions: Uint8Array;
};

/** Every id a state vector covers, as ranges. */
function writtenBy(stateVector: Uint8Array): DeleteSet {
  const written = VersionSnapshots.union([]);
  for (const [client, clock] of Y.decodeStateVector(stateVector))
    if (clock > 0) written.clients.set(client, [deleteRange(0, clock)]);
  return written;
}

/**
 * The deletions whose content may go: those `settled` (held by the compaction before), less whatever a version shows
 * (`versions`, oldest first) and whatever was deleted since an open notification window began (`windows`: what each
 * held deleted as it began).
 */
export function droppableDeletions({
  settled,
  versions,
  windows,
}: {
  settled: DeleteSet;
  versions: readonly KeptVersion[];
  windows: readonly DeleteSet[];
}): DeleteSet {
  let drop = settled;
  const deletedBy = new Map<number, DeleteSet>();
  for (const version of versions) {
    const earlier = deletedBy.get(version.term);
    const own = VersionSnapshots.decodeDeletions(version.deletions);
    const deleted = VersionSnapshots.union(earlier ? [earlier, own] : [own]);
    deletedBy.set(version.term, deleted);
    drop = VersionSnapshots.minus(
      drop,
      VersionSnapshots.minus(writtenBy(version.stateVector), deleted),
    );
  }
  for (const before of windows)
    drop = VersionSnapshots.minus(drop, VersionSnapshots.minus(drop, before));
  return drop;
}

/** Whether a change's undo step would have to write again text the state no longer holds. */
export function textNoLongerKept(state: Uint8Array, step: UndoStep): boolean {
  const wanted = VersionSnapshots.minus(step.deletions, step.insertions);
  let gone = false;
  // Visited struct by struct; the rewrite itself is not wanted.
  Y.convertUpdateFormat(
    state,
    (struct) => {
      // Dropped text is an item holding its length alone, or, inside a dropped element, a collected range.
      if (
        struct instanceof Y.GC ||
        (struct instanceof Y.Item && struct.content instanceof Y.ContentDeleted)
      ) {
        const { client, clock } = struct.id;
        gone ||= (wanted.clients.get(client) ?? []).some(
          (range) => clock < range.clock + range.len && range.clock < clock + struct.length,
        );
      }
      return struct;
    },
    Y.UpdateDecoderV1,
    Y.UpdateEncoderV1,
  );
  return gone;
}

// A live state as a reader or an edit needs it (docs/specs/034-text-documents/live-editing-and-storage.md "What the
// room loads"): the same update with its deleted content dropped, rewritten struct by struct, so no document is built
// and memory does not follow the history. Every id stays, so the state vector and the delete set are the state's own,
// and an update made on the result applies to the whole state.
import { createDecoder } from 'lib0/decoding';
import * as Y from 'yjs';
import { StructWriter } from './struct-writer';
import type { DeleteSet } from './versions/version-snapshots';

export type Struct = Y.Item | Y.GC | Y.Skip;

export const structsOf = (update: Uint8Array) => {
  const decoder = new Y.UpdateDecoderV1(createDecoder(update));
  return { decoder, reader: new Y.LazyStructReader(decoder, false) };
};

/** An update's delete set, read without holding its structs. */
export function deletionsOfUpdate(update: Uint8Array): DeleteSet {
  const { decoder, reader } = structsOf(update);
  while (reader.curr !== null) reader.next();
  return Y.readDeleteSet(decoder);
}

/** How much of a struct the set deletes; a set's ranges are sorted and merged, so one range tells. */
export function deletedShare(ds: DeleteSet, { id, length }: Struct): 'none' | 'part' | 'whole' {
  const ranges = ds.clients.get(id.client) ?? [];
  const end = id.clock + length;
  // The first range that ends past the struct's start.
  let low = 0;
  let high = ranges.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    const range = ranges[middle]!;
    if (range.clock + range.len > id.clock) high = middle;
    else low = middle + 1;
  }
  const range = ranges[low];
  if (!range || range.clock >= end) return 'none';
  return range.clock <= id.clock && range.clock + range.len >= end ? 'whole' : 'part';
}

const coversWhole = (ds: DeleteSet, struct: Struct): boolean =>
  deletedShare(ds, struct) === 'whole';

/** The ids of the structs collected so far, which whatever stands on one of them goes with. */
class Collected {
  private readonly ranges = new Map<number, { from: number; to: number }[]>();

  add({ id, length }: Struct): void {
    const list = this.ranges.get(id.client) ?? [];
    const last = list.at(-1);
    if (last && last.to === id.clock) last.to += length;
    else list.push({ from: id.clock, to: id.clock + length });
    this.ranges.set(id.client, list);
  }

  // A client's structs are read in clock order, so its ranges are sorted.
  has(id: Y.ID | null): boolean {
    if (!id) return false;
    const list = this.ranges.get(id.client) ?? [];
    let low = 0;
    let high = list.length - 1;
    while (low <= high) {
      const middle = (low + high) >> 1;
      const range = list[middle]!;
      if (id.clock < range.from) high = middle - 1;
      else if (id.clock >= range.to) low = middle + 1;
      else return true;
    }
    return false;
  }
}

/**
 * The update without the content of what `drop` deletes (default: everything it deletes). A deleted item keeps its
 * place with its length alone; what was inside a deleted element, or stands on such a thing, becomes a collected
 * range, as Yjs's own collection leaves it, neighbouring ranges as one.
 */
export function withoutDeletedContent(update: Uint8Array, drop?: DeleteSet): Uint8Array {
  const state = deletionsOfUpdate(update);
  const dropped = drop ?? state;
  // The deleted elements and texts, found first: a child may be read before its parent.
  const emptied = new Set<string>();
  for (const { reader } = structsOf(update); reader.curr !== null; reader.next()) {
    const struct = reader.curr;
    if (
      struct instanceof Y.Item &&
      struct.content instanceof Y.ContentType &&
      coversWhole(dropped, struct)
    )
      emptied.add(`${struct.id.client}:${struct.id.clock}`);
  }
  const collected = new Collected();
  const standing = (struct: Struct): Struct => {
    if (struct instanceof Y.GC) collected.add(struct);
    if (!(struct instanceof Y.Item)) return struct;
    // Read from an update, an item's parent is its id, its root type's name, or nothing (taken from a neighbour).
    const parent = struct.parent instanceof Y.ID ? struct.parent : null;
    if (
      (parent && (emptied.has(`${parent.client}:${parent.clock}`) || collected.has(parent))) ||
      collected.has(struct.origin) ||
      collected.has(struct.rightOrigin)
    ) {
      collected.add(struct);
      return new Y.GC(struct.id, struct.length);
    }
    if (coversWhole(dropped, struct)) struct.content = new Y.ContentDeleted(struct.length);
    return struct;
  };
  const { decoder, reader } = structsOf(update);
  const writer = new StructWriter();
  for (; reader.curr !== null; reader.next()) writer.add(standing(reader.curr));
  const { arr, pos } = decoder.restDecoder;
  return writer.finish(arr.subarray(pos));
}

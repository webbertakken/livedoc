// Changes made again under fresh ids (docs/specs/006-document/kinds-outside-the-canvas.md "Whose id a change is
// under"): what a browser wrote that the room lacks, or holds otherwise, keeps its content and its place and gets a
// client id nobody has used. The room then takes it as the new writing it is.
import * as Y from 'yjs';
import * as encoding from 'lib0/encoding';
import type { Struct } from '../without-deleted-content';
import { VersionSnapshots, deleteRange, type DeleteSet } from '../versions/version-snapshots';
import { changeEnds, readBeside, structEnd, structsByClient } from './held-changes';

/** A stretch of one client's clocks, and the client id it is made again under, from clock 0. */
type Remade = { readonly from: number; readonly to: number; readonly client: number };

type Place = (id: Y.ID) => Y.ID;

const freshClient = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;

/** Relative positions kept as bytes inside content (a comment's anchor) follow the changes they stand on. */
function placedBytes(bytes: Uint8Array, place: Place): Uint8Array {
  let position: Y.RelativePosition;
  try {
    position = Y.decodeRelativePosition(bytes);
  } catch {
    return bytes;
  }
  // Other bytes may decode as a position too, but are not written back as they were.
  if (Y.encodeRelativePosition(position).join() !== bytes.join()) return bytes;
  const { type, tname, item, assoc } = position;
  return Y.encodeRelativePosition(
    new Y.RelativePosition(type && place(type), tname, item && place(item), assoc),
  );
}

// An anchor's bytes: a kind, two numbers of at most 8 bytes and a side. A longer value is no position by item.
const POSITION_BYTES_MAX = 24;

function placedValue(value: unknown, place: Place): unknown {
  if (value instanceof Uint8Array)
    return value.byteLength <= POSITION_BYTES_MAX ? placedBytes(value, place) : value;
  if (Array.isArray(value)) return value.map((each) => placedValue(each, place));
  if (typeof value === 'object' && value !== null)
    return Object.fromEntries(
      Object.entries(value).map(([key, each]) => [key, placedValue(each, place)]),
    );
  return value;
}

function placedContent(content: Y.Item['content'], place: Place): Y.Item['content'] {
  if (content instanceof Y.ContentAny)
    return new Y.ContentAny(content.arr.map((value: unknown) => placedValue(value, place)));
  if (content instanceof Y.ContentBinary)
    return new Y.ContentBinary(placedValue(content.content, place) as Uint8Array);
  return content;
}

/** The part of a struct between two clocks, under its new id and after its neighbours' new ids. Takes the struct. */
function remadeStruct(struct: Struct, from: number, to: number, place: Place): Struct {
  const start = Math.max(from, struct.id.clock);
  const length = Math.min(to, structEnd(struct)) - start;
  const id = place(Y.createID(struct.id.client, start));
  if (struct instanceof Y.Skip) return new Y.Skip(id, length);
  if (!(struct instanceof Y.Item)) return new Y.GC(id, length);
  const cut = start - struct.id.clock;
  const content = cut > 0 ? struct.content.splice(cut) : struct.content;
  if (content.getLength() > length) content.splice(length);
  const origin = cut > 0 ? Y.createID(struct.id.client, start - 1) : struct.origin;
  const parent = struct.parent as unknown;
  return new Y.Item(
    id,
    null,
    origin && place(origin),
    null,
    struct.rightOrigin && place(struct.rightOrigin),
    (parent instanceof Y.ID ? place(parent) : parent) as Y.Item['parent'],
    struct.parentSub,
    placedContent(content, place),
  );
}

// Never between the halves of a surrogate pair, which Yjs would write as two unreadable characters.
function wholeCharacter(structs: readonly Struct[], clock: number): number {
  const struct = structs.find((each) => each.id.clock < clock && clock < structEnd(each));
  if (!(struct instanceof Y.Item) || !(struct.content instanceof Y.ContentString)) return clock;
  const unit = struct.content.str.charCodeAt(clock - struct.id.clock);
  return unit >= 0xdc00 && unit <= 0xdfff ? clock - 1 : clock;
}

/** The deletions the room lacks: of what is made again, on its new clocks; of anything else, where it is written. */
function remadeDeletions(
  missing: DeleteSet,
  remade: ReadonlyMap<number, Remade>,
  heldEnds: ReadonlyMap<number, number>,
): DeleteSet {
  const ds = Y.createDeleteSet();
  const add = (client: number, from: number, to: number) => {
    if (from >= to) return;
    const ranges = ds.clients.get(client) ?? [];
    ranges.push(deleteRange(from, to - from));
    ds.clients.set(client, ranges);
  };
  for (const [client, ranges] of missing.clients) {
    const again = remade.get(client);
    const written = heldEnds.get(client) ?? 0;
    for (const { clock, len } of ranges) {
      const end = clock + len;
      add(client, clock, Math.min(end, written, again?.from ?? end));
      if (!again) continue;
      add(
        again.client,
        Math.max(clock, again.from) - again.from,
        Math.min(end, again.to) - again.from,
      );
      add(client, Math.max(clock, again.to), Math.min(end, written));
    }
  }
  return Y.mergeDeleteSets([ds]);
}

function encoded(clients: ReadonlyMap<number, readonly Struct[]>, ds: DeleteSet): Uint8Array {
  const encoder = new Y.UpdateEncoderV1();
  const rest = encoder.restEncoder;
  encoding.writeVarUint(rest, clients.size);
  for (const [client, structs] of clients) {
    encoding.writeVarUint(rest, structs.length);
    encoder.writeClient(client);
    encoding.writeVarUint(rest, structs[0]!.id.clock);
    for (const struct of structs) struct.write(encoder, 0);
  }
  encoding.writeVarUint(rest, ds.clients.size);
  for (const [client, ranges] of ds.clients) {
    encoder.resetDsCurVal();
    encoding.writeVarUint(rest, client);
    encoding.writeVarUint(rest, ranges.length);
    for (const { clock, len } of ranges) {
      encoder.writeDsClock(clock);
      encoder.writeDsLen(len);
    }
  }
  return encoder.toUint8Array();
}

/**
 * What this browser wrote that the room lacks or holds otherwise, as an update under fresh ids for the state `held`.
 * `mine`: everything this browser holds beyond some state it shared with the room. `own`: the first clock past what
 * was written here, by each client id it was written under; changes under any other id are left to whoever made them.
 * `refused`: the ids the room refused, under which what is gone from `held` was something else.
 */
export function changesMadeAgain(
  held: Uint8Array,
  mine: Uint8Array,
  own: ReadonlyMap<number, number>,
  { refused, fresh = freshClient }: { refused?: ReadonlySet<number>; fresh?: () => number } = {},
): Uint8Array {
  const heldRead = Y.decodeUpdate(held);
  const heldStructs = structsByClient(heldRead.structs);
  const heldEnds = changeEnds(held);
  const { structs, ds } = Y.decodeUpdate(mine);
  const written = structsByClient(structs);
  const used = new Set([...heldEnds.keys(), ...written.keys()]);
  const unused = (): number => {
    let client = fresh();
    while (used.has(client)) client = fresh();
    used.add(client);
    return client;
  };
  const remade = new Map<number, Remade>();
  for (const [client, theirs] of written) {
    const to = own.get(client);
    if (to === undefined) continue;
    const { adds, otherwise } = readBeside(
      heldStructs.get(client) ?? [],
      theirs,
      refused?.has(client) ? 'otherwise' : 'same',
    );
    const first = Math.min(adds ?? to, otherwise ?? to);
    if (first < to)
      remade.set(client, { from: wholeCharacter(theirs, first), to, client: unused() });
  }
  const place: Place = (id) => {
    const again = remade.get(id.client);
    return again && id.clock >= again.from && id.clock < again.to
      ? Y.createID(again.client, id.clock - again.from)
      : id;
  };
  const clients = new Map<number, Struct[]>();
  for (const [client, { from, to, client: again }] of remade)
    clients.set(
      again,
      written
        .get(client)!
        .filter((struct) => structEnd(struct) > from && struct.id.clock < to)
        .map((struct) => remadeStruct(struct, from, to, place)),
    );
  const missing = VersionSnapshots.minus(ds, heldRead.ds);
  return encoded(clients, remadeDeletions(missing, remade, heldEnds));
}

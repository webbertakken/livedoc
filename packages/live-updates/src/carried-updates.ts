// The changes that can no longer reach the room under the client they were made by, made again on what it holds
// (docs/specs/006-document/kinds-outside-the-canvas.md "A change the room refuses", "Whose id a change is under"). Yjs
// counts a client's changes on one clock without gaps, so once a change of a client is kept out, none after it can ever
// be read under that client. Here each is written again under a new client: what it stands on is found where the room
// holds it or where it was carried itself, and in the place of something refused stands what stood beside that. What
// was written inside something refused has no place any more, and is lost with it. What somebody else wrote and the
// room lacks is theirs to bring: what stands on it waits for it.
import { createEncoder, toUint8Array, writeVarUint } from 'lib0/encoding';
import * as Y from 'yjs';
import { StructWriter } from './struct-writer';

/** A stretch of one client's clock. */
export type ClockRange = { readonly client: number; readonly clock: number; readonly len: number };
/** Where a change the page made is now, or null where the room will never hold it. */
export type CarriedPlace = (id: Y.ID) => Y.ID | null;
/** A map's value as it is written again: one that points into the writing points at what was carried. */
export type CarriedValue = (value: unknown, key: string, place: CarriedPlace) => unknown;

type Struct = Y.Item | Y.GC;
type Move = ClockRange & { readonly to: Y.ID };
type Parent = { readonly of: string | Y.ID; readonly key: string | null };

export type Carried = {
  /** The changes as one update to the room's state, or null when nothing of them is left to send. */
  readonly update: Uint8Array | null;
  /** What had no place to go. */
  readonly lost: readonly ClockRange[];
  readonly moves: readonly Move[];
  /** The new client, and the first clock past what is written under it. */
  readonly under: { readonly client: number; readonly end: number };
};

const rangeOf = (struct: Struct): ClockRange => ({
  client: struct.id.client,
  clock: struct.id.clock,
  len: struct.length,
});
const endOf = ({ clock, len }: ClockRange) => clock + len;

function byClient<T>(all: readonly T[], clientOf: (each: T) => number): Map<number, T[]> {
  const groups = new Map<number, T[]>();
  for (const each of all) {
    const group = groups.get(clientOf(each));
    if (group) group.push(each);
    else groups.set(clientOf(each), [each]);
  }
  return groups;
}

/** The deletions as an update ends with them. */
function deletionsOf(ranges: readonly ClockRange[]): Uint8Array {
  const clients = byClient(ranges, ({ client }) => client);
  const encoder = createEncoder();
  writeVarUint(encoder, clients.size);
  for (const [client, deleted] of clients) {
    writeVarUint(encoder, client);
    writeVarUint(encoder, deleted.length);
    for (const { clock, len } of deleted) {
      writeVarUint(encoder, clock);
      writeVarUint(encoder, len);
    }
  }
  return toUint8Array(encoder);
}

/** Structs of one update so that each follows what it stands on: an update holds one client after another. */
function* inOrder(structs: readonly Struct[]): Generator<Struct> {
  const queues = [...byClient(structs, ({ id }) => id.client).values()].map((all) => ({
    all,
    next: 0,
  }));
  const awaited = (id: Y.ID | null): boolean =>
    id !== null &&
    queues.some(({ all, next }) => {
      const first = all[next];
      const last = all.at(-1)!;
      return (
        first !== undefined &&
        first.id.client === id.client &&
        first.id.clock <= id.clock &&
        id.clock < last.id.clock + last.length
      );
    });
  const isReady = (struct: Struct) =>
    !(struct instanceof Y.Item) ||
    ![struct.origin, struct.rightOrigin, struct.parent instanceof Y.ID ? struct.parent : null].some(
      awaited,
    );
  for (let went = true; went;) {
    went = false;
    for (const queue of queues)
      for (
        let struct = queue.all[queue.next];
        struct && isReady(struct);
        struct = queue.all[queue.next]
      ) {
        queue.next += 1;
        went = true;
        yield struct;
      }
  }
}

/** Every change as the page made it, to find what stood beside a lost one and what it was written in. */
class WrittenChanges {
  private readonly byClient = new Map<number, Struct[]>();
  private readonly parents = new WeakMap<Y.Item, Parent>();

  add(struct: Struct): void {
    const all = this.byClient.get(struct.id.client) ?? [];
    const last = all.at(-1);
    if (!last || last.id.clock < struct.id.clock) all.push(struct);
    else if (!this.at(struct.id)) {
      all.push(struct);
      all.sort((a, b) => a.id.clock - b.id.clock);
    }
    this.byClient.set(struct.id.client, all);
  }

  /** Whether the page wrote under this client; what any other wrote is that one's own. */
  isBy(client: number): boolean {
    return this.byClient.has(client);
  }

  at(id: Y.ID): Struct | null {
    const all = this.byClient.get(id.client) ?? [];
    let [from, to] = [0, all.length - 1];
    while (from <= to) {
      const middle = (from + to) >> 1;
      const struct = all[middle]!;
      if (id.clock < struct.id.clock) to = middle - 1;
      else if (id.clock >= struct.id.clock + struct.length) from = middle + 1;
      else return struct;
    }
    return null;
  }

  /** What an item was written in, as the page named it: read from an update, only one without a neighbour says so. */
  parentOf(item: Y.Item, room: Y.Doc): Parent | null {
    const along: Y.Item[] = [];
    let found: Parent | null = null;
    for (let at: Y.Item | null = item; at && !found;) {
      along.push(at);
      const named = at.parent as string | Y.ID | null;
      const neighbour: Y.ID | null = at.origin ?? at.rightOrigin;
      found = named !== null ? { of: named, key: at.parentSub } : (this.parents.get(at) ?? null);
      const beside: Struct | null = neighbour && this.at(neighbour);
      if (!found && neighbour && !beside) found = parentInRoom(neighbour, room);
      at = beside instanceof Y.Item ? beside : null;
    }
    if (found) for (const each of along) this.parents.set(each, found);
    return found;
  }
}

function parentInRoom(id: Y.ID, room: Y.Doc): Parent | null {
  if (id.clock >= Y.getState(room.store, id.client)) return null;
  const item = Y.getItem(room.store, id) as Struct;
  if (!(item instanceof Y.Item)) return null;
  const type = item.parent as Y.AbstractType<unknown>;
  return { of: type._item ? type._item.id : Y.findRootTypeKey(type), key: item.parentSub };
}

/** The first clock of a client past what the room holds of it, as the page wrote it. */
type HeldEnd = (client: number) => number;

/** Where the changes of one turn go: what the room holds stays, what was carried moved, the rest is nowhere. */
class Places {
  readonly moves: Move[] = [];
  private readonly heldEnd: HeldEnd;
  private readonly before: readonly Move[];
  private readonly written: WrittenChanges;

  constructor(heldEnd: HeldEnd, before: readonly Move[], written: WrittenChanges) {
    this.heldEnd = heldEnd;
    this.before = before;
    this.written = written;
  }

  /** An item's own place; its own too for what somebody else wrote, whether the room has it yet or not. */
  of(id: Y.ID): Y.ID | null {
    if (!this.written.isBy(id.client) || id.clock < this.heldEnd(id.client)) return id;
    const move = [...this.before, ...this.moves].find(
      (range) => range.client === id.client && range.clock <= id.clock && id.clock < endOf(range),
    );
    return move ? Y.createID(move.to.client, move.to.clock + id.clock - move.clock) : null;
  }

  /** The place of an item, or of the nearest on one side of it that has one. */
  beside(id: Y.ID | null, side: 'origin' | 'rightOrigin'): Y.ID | null {
    for (let at = id; at;) {
      const place = this.of(at);
      if (place) return place;
      const struct = this.written.at(at);
      at = struct instanceof Y.Item ? struct[side] : null;
    }
    return null;
  }

  moved(range: ClockRange, to: Y.ID): void {
    const last = this.moves.at(-1);
    if (
      last?.client === range.client &&
      endOf(last) === range.clock &&
      last.to.clock + last.len === to.clock
    )
      this.moves[this.moves.length - 1] = { ...last, len: last.len + range.len };
    else this.moves.push({ ...range, to });
  }

  /** The parts of a stretch that are somewhere, where they are now. */
  partsOf({ client, clock, len }: ClockRange): ClockRange[] {
    const end = clock + len;
    const held = Math.min(end, this.heldEnd(client));
    const parts = held > clock ? [{ client, clock, len: held - clock }] : [];
    for (const move of [...this.before, ...this.moves]) {
      const from = Math.max(clock, move.clock);
      const to = Math.min(end, endOf(move));
      if (move.client === client && from < to)
        parts.push({
          client: move.to.client,
          clock: move.to.clock + from - move.clock,
          len: to - from,
        });
    }
    return parts;
  }
}

export class CarriedUpdates {
  /** The changes that will never be in the room: those dropped, and those with no place to go. */
  readonly lost: ClockRange[] = [];
  private readonly valueOf: CarriedValue;
  private readonly moves: Move[] = [];
  private readonly written = new WrittenChanges();
  private readonly heldUntil: ReadonlyMap<number, number>;
  private readonly ends = new Map<number, number>();

  /** `heldUntil`: how far the room holds what a client of these changes wrote (`heldJustSo`), past which other changes
   * may stand under the same clocks; a client it does not name, as far as the room's document says. */
  constructor(
    valueOf: CarriedValue = (value) => value,
    heldUntil: ReadonlyMap<number, number> = new Map(),
  ) {
    this.valueOf = valueOf;
    this.heldUntil = heldUntil;
  }

  /** An encoded relative position, pointing at where what it pointed at is now. */
  static position(encoded: Uint8Array, place: CarriedPlace): Uint8Array {
    const { type, tname, item, assoc } = Y.decodeRelativePosition(encoded);
    return Y.encodeRelativePosition(
      new Y.RelativePosition(type && place(type), tname, item && place(item), assoc),
    );
  }

  /** Changes the room refused: they are lost, and what follows goes on without them. */
  drop(steps: readonly Uint8Array[]): void {
    for (const step of steps)
      for (const struct of this.remember(step))
        if (struct instanceof Y.Item) this.lost.push(rangeOf(struct));
  }

  /**
   * The changes, in the order they were made, as one update on `room`, which holds every one kept before.
   * `client`: the new client they are written under, used by nothing but this. Its clocks are counted here, so two pages
   * that carry the same changes under the same client write the same.
   */
  carry(steps: readonly Uint8Array[], room: Y.Doc, client: number): Carried {
    const heldEnd: HeldEnd = (each) =>
      Math.min(Y.getState(room.store, each), this.heldUntil.get(each) ?? Infinity);
    const held = Y.encodeStateVector(
      new Map([...room.store.clients.keys()].map((each) => [each, heldEnd(each)])),
    );
    const places = new Places(heldEnd, this.moves, this.written);
    const place: CarriedPlace = (id) =>
      places.beside(id, 'origin') ?? places.beside(id, 'rightOrigin');
    const lost: ClockRange[] = [];
    const deleted: ClockRange[] = [];
    const writer = new StructWriter();
    const first = this.ends.get(client) ?? 0;
    let clock = first;
    for (const step of steps) {
      this.remember(step);
      const { structs, ds } = Y.decodeUpdate(Y.diffUpdate(step, held));
      for (const struct of inOrder(structs.filter((each) => !(each instanceof Y.Skip)))) {
        if (!(struct instanceof Y.Item) || places.of(struct.id)) continue;
        const id = Y.createID(client, clock);
        const written = this.placed(struct, id, room, places, place);
        if (written) {
          writer.add(written);
          places.moved(rangeOf(struct), id);
          clock += struct.length;
        } else lost.push(rangeOf(struct));
      }
      for (const [from, ranges] of ds.clients)
        for (const range of ranges)
          deleted.push(...places.partsOf({ client: from, clock: range.clock, len: range.len }));
    }
    const { moves } = places;
    const isNothing = clock === first && deleted.length === 0;
    const update = isNothing ? null : writer.finish(deletionsOf(deleted));
    return { update, lost, moves, under: { client, end: clock } };
  }

  /** What was carried is in the room: what follows may stand on it. */
  keep({ lost, moves, under }: Carried): void {
    this.ends.set(under.client, under.end);
    this.lost.push(...lost);
    this.moves.push(...moves);
  }

  /** One item under its new id, or null where what it was written in is nowhere. */
  private placed(
    item: Y.Item,
    id: Y.ID,
    room: Y.Doc,
    places: Places,
    place: CarriedPlace,
  ): Y.Item | null {
    const parent = this.written.parentOf(item, room);
    const of = parent && (typeof parent.of === 'string' ? parent.of : places.of(parent.of));
    const origin = places.beside(item.origin, 'origin');
    const rightOrigin = places.beside(item.rightOrigin, 'rightOrigin');
    // Beside something the room has yet to be brought, which names what both are written in.
    const isAwaited = parent === null && (origin ?? rightOrigin) !== null;
    if (of === null && !isAwaited) return null;
    const { content } = item;
    const key = parent?.key ?? null;
    const value = (each: unknown) => (key === null ? each : this.valueOf(each, key, place));
    return new Y.Item(
      id,
      null,
      origin,
      null,
      rightOrigin,
      of as Y.ID,
      key,
      content instanceof Y.ContentAny
        ? new Y.ContentAny(content.arr.map(value))
        : content instanceof Y.ContentBinary
          ? new Y.ContentBinary(value(content.content) as Uint8Array)
          : content,
    );
  }

  private remember(step: Uint8Array): Struct[] {
    const structs = Y.decodeUpdate(step).structs.filter((each) => !(each instanceof Y.Skip));
    for (const struct of structs) this.written.add(struct);
    return structs;
  }
}

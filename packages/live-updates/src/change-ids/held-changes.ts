// What an update says beside what is held already (docs/specs/006-document/kinds-outside-the-canvas.md "Whose id a
// change is under"). Yjs knows a change by its client id and clock alone: one it holds under that name it passes over,
// whatever it says. Here the two are read side by side: which clients an update adds changes under, and where it says
// something else than what is held.
import * as Y from 'yjs';
import { structsOf, type Struct } from '../without-deleted-content';

/**
 * How a change is read whose content is gone from what is held, deleted and dropped. A room keeping every content reads
 * it `otherwise`. A room that thins its state has let that content go, so it is the `same-in-place`: compared by
 * what is left, its place and parent. A page may be sent the state without what was deleted ("What a reader receives
 * of the past"), so there it is the `same` until the room says otherwise.
 */
export type ReadGone = 'otherwise' | 'same' | 'same-in-place';

export type ChangesRead = {
  /** The clients the update writes a new change under, or deletes one of that is not written yet. */
  readonly adds: ReadonlySet<number>;
  /** The clients it says something else of than what is held, each at the first clock it does. */
  readonly otherwise: ReadonlyMap<number, number>;
};

/** The first clock past each client's changes in an update. */
export function changeEnds(update: Uint8Array): Map<number, number> {
  return Y.parseUpdateMeta(update).to;
}

/** Whether the update writes over clocks held already, so that only the state itself can say what is new in it. */
export function overlapsHeld(ends: ReadonlyMap<number, number>, update: Uint8Array): boolean {
  for (const [client, from] of Y.parseUpdateMeta(update).from)
    if (from < (ends.get(client) ?? 0)) return true;
  return false;
}

export const structEnd = (struct: Struct): number => struct.id.clock + struct.length;

export function structsByClient(structs: readonly Struct[]): Map<number, Struct[]> {
  const byClient = new Map<number, Struct[]>();
  for (const struct of structs) {
    const known = byClient.get(struct.id.client);
    if (known) known.push(struct);
    else byClient.set(struct.id.client, [struct]);
  }
  return byClient;
}

const sameId = (a: Y.ID | null, b: Y.ID | null) => a === b || (!!a && !!b && Y.compareIDs(a, b));

/** What the change at `clock` was written after: the change before it, inside one struct. */
const originAt = (item: Y.Item, clock: number): Y.ID | null =>
  clock > item.id.clock ? Y.createID(item.id.client, clock - 1) : item.origin;

const parentOf = (item: Y.Item): string => {
  const parent = item.parent as unknown;
  return parent instanceof Y.ID ? `${parent.client}:${parent.clock}` : JSON.stringify(parent);
};

const bytesOf = (content: Y.Item['content']): string => {
  const encoder = new Y.UpdateEncoderV1();
  content.write(encoder, 0);
  return encoder.toUint8Array().join();
};

// Yjs writes this in place of each half of a surrogate pair it splits.
const SPLIT_HALF = 0xfffd;
const isHalf = (unit: number) => unit >= 0xd800 && unit <= 0xdfff;
const sameUnit = (a: number, b: number) =>
  a === b || (a === SPLIT_HALF && isHalf(b)) || (b === SPLIT_HALF && isHalf(a));

/** The first clock in `from` up to `to` at which two items' content differs, or null. */
function contentDiffersAt(a: Y.Item, b: Y.Item, from: number, to: number): number | null {
  if (a.content.constructor !== b.content.constructor) return from;
  const inA = from - a.id.clock;
  const inB = from - b.id.clock;
  const length = to - from;
  if (a.content instanceof Y.ContentString && b.content instanceof Y.ContentString) {
    for (let i = 0; i < length; i += 1)
      if (!sameUnit(a.content.str.charCodeAt(inA + i), b.content.str.charCodeAt(inB + i)))
        return from + i;
    return null;
  }
  if (a.content instanceof Y.ContentAny && b.content instanceof Y.ContentAny) {
    for (let i = 0; i < length; i += 1)
      if (
        bytesOf(new Y.ContentAny([a.content.arr[inA + i]])) !==
        bytesOf(new Y.ContentAny([b.content.arr[inB + i]]))
      )
        return from + i;
    return null;
  }
  // Every other content is one change long, or was written whole.
  return bytesOf(a.content) === bytesOf(b.content) ? null : from;
}

/** A struct that still holds content: neither dropped once deleted, nor a gap. */
const isKept = (struct: Struct): struct is Y.Item =>
  struct instanceof Y.Item && !(struct.content instanceof Y.ContentDeleted);

/** The first clock in `from` up to `to` at which `sent` says something else than `held`, or null. */
function differsAt(
  held: Struct,
  sent: Struct,
  from: number,
  to: number,
  gone: ReadGone,
): number | null {
  // Nothing is lost of a change its own sender dropped.
  if (!isKept(sent)) return null;
  if (!isKept(held)) {
    if (gone === 'otherwise') return from;
    // A collected range holds no place; a dropped item does.
    if (gone === 'same' || !(held instanceof Y.Item)) return null;
    return placeDiffers(held, sent, from) ? from : null;
  }
  return placeDiffers(held, sent, from) ? from : contentDiffersAt(held, sent, from, to);
}

function placeDiffers(held: Y.Item, sent: Y.Item, clock: number): boolean {
  const origin = originAt(sent, clock);
  if (!sameId(originAt(held, clock), origin)) return true;
  if (!sameId(held.rightOrigin, sent.rightOrigin)) return true;
  if (origin !== null || sent.rightOrigin !== null) return false;
  return parentOf(held) !== parentOf(sent) || held.parentSub !== sent.parentSub;
}

/** One client's structs read beside those held of it, both in clock order. */
export function readBeside(
  held: readonly Struct[],
  sent: readonly Struct[],
  gone: ReadGone,
): { adds: number | null; otherwise: number | null } {
  let adds: number | null = null;
  let at = 0;
  for (const struct of sent) {
    if (struct instanceof Y.Skip) continue;
    const end = structEnd(struct);
    let clock = struct.id.clock;
    while (clock < end) {
      while (at < held.length && structEnd(held[at]!) <= clock) at += 1;
      const beside = held[at];
      const isHeld =
        beside !== undefined && beside.id.clock <= clock && !(beside instanceof Y.Skip);
      if (isHeld) {
        const until = Math.min(end, structEnd(beside));
        const otherwise = differsAt(beside, struct, clock, until, gone);
        if (otherwise !== null) return { adds, otherwise };
        clock = until;
        continue;
      }
      adds ??= clock;
      // The next held struct starts later, or this gap ends with the one that names it.
      const next =
        beside instanceof Y.Skip && beside.id.clock <= clock ? structEnd(beside) : beside?.id.clock;
      clock = Math.min(end, next ?? end);
    }
  }
  return { adds, otherwise: null };
}

/** What is held of the clocks an update writes, by client: the rest of the state is passed by, never kept. */
function heldBeside(held: Uint8Array, sent: ReadonlyMap<number, readonly Struct[]>) {
  const beside: Struct[] = [];
  const { reader } = structsOf(held);
  for (let struct = reader.curr; struct !== null; struct = reader.next()) {
    const theirs = sent.get(struct.id.client);
    if (theirs && structEnd(struct) > theirs[0]!.id.clock && struct.id.clock < theirsEnd(theirs))
      beside.push(struct);
  }
  return structsByClient(beside);
}

/**
 * Reads an update beside what is held: `ends`, the first clock past each client's held changes, and `held`, the state
 * itself, needed only for an update that `overlapsHeld`.
 */
export function readChanges(
  ends: ReadonlyMap<number, number>,
  update: Uint8Array,
  held: Uint8Array | null,
  gone: ReadGone = 'otherwise',
): ChangesRead {
  const adds = new Set<number>();
  const otherwise = new Map<number, number>();
  const { structs, ds } = Y.decodeUpdate(update);
  const sent = structsByClient(structs);
  const beside = held ? heldBeside(held, sent) : null;
  for (const [client, theirs] of sent) {
    if (beside) {
      const read = readBeside(beside.get(client) ?? [], theirs, gone);
      if (read.adds !== null) adds.add(client);
      if (read.otherwise !== null) otherwise.set(client, read.otherwise);
    } else adds.add(client);
  }
  // Yjs keeps a deletion of what is not written yet, and carries it out on whatever is written there next.
  for (const [client, ranges] of ds.clients) {
    const last = theirsEnd(sent.get(client));
    const written = Math.max(ends.get(client) ?? 0, last);
    if (ranges.some((range) => range.clock + range.len > written)) adds.add(client);
  }
  return { adds, otherwise };
}

// Never between the halves of a surrogate pair, which Yjs would write as two unreadable characters.
function wholeCharacter(structs: readonly Struct[], clock: number): number {
  const struct = structs.find((each) => each.id.clock < clock && clock < structEnd(each));
  if (!(struct instanceof Y.Item) || !(struct.content instanceof Y.ContentString)) return clock;
  const unit = struct.content.str.charCodeAt(clock - struct.id.clock);
  return unit >= 0xdc00 && unit <= 0xdfff ? clock - 1 : clock;
}

/** Whether the state says something else under the ids of these changes; `gone` as a page reads the state it is sent. */
export function isHeldOtherwise(
  held: Uint8Array,
  changes: readonly Uint8Array[],
  gone: ReadGone = 'same',
): boolean {
  const ends = changeEnds(held);
  const overlapping = changes.filter((change) => overlapsHeld(ends, change));
  if (overlapping.length === 0) return false;
  return readChanges(ends, Y.mergeUpdates(overlapping), held, gone).otherwise.size > 0;
}

/**
 * How far the state holds each client of these changes just as they were made: the first clock it lacks, or says
 * something else at. `isRefused`: the ids the room refused, under which what is gone from the state was something else.
 */
export function heldJustSo(
  held: Uint8Array,
  changes: readonly Uint8Array[],
  isRefused: (client: number) => boolean = () => false,
): Map<number, number> {
  const update = Y.mergeUpdates([...changes]);
  const ends = Y.decodeStateVector(Y.encodeStateVectorFromUpdate(held));
  const read = (gone: ReadGone) =>
    overlapsHeld(ends, update) ? readChanges(ends, update, held, gone).otherwise : new Map();
  const [same, strict]: ReadonlyMap<number, number>[] = [read('same'), read('otherwise')];
  return new Map(
    [...structsByClient(Y.decodeUpdate(update).structs)].map(([client, structs]) => {
      const otherwise = (isRefused(client) ? strict : same)!.get(client) ?? Infinity;
      return [client, wholeCharacter(structs, Math.min(ends.get(client) ?? 0, otherwise))];
    }),
  );
}

const theirsEnd = (structs: readonly Struct[] | undefined): number =>
  structs?.length ? structEnd(structs[structs.length - 1]!) : 0;

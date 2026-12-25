// What an update says beside what is held already (docs/specs/006-document/kinds-outside-the-canvas.md "Whose id a
// change is under"). Yjs knows a change by its client id and clock alone: one it holds under that name it passes over,
// whatever it says. Here the two are read side by side: which clients an update adds changes under, and where it says
// something else than what is held.
import * as Y from 'yjs';

type Struct = ReturnType<typeof Y.decodeUpdate>['structs'][number];

/** One client's changes in an update: from its first clock up to, not including, `to`. */
type Span = { readonly from: number; readonly to: number };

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

function spansOf(update: Uint8Array): Map<number, Span> {
  const { from, to } = Y.parseUpdateMeta(update);
  return new Map(
    [...to].map(([client, end]) => [client, { from: from.get(client) ?? 0, to: end }]),
  );
}

/** Whether the update writes over clocks held already, so that only the state itself can say what is new in it. */
export function overlapsHeld(ends: ReadonlyMap<number, number>, update: Uint8Array): boolean {
  for (const [client, span] of spansOf(update))
    if (span.from < (ends.get(client) ?? 0)) return true;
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

/** Whether a struct holds nothing any more: what it held was deleted and dropped. */
const isEmptied = (struct: Struct) =>
  struct instanceof Y.GC ||
  (struct instanceof Y.Item && struct.content instanceof Y.ContentDeleted);

/** The first clock in `from` up to `to` at which `sent` says something else than `held`, or null. */
function differsAt(held: Struct, sent: Struct, from: number, to: number): number | null {
  // Nothing is lost of a change its own sender dropped.
  if (isEmptied(sent)) return null;
  if (isEmptied(held)) return from;
  if (!(held instanceof Y.Item) || !(sent instanceof Y.Item)) return from;
  const origin = originAt(sent, from);
  if (!sameId(originAt(held, from), origin)) return from;
  if (!sameId(held.rightOrigin, sent.rightOrigin)) return from;
  if (origin === null && sent.rightOrigin === null)
    if (parentOf(held) !== parentOf(sent) || held.parentSub !== sent.parentSub) return from;
  return contentDiffersAt(held, sent, from, to);
}

/** One client's structs read beside those held of it, both in clock order. */
export function readBeside(
  held: readonly Struct[],
  sent: readonly Struct[],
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
        const otherwise = differsAt(beside, struct, clock, until);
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

/**
 * Reads an update beside what is held: `ends`, the first clock past each client's held changes, and `held`, the state
 * itself, needed only for an update that `overlapsHeld`.
 */
export function readChanges(
  ends: ReadonlyMap<number, number>,
  update: Uint8Array,
  held: Uint8Array | null,
): ChangesRead {
  const adds = new Set<number>();
  const otherwise = new Map<number, number>();
  const { structs, ds } = Y.decodeUpdate(update);
  const sent = structsByClient(structs);
  const beside = held ? structsByClient(Y.decodeUpdate(held).structs) : null;
  for (const [client, theirs] of sent) {
    if (beside) {
      const read = readBeside(beside.get(client) ?? [], theirs);
      if (read.adds !== null) adds.add(client);
      if (read.otherwise !== null) otherwise.set(client, read.otherwise);
    } else if (theirs.some((struct) => structEnd(struct) > (ends.get(client) ?? 0)))
      adds.add(client);
  }
  // Yjs keeps a deletion of what is not written yet, and carries it out on whatever is written there next.
  for (const [client, ranges] of ds.clients) {
    const last = theirsEnd(sent.get(client));
    const written = Math.max(ends.get(client) ?? 0, last);
    if (ranges.some((range) => range.clock + range.len > written)) adds.add(client);
  }
  return { adds, otherwise };
}

const theirsEnd = (structs: readonly Struct[] | undefined): number =>
  structs?.length ? structEnd(structs[structs.length - 1]!) : 0;

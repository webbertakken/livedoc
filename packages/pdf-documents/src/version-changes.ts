// What a PDF's version changed since the version before it in its term (docs/specs/035-pdf-documents/version-history.md
// "Show changes"): the marks, the text boxes, the field values and the pages whose entries read otherwise at the version
// than at the one before, each with the Yjs item that says who wrote it: the newest write of the entry made in that span,
// or, for what was taken away, the deleted item, whose deleter the version's recorded deletions name. Both points are
// read whole from the term's live changes; nothing is written.
import * as Y from 'yjs';
import { canonical } from './canonical';
import { PdfLiveChanges } from './live-changes';
import { Mark } from './mark';
import { PageName } from './page-name';
import { ObjectKey, PageTextEntry, type ObjectName } from './text-box-entry';
import type { AddedName } from './added-text-box';

/** Who wrote a change: a Yjs client's write, an item a deletion took away, or none the span holds. */
export type PdfVersionWriter = { readonly client: number } | { readonly deleted: Y.ID } | null;

export type PdfVersionChange =
  | {
      readonly kind: 'mark';
      readonly id: string;
      readonly page: PageName;
      /** The top of its bounds, in page space: what orders a page's changes top to bottom. */
      readonly top: number;
      /** Deleted since: not drawn, only counted. */
      readonly deleted: boolean;
      readonly writer: PdfVersionWriter;
    }
  | {
      readonly kind: 'text-box';
      readonly page: PageName;
      /** Its first fragment's name, or an added box's own. */
      readonly box: ObjectName | AddedName;
      readonly writer: PdfVersionWriter;
    }
  | { readonly kind: 'field'; readonly field: string; readonly writer: PdfVersionWriter }
  | {
      readonly kind: 'page';
      readonly page: PageName;
      /** Deleted since: not drawn, only counted. */
      readonly deleted: boolean;
      readonly writer: PdfVersionWriter;
    };

/** The roots Show changes reads, each one kind of change. */
type ChangeRoot = 'marks' | 'objects' | 'fieldValues' | 'pages';

/** What one key of a root holds at a point: its value as plain data, and its item. */
type Held = { readonly json: unknown; readonly item: Y.Item | null; readonly entry: unknown };

function heldOf(map: Y.Map<unknown>, key: string): Held | null {
  if (!map.has(key)) return null;
  const entry = map.get(key);
  const item = map._map.get(key) ?? null;
  return { json: entry instanceof Y.AbstractType ? entry.toJSON() : entry, item, entry };
}

/** Whether an item was written after the state vector `before`. */
const writtenSince = (item: Y.Item, before: ReadonlyMap<number, number>): boolean =>
  item.id.clock >= (before.get(item.id.client) ?? 0);

/**
 * Who wrote an entry that reads otherwise than before (default: its newest write in the span, by Yjs clock): the entry
 * itself when it was made in the span, else its newest property written or taken away in it; none where the span holds
 * neither.
 */
function writerOf(held: Held, before: ReadonlyMap<number, number>): PdfVersionWriter {
  if (held.item && writtenSince(held.item, before)) return { client: held.item.id.client };
  if (!(held.entry instanceof Y.Map)) return null;
  let newest: Y.Item | null = null;
  for (const item of (held.entry as Y.Map<unknown>)._map.values()) {
    if (!writtenSince(item, before) || item.deleted) continue;
    if (!newest || item.id.clock > newest.id.clock) newest = item;
  }
  return newest ? { client: newest.id.client } : null;
}

/** Who took away a property of an entry that stands at both points: the first property gone since `was`. */
function propertyDeleterOf(was: Held, now: Held): PdfVersionWriter {
  if (!(was.entry instanceof Y.Map) || !(now.entry instanceof Y.Map)) return null;
  const kept = now.entry as Y.Map<unknown>;
  for (const [key, item] of (was.entry as Y.Map<unknown>)._map) {
    if (!item.deleted && !kept.has(key)) return { deleted: item.id };
  }
  return null;
}

/** Each key whose entry reads otherwise at `now` than at `was`, with what it held at each. */
function changedKeys(
  was: Y.Doc,
  now: Y.Doc,
  root: ChangeRoot,
  before: ReadonlyMap<number, number>,
): { key: string; was: Held | null; now: Held | null; writer: PdfVersionWriter }[] {
  const wasMap = was.getMap<unknown>(root);
  const nowMap = now.getMap<unknown>(root);
  const keys = [...new Set([...wasMap.keys(), ...nowMap.keys()])].sort();
  return keys.flatMap((key) => {
    const then = heldOf(wasMap, key);
    const held = heldOf(nowMap, key);
    if (canonical(then?.json) === canonical(held?.json)) return [];
    const writer = held
      ? (writerOf(held, before) ?? (then ? propertyDeleterOf(then, held) : null))
      : then?.item
        ? { deleted: then.item.id }
        : null;
    return [{ key, was: then, now: held, writer }];
  });
}

function markChanges(
  was: Y.Doc,
  now: Y.Doc,
  before: ReadonlyMap<number, number>,
): PdfVersionChange[] {
  return changedKeys(was, now, 'marks', before).flatMap(({ was: then, now: held, writer }) => {
    const mark = Mark.parse(held?.json) ?? Mark.parse(then?.json);
    if (!mark) return [];
    const deleted = !Mark.parse(held?.json);
    return [
      { kind: 'mark', id: mark.id, page: mark.page, top: Mark.bounds(mark)[3], deleted, writer },
    ];
  });
}

function textBoxChanges(
  was: Y.Doc,
  now: Y.Doc,
  before: ReadonlyMap<number, number>,
): PdfVersionChange[] {
  return changedKeys(was, now, 'objects', before).flatMap(
    ({ key, was: then, now: held, writer }) => {
      const named = ObjectKey.parse(key);
      if (!named) return [];
      // A picture's or a shape's place is no text box: only a box's words and format are drawn as its change.
      const isBox = [then, held].some(
        (at) => at !== null && PageTextEntry.parse(named.object, at.json) !== null,
      );
      return isBox ? [{ kind: 'text-box', page: named.page, box: named.object, writer }] : [];
    },
  );
}

function fieldChanges(
  was: Y.Doc,
  now: Y.Doc,
  before: ReadonlyMap<number, number>,
): PdfVersionChange[] {
  return changedKeys(was, now, 'fieldValues', before).map(({ key, writer }) => ({
    kind: 'field',
    field: key,
    writer,
  }));
}

const isDeletedPage = (held: Held | null): boolean =>
  typeof held?.json === 'object' &&
  held.json !== null &&
  (held.json as Record<string, unknown>)['deleted'] === true;

function pageChanges(
  was: Y.Doc,
  now: Y.Doc,
  before: ReadonlyMap<number, number>,
): PdfVersionChange[] {
  return changedKeys(was, now, 'pages', before).flatMap(({ key, was: then, now: held, writer }) => {
    const page = PageName.parse(key);
    if (!page) return [];
    return [{ kind: 'page', page, deleted: isDeletedPage(held) && !isDeletedPage(then), writer }];
  });
}

export const PdfVersionChanges = {
  /**
   * What the version at `snapshot` changed since the version at `previous`, both encoded Yjs snapshots of the term's
   * live changes `term`: marks, then text boxes, field values and pages, each in the order of its key.
   */
  between: (
    term: readonly Uint8Array[],
    snapshot: Uint8Array,
    previous: Uint8Array,
  ): PdfVersionChange[] => {
    const origin = PdfLiveChanges.load(term);
    const before = Y.decodeSnapshot(previous);
    const was = Y.createDocFromSnapshot(origin, before);
    const now = Y.createDocFromSnapshot(origin, Y.decodeSnapshot(snapshot));
    const changes = [
      ...markChanges(was, now, before.sv),
      ...textBoxChanges(was, now, before.sv),
      ...fieldChanges(was, now, before.sv),
      ...pageChanges(was, now, before.sv),
    ];
    for (const doc of [origin, was, now]) doc.destroy();
    return changes;
  },
} as const;

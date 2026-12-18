// A page drawn in the order its objects' ranks put them (docs/specs/035-pdf-documents/objects.md "Arranging": A rank,
// In the file): each object of the page as the file has it ranked at its index before anything changes, each added
// object from the page's object count on, an edited text box's lines half a step below the count; then, once every
// edit is applied, the page's objects put in rank order, lowest first, at equal ranks as they stood. Only a page that
// holds an order is ranked. A handle the reader let go is forgotten before it can name another object.
import { ObjectOrder, type OrderedObject } from '../object-order';
import type { ReaderFile } from './reader-file';

/** An object's rank, by its handle: its own, and its order where it has one. */
export type DrawRanks = Map<number, { readonly own: number; readonly order?: number }>;

/** Each object of the page as the file has it, ranked at its index. */
export function ownRanks(file: ReaderFile, page: number, count: number, ranks: DrawRanks): void {
  for (let at = 0; at < count; at += 1) ranks.set(file.p.FPDFPage_GetObject(page, at), { own: at });
}

/** The fragments the page's text edits take out, forgotten: the reader lets each go. */
export function forgetTextFragments(
  file: ReaderFile,
  index: number,
  page: number,
  ranks: DrawRanks,
): void {
  for (const edit of file.textEdits.get(index) ?? [])
    for (const at of edit.remove) ranks.delete(file.p.FPDFPage_GetObject(page, at));
}

/**
 * The page's objects put in rank order: an object not ranked stands at `unranked`, the rank of an edited text box's
 * lines. Each object out of place is taken out and put in where its rank puts it.
 */
export function drawInOrder(
  file: ReaderFile,
  page: number,
  ranks: DrawRanks,
  unranked: number,
): void {
  const { p } = file;
  const count = p.FPDFPage_CountObjects(page);
  const objects: OrderedObject<number>[] = [];
  for (let at = 0; at < count; at += 1) {
    const object = p.FPDFPage_GetObject(page, at);
    objects.push({ name: object, ...(ranks.get(object) ?? { own: unranked }) });
  }
  for (const [at, { name: object }] of ObjectOrder.sorted(objects).entries()) {
    if (p.FPDFPage_GetObject(page, at) === object) continue;
    if (p.FPDFPage_RemoveObject(page, object)) p.FPDFPage_InsertObjectAtIndex(page, object, at);
  }
}

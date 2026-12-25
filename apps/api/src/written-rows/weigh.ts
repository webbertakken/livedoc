// What a change may write, judged before it runs (docs/specs/016-platform/written-rows.md "Weighing"): too much rather
// than too little, since what is not written is given back a moment later. Everything docs.nu stores a row for (a cell,
// a card, an element, a comment) is an object of the JSON that brings it, so the objects are what is counted, and a
// route that comes later is weighed like the ones there are.

/** Rows the heaviest object writes, its indexes and its place in the outbox included (measured: a new cell, 5). */
export const ROWS_PER_OBJECT = 5;
/** What a change writes beside its objects: the document, its revision, its outbox, its events (default). */
export const ROWS_PER_CHANGE = 50;
/** A body shorter than this is weighed by its length alone, unread (default). */
export const WEIGHED_UNREAD_BYTES = 4_096;
/** Characters of the shortest cell a body can hold, `{"r":"a","c":"b"},`. */
const SHORTEST_OBJECT_CHARS = 17;

const OPENS_OBJECT = '{'.charCodeAt(0);

const rowsOfObjects = (objects: number): number => ROWS_PER_CHANGE + objects * ROWS_PER_OBJECT;

export const weighLength = (bytes: number): number =>
  rowsOfObjects(Math.ceil(bytes / SHORTEST_OBJECT_CHARS));

/** A JSON body by its opening braces; one inside a text only makes it heavier. */
export function weighJson(body: Uint8Array): number {
  let objects = 0;
  for (let at = body.indexOf(OPENS_OBJECT); at !== -1; at = body.indexOf(OPENS_OBJECT, at + 1))
    objects++;
  return rowsOfObjects(objects);
}

/** A value on its way to a room, by the objects in it. */
export function weighValue(value: unknown): number {
  let objects = 0;
  const open: unknown[] = [value];
  while (open.length > 0) {
    const next = open.pop();
    if (typeof next !== 'object' || next === null || ArrayBuffer.isView(next)) continue;
    if (!Array.isArray(next)) objects++;
    for (const child of Array.isArray(next) ? next : Object.values(next))
      if (typeof child === 'object' && child !== null) open.push(child);
  }
  return rowsOfObjects(objects);
}

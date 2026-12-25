// What a change may write, judged before it runs (docs/specs/016-platform/written-rows.md "Weighing"): too much rather
// than too little, since what is not written is given back as it ends. Everything docs.nu stores a row for (a cell,
// a card, an element, a comment) is an object of the JSON that brings it, so the objects are what is counted, and a
// route that comes later is weighed like the ones there are.

/** Rows the heaviest object writes, its indexes and its place in the outbox included (measured: a new cell 2 with its two objects, a card 4 with its two, a small tab 16). */
export const ROWS_PER_OBJECT = 5;
/** Rows a cell writes as a sheet is copied inside its room (measured: a new cell, 2). */
export const ROWS_PER_CELL = 2;
/** What a change writes beside its objects: the document, its revision, its outbox, its events (default). */
export const ROWS_PER_CHANGE = 50;
/** A body shorter than this is weighed by its length alone, unread (default). */
export const WEIGHED_UNREAD_BYTES = 4_096;
/** Characters of the shortest cell a body can hold, `{"r":"a","c":"b"},`. */
const SHORTEST_OBJECT_CHARS = 17;

const OPENS_OBJECT = '{'.charCodeAt(0);
const QUOTE = '"'.charCodeAt(0);
const ESCAPES = '\\'.charCodeAt(0);

const rowsOfObjects = (objects: number): number => ROWS_PER_CHANGE + objects * ROWS_PER_OBJECT;

export const weighLength = (bytes: number): number =>
  rowsOfObjects(Math.ceil(bytes / SHORTEST_OBJECT_CHARS));

/** A JSON body by the objects it opens. What stands inside a text, braces and all, is no object. */
export function weighJson(body: Uint8Array): number {
  let objects = 0;
  let inText = false;
  for (let at = 0; at < body.length; at++) {
    const byte = body[at];
    if (byte === QUOTE) inText = !inText;
    else if (inText && byte === ESCAPES) at++;
    else if (!inText && byte === OPENS_OBJECT) objects++;
  }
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

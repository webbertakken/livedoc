// What a change may write, judged before it runs (docs/specs/016-platform/written-rows.md "Weighing"): too much rather
// than too little, since what is not written is given back as it ends. Everything docs.nu stores a row for (a cell,
// a card, an element, a comment) is an object of the JSON that brings it, so the objects are what is counted, and a
// route that comes later is weighed like the ones there are.

import { KEPT_BYTES_PER_ROW } from './ceilings';

/** Rows the heaviest object writes, its indexes and its place in the outbox included (measured: a new cell 2 with its two objects, a card 4 with its two, a small tab 16). */
export const ROWS_PER_OBJECT = 5;
/** Rows a cell writes as a sheet is copied inside its room (measured: a new cell, 2). */
const ROWS_PER_CELL = 2;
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

/** What so many bytes count for once a room keeps them. */
export const rowsToKeep = (bytes: number): number => Math.ceil(bytes / KEPT_BYTES_PER_ROW);

export const weighLength = (bytes: number): number =>
  rowsOfObjects(Math.ceil(bytes / SHORTEST_OBJECT_CHARS));

/** A JSON body by the objects it opens and its length. What stands inside a text, braces and all, is no object. */
export function weighJson(body: Uint8Array): number {
  let objects = 0;
  let inText = false;
  for (let at = 0; at < body.length; at++) {
    const byte = body[at];
    if (byte === QUOTE) inText = !inText;
    else if (inText && byte === ESCAPES) at++;
    else if (!inText && byte === OPENS_OBJECT) objects++;
  }
  return rowsOfObjects(objects) + rowsToKeep(body.length);
}

/** A value on its way to a room, by the objects in it and the length of its texts and bytes. */
export function weighValue(value: unknown): number {
  let objects = 0;
  let bytes = 0;
  const open: unknown[] = [value];
  while (open.length > 0) {
    const next = open.pop();
    if (typeof next === 'string') bytes += next.length;
    if (ArrayBuffer.isView(next)) bytes += next.byteLength;
    if (typeof next !== 'object' || next === null || ArrayBuffer.isView(next)) continue;
    if (!Array.isArray(next)) objects++;
    for (const child of Array.isArray(next) ? next : Object.values(next)) open.push(child);
  }
  return rowsOfObjects(objects) + rowsToKeep(bytes);
}

/** A sheet copied inside its room, which is asked for in a few bytes: its cells, and what they hold. */
export const weighSheetCopy = (sheet: { cellCount: number; cellBytes: number }): number =>
  sheet.cellCount * ROWS_PER_CELL + rowsToKeep(sheet.cellBytes);

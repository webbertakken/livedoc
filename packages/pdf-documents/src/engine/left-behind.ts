// What a file's bytes hold that the file no longer leads to (docs/specs/035-pdf-documents/redaction-and-protection.md
// "What each row reads and removes"): updates appended after the first save, objects nothing reaches, and bytes before
// the file starts and after it ends. All of it stays behind when the file is written whole.
import {
  PdfArray,
  PdfDict,
  PdfNumber,
  PdfRef,
  PdfStream,
  type PDF,
  type PdfObject,
} from '@libpdf/core';

const END = [37, 37, 69, 79, 70]; // %%EOF
const START = [37, 80, 68, 70, 45]; // %PDF-
const WHITE: ReadonlySet<number> = new Set([0, 9, 10, 12, 13, 32]);
/** The streams a file is made of, which hold its objects and where they are; no object leads to one. */
const STRUCTURE: ReadonlySet<string> = new Set(['ObjStm', 'XRef']);

const isAt = (bytes: Uint8Array, at: number, mark: readonly number[]): boolean =>
  mark.every((byte, step) => bytes[at + step] === byte);

function placesOf(bytes: Uint8Array, mark: readonly number[]): number[] {
  const places: number[] = [];
  for (let at = bytes.indexOf(mark[0]!); at >= 0; at = bytes.indexOf(mark[0]!, at + 1))
    if (isAt(bytes, at, mark)) places.push(at);
  return places;
}

/** The numbers of the objects the file leads to, each reference followed. */
function reachedNumbers(pdf: PDF): Set<number> {
  const reached = new Set<number>();
  const { trailer } = pdf.context.info;
  const waiting: PdfObject[] = [...trailer].map(([, value]) => value);
  while (waiting.length > 0) {
    const value = waiting.pop()!;
    if (value instanceof PdfRef) {
      if (reached.has(value.objectNumber)) continue;
      reached.add(value.objectNumber);
      const object = pdf.getObject(value);
      if (object) waiting.push(object);
    } else if (value instanceof PdfArray) waiting.push(...value.toArray());
    else if (value instanceof PdfDict) for (const [, each] of value) waiting.push(each);
  }
  return reached;
}

/** The objects the file holds and nothing leads to. */
export function* unreachedObjects(pdf: PDF): Generator<PdfObject> {
  const reached = reachedNumbers(pdf);
  for (let number = 1; number < pdf.context.registry.nextObjectNumber; number += 1) {
    if (reached.has(number)) continue;
    const object = pdf.getObject(PdfRef.of(number, 0));
    if (!object || object instanceof PdfNumber) continue;
    if (object instanceof PdfStream && STRUCTURE.has(object.getName('Type')?.value ?? '')) continue;
    yield object;
  }
}

/** How many things are left behind in `bytes`, the bytes `pdf` was read from. */
export function leftBehind(pdf: PDF, bytes: Uint8Array): number {
  const ends = placesOf(bytes, END);
  // A file laid out for the web has an end of its own for its first page.
  const updates = Math.max(0, ends.length - (pdf.isLinearized ? 2 : 1));
  const last = ends.at(-1);
  const isWhite = (byte: number) => WHITE.has(byte);
  const after = last !== undefined && !bytes.subarray(last + END.length).every(isWhite);
  const start = placesOf(bytes.subarray(0, 1024), START)[0] ?? 0;
  const before = !bytes.subarray(0, start).every(isWhite);
  return updates + Number(after) + Number(before) + [...unreachedObjects(pdf)].length;
}

// How many objects the stored file holds (ISO 32000-2, 7.5.5 and 7.5.8: a trailer's or a cross-reference stream's
// `Size`), so a place the file shown holds past them is known as LiveDoc's own addition: a field built here written
// into the file shown, never a place of the file's (building-fields.md "A field of the file").

/** How far from the end the last trailer is looked for before its cross-reference section is read. */
const TAIL_BYTES = 4096;
/** How much of a cross-reference stream's dictionary is read for its `Size`. */
const DICT_BYTES = 2048;

const latin1 = (bytes: Uint8Array): string => new TextDecoder('latin1').decode(bytes);

const sizeIn = (text: string): number | null => {
  const sizes = [...text.matchAll(/\/Size\s+(\d+)/g)];
  const last = sizes.at(-1)?.[1];
  return last === undefined ? null : Number(last);
};

/** The stored file's object count, by its last cross-reference section; null where none says. */
export function storedObjectCount(bytes: Uint8Array): number | null {
  const tail = latin1(bytes.subarray(Math.max(0, bytes.length - TAIL_BYTES)));
  const trailer = tail.lastIndexOf('trailer');
  if (trailer >= 0) {
    const size = sizeIn(tail.slice(trailer));
    if (size !== null) return size;
  }
  // A cross-reference stream: its dictionary stands where the last startxref points.
  const pointer = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(tail) ?? /startxref\s+(\d+)/.exec(tail);
  const at = pointer ? Number(pointer[1]) : NaN;
  if (!Number.isSafeInteger(at) || at < 0 || at >= bytes.length) return null;
  const dict = latin1(bytes.subarray(at, Math.min(bytes.length, at + DICT_BYTES)));
  const stream = dict.indexOf('stream');
  return sizeIn(stream >= 0 ? dict.slice(0, stream) : dict);
}

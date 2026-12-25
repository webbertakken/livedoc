// A picture's bytes and description in the reader's copy of a page (docs/specs/035-pdf-documents/objects.md
// "Pictures"): a picture put into an image object as it came, a JPEG as its own picture's bytes (DCTDecode) and a PNG decoded
// and packed without loss (FlateDecode); a picture added as a new image object; and a description written on the
// picture's own marked content as its `Alt` (ISO 32000 §14.9.3) and read back from it. Nothing here writes the file:
// what is changed is the reader's copy, regenerated only by a rewrite.
import { StampPictureBytes, type StampPicture } from '../custom-stamp';
import type { ObjectBounds } from '../object-place';
import { pictureBytesForFile } from './embed-picture';
import type { ReaderFile } from './reader-file';

// The marked content a picture drawn in none is wrapped in to carry its description.
const SPAN = 'Span';
const ALT = 'Alt';
// FPDF_OBJECT_STRING: a mark's parameter that is a string.
const PARAM_STRING = 3;
// A text string's byte order mark, before its UTF-16BE code units (ISO 32000 §7.9.2.2).
const UTF16BE_MARK = [0xfe, 0xff];

/** The bytes a picture names, where they are handed in and are its form's; null otherwise. */
export function pictureBytesOf(
  file: ReaderFile,
  picture: StampPicture | undefined,
): Uint8Array | null {
  const bytes = picture ? file.objectPictures.get(picture.key) : undefined;
  return picture && bytes && StampPictureBytes.fit(picture.type, bytes) ? bytes : null;
}

/** Puts the picture of `bytes`, of `picture`'s form, into the image object `object` of the loaded page `page`: whether it took them. */
export function putPicture(
  file: ReaderFile,
  page: number,
  object: number,
  picture: StampPicture,
  bytes: Uint8Array,
): boolean {
  const { p } = file;
  const own = pictureBytesForFile(picture.type, bytes);
  const pages = file.alloc(4);
  const data = file.alloc(own.length);
  try {
    file.heap.set(new Uint8Array(Int32Array.of(page).buffer), pages);
    file.heap.set(own, data);
    const put = picture.type === 'jpeg' ? p.EPDFImageObj_SetJpeg : p.EPDFImageObj_SetPng;
    return put(pages, 1, object, data, own.length);
  } finally {
    file.free(data);
    file.free(pages);
  }
}

/**
 * A new image object of `bytes` drawn over `box` of the loaded page `page`, not yet on it; 0 where it is refused.
 * Made in `doc`, the page's: the open file's where none is named.
 */
export function newPicture(
  file: ReaderFile,
  page: number,
  box: ObjectBounds,
  picture: StampPicture,
  bytes: Uint8Array,
  doc: number = file.doc,
): number {
  const { p } = file;
  const object = p.FPDFPageObj_NewImageObj(doc);
  if (!object) return 0;
  const [left, bottom, right, top] = box;
  if (
    !putPicture(file, page, object, picture, bytes) ||
    !p.FPDFImageObj_SetMatrix(object, right - left, 0, 0, top - bottom, left, bottom)
  ) {
    p.FPDFPageObj_Destroy(object);
    return 0;
  }
  return object;
}

/** A description as a text string's bytes: as it is where it is printable ASCII, else UTF-16BE after its mark. */
function textStringOf(alt: string): Uint8Array {
  if (/^[\x20-\x7e]*$/.test(alt)) return new TextEncoder().encode(alt);
  const bytes = new Uint8Array(2 + alt.length * 2);
  bytes.set(UTF16BE_MARK);
  for (let at = 0; at < alt.length; at += 1) {
    const unit = alt.charCodeAt(at);
    bytes[2 + at * 2] = unit >> 8;
    bytes[3 + at * 2] = unit & 0xff;
  }
  return bytes;
}

/**
 * Writes `alt` as the object's description: on its innermost marked content where it is drawn in some (a tagged
 * file's `Figure`), else in a `Span` of its own. Whether it was written.
 */
export function describe(file: ReaderFile, object: number, alt: string): boolean {
  const { p } = file;
  const count = p.FPDFPageObj_CountMarks(object);
  const mark =
    count > 0 ? p.FPDFPageObj_GetMark(object, count - 1) : p.FPDFPageObj_AddMark(object, SPAN);
  if (!mark) return false;
  const bytes = textStringOf(alt);
  const value = file.alloc(Math.max(bytes.length, 1));
  try {
    file.heap.set(bytes, value);
    return p.FPDFPageObjMark_SetBlobParam(file.doc, object, mark, ALT, value, bytes.length);
  } finally {
    file.free(value);
  }
}

/**
 * A text string's bytes as words (ISO 32000 §7.9.2.2): UTF-16BE after its mark, UTF-8 after its own, else each byte
 * a character, as printable PDFDocEncoding is.
 */
function wordsOf(bytes: Uint8Array): string {
  if (bytes[0] === 0xfe && bytes[1] === 0xff)
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf)
    return new TextDecoder().decode(bytes.subarray(3));
  return new TextDecoder('latin1').decode(bytes);
}

/**
 * The object's description as its marked content holds it, innermost first, read as the text string's own bytes (the
 * reader's own reading takes them for UTF-8); empty where none holds one, cut to `most` characters.
 */
export function altOf(file: ReaderFile, object: number, most: number): string {
  const { p } = file;
  const length = file.alloc(4);
  try {
    for (let at = p.FPDFPageObj_CountMarks(object) - 1; at >= 0; at -= 1) {
      const mark = p.FPDFPageObj_GetMark(object, at);
      if (!mark || p.FPDFPageObjMark_GetParamValueType(mark, ALT) !== PARAM_STRING) continue;
      if (!p.FPDFPageObjMark_GetParamBlobValue(mark, ALT, 0, 0, length)) continue;
      const size = file.runtime.getValue(length, 'i32');
      if (size <= 0) continue;
      const buffer = file.alloc(size);
      try {
        if (!p.FPDFPageObjMark_GetParamBlobValue(mark, ALT, buffer, size, length)) continue;
        const alt = wordsOf(file.heap.slice(buffer, buffer + size)).trim();
        if (!alt) continue;
        if (alt.length <= most) return alt;
        file.clamped('text');
        return alt.slice(0, most);
      } finally {
        file.free(buffer);
      }
    }
    return '';
  } finally {
    file.free(length);
  }
}

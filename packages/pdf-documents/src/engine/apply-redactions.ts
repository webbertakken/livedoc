// Applying redactions (docs/specs/035-pdf-documents/redaction-and-protection.md "Applying", "What applying does to the
// content", "The test of a redaction") over a bake of the open file, in steps each written before the next reads it:
// the writer takes off what lies under each `Redact` (redaction-annotations-file.ts); the reader cuts the shapes under
// them (redaction-shapes.ts), then applies every `Redact`
// on each page holding one, which removes the glyphs and pixels under its boxes, cuts text in forms the page draws, and
// draws its `RO`, the look when applied; then the file written whole is read again, and any text left under a box
// refuses it. Text outside every box that the page lost counts its redactions as widened. The text that lay under
// each box is taken out of the bookmarks and alternative text too (redaction-words-file.ts).
import type { Box } from '../mark';
import type { PdfEngineLog } from '../engine-contract';
import type { RedactionsApplied } from '../redactions-applied';
import { APPLIED_REDACTION_KEY } from './redaction-applied';
import { PDF_REDACTION_PHRASE_MIN_CHARS } from '../limits';
import { cutShapes } from './redaction-shapes';
import { removeRedactedWords } from './redaction-words-file';
import { clearUnderRedactions, type RedactionPages } from './redaction-annotations-file';
import { withReaderFile, type Pdfium, type ReaderFile } from './reader-file';
import { keepDrawing } from './kept-drawing';
import { openWriter } from './writer';

/** A page's characters, spaces aside, by where their middles fall: under a box, or outside every one. */
type Counted = { readonly under: number; readonly outside: number };

const inside = ([left, bottom, right, top]: Box, x: number, y: number): boolean =>
  x >= left && x <= right && y >= bottom && y <= top;

/** Whether a text object is part of a redaction's drawing when applied, the artifact naming LiveDoc's key. */
function isAppliedDrawing(file: ReaderFile, object: number): boolean {
  const { p } = file;
  for (let at = p.FPDFPageObj_CountMarks(object) - 1; at >= 0; at -= 1) {
    const mark = p.FPDFPageObj_GetMark(object, at);
    if (mark && p.FPDFPageObjMark_GetParamValueType(mark, APPLIED_REDACTION_KEY) > 0) return true;
  }
  return false;
}

/** Page `index`'s characters counted against `boxes`, a redaction's drawing when applied left out. */
function counted(file: ReaderFile, page: number, boxes: readonly Box[]): Counted {
  const { p } = file;
  const text = p.FPDFText_LoadPage(page);
  if (!text) return { under: 0, outside: 0 };
  // Four doubles: left, right, bottom, top, as the reader writes a character's box.
  const out = file.alloc(32);
  const drawn = new Map<number, boolean>();
  let under = 0;
  let outside = 0;
  try {
    const count = Math.max(p.FPDFText_CountChars(text), 0);
    for (let at = 0; at < count; at += 1) {
      if (/\s/u.test(String.fromCodePoint(p.FPDFText_GetUnicode(text, at) || 32))) continue;
      const object = p.FPDFText_GetTextObject(text, at);
      if (object) {
        if (!drawn.has(object)) drawn.set(object, isAppliedDrawing(file, object));
        if (drawn.get(object)) continue;
      }
      if (!p.FPDFText_GetCharBox(text, at, out, out + 8, out + 16, out + 24)) continue;
      const x =
        (file.runtime.getValue(out, 'double') + file.runtime.getValue(out + 8, 'double')) / 2;
      const y =
        (file.runtime.getValue(out + 16, 'double') + file.runtime.getValue(out + 24, 'double')) / 2;
      if (boxes.some((box) => inside(box, x, y))) under += 1;
      else outside += 1;
    }
    return { under, outside };
  } finally {
    file.free(out);
    p.FPDFText_ClosePage(text);
  }
}

/** The text under each box of a page, its whitespace collapsed: phrases long enough to take out elsewhere. */
function phrasesUnder(file: ReaderFile, page: number, boxes: readonly Box[]): string[] {
  const { p } = file;
  const text = p.FPDFText_LoadPage(page);
  if (!text) return [];
  try {
    return boxes.flatMap(([left, bottom, right, top]) => {
      const size = p.FPDFText_GetBoundedText(text, left, top, right, bottom, 0, 0);
      if (size <= 0) return [];
      const out = file.alloc((size + 1) * 2);
      try {
        p.FPDFText_GetBoundedText(text, left, top, right, bottom, out, size + 1);
        const phrase = file.runtime.UTF16ToString(out).replace(/\s+/gu, ' ').trim();
        return phrase.length >= PDF_REDACTION_PHRASE_MIN_CHARS ? [phrase] : [];
      } finally {
        file.free(out);
      }
    });
  } finally {
    p.FPDFText_ClosePage(text);
  }
}

/** Each page holding a redaction counted, by its place; null where a page does not load. */
function countedPages(file: ReaderFile, pages: RedactionPages): Map<number, Counted> | null {
  const all = new Map<number, Counted>();
  for (const [at, { boxes }] of pages) {
    const one = file.withPage(at, (page) => counted(file, page, boxes));
    if (!one) return null;
    all.set(at, one);
  }
  return all;
}

/** Applies every redaction on the pages holding one and writes the file whole; null where any step fails. */
function appliedWhole(
  file: ReaderFile,
  pages: RedactionPages,
): {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly before: Map<number, Counted>;
  readonly phrases: readonly string[];
} | null {
  const { p } = file;
  const before = countedPages(file, pages);
  if (!before) return null;
  const phrases = new Set<string>();
  for (const [at, { boxes }] of pages) {
    const done = file.withPage(
      at,
      (page) =>
        phrasesUnder(file, page, boxes).every((phrase) => phrases.add(phrase)) &&
        cutShapes(file, page, boxes) !== null &&
        p.EPDFPage_ApplyRedactions(page) &&
        p.FPDFPage_GenerateContent(page),
    );
    if (!done) return null;
  }
  try {
    // Longest first, so a phrase within another never leaves the rest of it behind.
    const longestFirst = [...phrases].sort((a, b) => b.length - a.length);
    return { bytes: file.writtenWhole(), before, phrases: longestFirst };
  } catch {
    return null;
  }
}

/** `bytes` with the phrases taken out of its bookmarks and alternative text, written whole where any were. */
async function withoutWords(
  bytes: Uint8Array<ArrayBuffer>,
  phrases: readonly string[],
  password: string | null,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (phrases.length === 0) return bytes;
  const pdf = await openWriter(bytes, password);
  if (!pdf) return null;
  if (removeRedactedWords(pdf, phrases) === 0) return bytes;
  try {
    return (await pdf.save()) as Uint8Array<ArrayBuffer>;
  } catch {
    return null;
  }
}

/** `bytes` (a bake of the open file) with every redaction applied, checked; or why not, nothing written. */
export async function applyRedactions(
  pdfium: Pdfium,
  bytes: Uint8Array,
  password: string | null,
  log?: PdfEngineLog,
): Promise<RedactionsApplied> {
  const pdf = await openWriter(bytes, password);
  if (!pdf) return { ok: false, why: 'unreadable' };
  const { pages, count, markIds } = clearUnderRedactions(pdf);
  if (count === 0) return { ok: false, why: 'none' };
  let applied: ReturnType<typeof appliedWhole>;
  let whole: Uint8Array<ArrayBuffer>;
  try {
    const cleared = (await pdf.save()) as Uint8Array<ArrayBuffer>;
    // saving.md "A page written anew": what the page draws beside its redactions stays as it is.
    const kept = await keepDrawing(cleared, {
      password,
      anew: (index) => pages.has(index),
      ...(log ? { log } : {}),
    });
    applied = withReaderFile(pdfium, kept.bytes, password, (file) => appliedWhole(file, pages));
    if (!applied) return { ok: false, why: 'unwritten' };
    whole = await kept.restored(applied.bytes);
  } catch {
    return { ok: false, why: 'unwritten' };
  }
  const written = await withoutWords(whole, applied.phrases, password);
  if (!written) return { ok: false, why: 'unwritten' };
  const after = withReaderFile(pdfium, written, password, (file) => countedPages(file, pages));
  if (!after) return { ok: false, why: 'unreadable' };
  let textLeft = 0;
  let widened = 0;
  for (const [at, { marks }] of pages) {
    const now = after.get(at)!;
    textLeft += now.under;
    if (now.outside < applied.before.get(at)!.outside) widened += marks;
  }
  if (textLeft > 0) return { ok: false, why: 'text-left', textLeft };
  return { ok: true, bytes: written, applied: count, pages: pages.size, widened, markIds };
}

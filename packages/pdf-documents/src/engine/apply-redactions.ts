// Applying redactions (docs/specs/035-pdf-documents/redaction-and-protection.md "Applying", "What applying does to the
// content", "The test of a redaction") over a bake of the open file, in steps each written before the next reads it:
// the writer takes off the annotations under each `Redact` (redaction-annotations-file.ts) and cuts all the pages draw
// there, in forms, patterns and masks too (cut-under-redactions.ts); the reader applies every `Redact`, which removes
// the glyphs and pixels under its boxes and draws its `RO`, the look when applied; the names that repeat what was
// taken are changed (redaction-words-file.ts); then the file written is read again, and anything still under a box, or
// that cannot be read there, refuses it. What went beside the boxes counts their redactions as widened.
import type { Box } from '../mark';
import type { PdfEngineLog } from '../engine-contract';
import type { RedactionsApplied } from '../redactions-applied';
import { APPLIED_REDACTION_KEY } from './redaction-applied';
import { PDF_REDACTION_PHRASE_LINES } from '../limits';
import { RedactedNames } from '../redaction-names';
import { cutUnderRedactions, leftUnderRedactions, type CutFile } from './cut-under-redactions';
import { noteDrawn, writtenAlike, type PagesDrawn, type Written } from './drawn-alike';
import { TooMuchUnder } from './drawn-under';
import { removeRedactedWords } from './redaction-words-file';
import { clearUnderRedactions, type RedactionPages } from './redaction-annotations-file';
import { annotationsHeld, takeOutAnnotations, unlistedMarks } from './take-out-annotations';
import { withReaderFile, type Pdfium, type ReaderFile } from './reader-file';
import { keepDrawing, maskWordClips } from './kept-drawing';
import { openWriter } from './writer';

/** The last code Unicode gives a character. */
const LAST_CODE = 0x10_ff_ff;

/** A page's characters, spaces aside, by where their middles fall: under a box, or outside every one. */
type Counted = { readonly under: number; readonly outside: number };

const inside = ([left, bottom, right, top]: Box, x: number, y: number): boolean =>
  x >= left && x <= right && y >= bottom && y <= top;

/** Whether a character's code is a space's; a font may map a character to a code that is no character's. */
const isSpace = (code: number): boolean =>
  code >= 0 && code <= LAST_CODE && /\s/u.test(String.fromCodePoint(code));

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
      const object = p.FPDFText_GetTextObject(text, at);
      const letter = p.FPDFText_GetUnicode(text, at);
      // One the font maps to no letter, or to a code that is none, is drawn all the same.
      if (letter === 0 ? !object : isSpace(letter)) continue;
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

/** The text under each box of a page, line by line; none under one that covers none. */
function linesUnder(file: ReaderFile, page: number, boxes: readonly Box[]): string[][] {
  const { p } = file;
  const text = p.FPDFText_LoadPage(page);
  if (!text) return boxes.map(() => []);
  try {
    return boxes.map(([left, bottom, right, top]) => {
      const size = p.FPDFText_GetBoundedText(text, left, top, right, bottom, 0, 0);
      if (size <= 0) return [];
      const out = file.alloc((size + 1) * 2);
      try {
        p.FPDFText_GetBoundedText(text, left, top, right, bottom, out, size + 1);
        return file.runtime
          .UTF16ToString(out)
          .split(/[\r\n]+/u)
          .map((line) => line.replace(/\s+/gu, ' ').trim())
          .filter((line) => line !== '');
      } finally {
        file.free(out);
      }
    });
  } finally {
    p.FPDFText_ClosePage(text);
  }
}

/** What a file's names are held against: all the text under each box, and each line of a few alone. */
function phrasesOf(lines: ReadonlyMap<number, readonly (readonly string[])[]>): string[] {
  return [...lines.values()]
    .flat()
    .flatMap((under) => [
      under.join(' '),
      ...(under.length <= PDF_REDACTION_PHRASE_LINES ? under : []),
    ]);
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

/** What the pages hold before anything is taken off: their characters counted, and the text under each box. */
type Before = {
  readonly counted: ReadonlyMap<number, Counted>;
  readonly lines: ReadonlyMap<number, readonly (readonly string[])[]>;
};

function readBefore(file: ReaderFile, pages: RedactionPages): Before | null {
  const counts = countedPages(file, pages);
  if (!counts) return null;
  const lines = new Map<number, string[][]>();
  for (const [at, { boxes }] of pages)
    lines.set(at, file.withPage(at, (page) => linesUnder(file, page, boxes)) ?? []);
  return { counted: counts, lines };
}

/** Applies every redaction on the pages holding one and writes the file whole; null where any step fails. */
function appliedWhole(file: ReaderFile, pages: RedactionPages): Written | null {
  const { p } = file;
  const drawn: PagesDrawn = new Map();
  for (const at of pages.keys())
    if (
      !file.withPage(at, (page) => {
        if (!p.EPDFPage_ApplyRedactions(page)) return false;
        noteDrawn(drawn, file, at, page);
        return p.FPDFPage_GenerateContent(page);
      })
    )
      return null;
  try {
    return { bytes: file.writtenWhole(), drawn };
  } catch {
    return null;
  }
}

const refusedFor = (error: unknown): RedactionsApplied => ({
  ok: false,
  why: error instanceof TooMuchUnder ? 'too-much' : 'unwritten',
});

/** Applies every redaction of `bytes`, the bytes of a file (a bake's, or the stored ones); answers what it wrote. */
export async function applyRedactions(
  pdfium: Pdfium,
  bytes: Uint8Array,
  password: string | null,
  log: PdfEngineLog = () => {},
): Promise<RedactionsApplied> {
  const pdf = await openWriter(bytes, password);
  if (!pdf) return { ok: false, why: 'unreadable' };
  const { pages, count, markIds } = clearUnderRedactions(pdf);
  if (count === 0) return { ok: false, why: 'none' };
  // Cut before the reader loads a page: what draws too much is refused here, and would take all the reader's memory.
  let cut: CutFile;
  try {
    maskWordClips(pdf, pages.keys());
    cut = cutUnderRedactions(pdf, pages);
  } catch (error) {
    return refusedFor(error);
  }
  const before = withReaderFile(pdfium, bytes, password, (file) => readBefore(file, pages));
  if (!before) return { ok: false, why: 'unreadable' };
  let written: Uint8Array;
  let widenedPages: ReadonlySet<number>;
  let names: number;
  try {
    if (cut.found.size > 0) log(`[pdf] redactions-cut ${kinds(cut.found)}`);
    widenedPages = cut.widened;
    const cleared = (await pdf.save()) as Uint8Array<ArrayBuffer>;
    // saving.md "A page written anew": what the page draws beside its redactions stays as it is.
    const kept = await keepDrawing(cleared, {
      password,
      anew: (index) => cut.pages.has(index),
      log,
    });
    const applied = writtenAlike(pdfium, password, log, () =>
      withReaderFile(pdfium, kept.bytes, password, (file) => appliedWhole(file, cut.pages)),
    );
    if (!applied) return { ok: false, why: 'unwritten' };
    if (applied === 'lost') return { ok: false, why: 'drawing-lost' };
    const whole = await openWriter(await kept.restored(applied), password);
    if (!whole) return { ok: false, why: 'unwritten' };
    cut.together(whole);
    // The reader took each redaction off its page, and leaves what else names it.
    takeOutAnnotations(whole, unlistedMarks(annotationsHeld(whole)));
    names = removeRedactedWords(whole, {
      phrases: RedactedNames.phrases(phrasesOf(before.lines)),
      pages,
      bare: new Map(
        [...before.lines].map(([at, lines]) => [
          at,
          new Set(lines.flatMap((under, index) => (under.length === 0 ? [index] : []))),
        ]),
      ),
    });
    written = await whole.save();
  } catch (error) {
    return refusedFor(error);
  }
  const left = await checked(pdfium, written, password, pages);
  if (!left) return { ok: false, why: 'unreadable' };
  if (left.text > 0) return { ok: false, why: 'text-left', textLeft: left.text };
  if (left.found.size > 0) {
    log(`[pdf] redaction-left ${kinds(left.found)}`);
    return { ok: false, why: 'content-left' };
  }
  let widened = 0;
  for (const [at, { marks }] of pages)
    if (widenedPages.has(at) || left.outside.get(at)! < before.counted.get(at)!.outside)
      widened += marks;
  const file = written as Uint8Array<ArrayBuffer>;
  return { ok: true, bytes: file, applied: count, pages: pages.size, widened, names, markIds };
}

const kinds = (found: ReadonlyMap<string, number>): string =>
  [...found].map(([kind, count]) => `${kind}=${count}`).join(' ');

/** The test of a redaction: the written file read again for everything it draws under the boxes; null unread. */
async function checked(
  pdfium: Pdfium,
  written: Uint8Array,
  password: string | null,
  pages: RedactionPages,
): Promise<{
  readonly text: number;
  readonly outside: ReadonlyMap<number, number>;
  readonly found: ReadonlyMap<string, number>;
} | null> {
  const after = withReaderFile(pdfium, written, password, (file) => countedPages(file, pages));
  const pdf = await openWriter(written, password);
  if (!after || !pdf) return null;
  const { found, asides } = leftUnderRedactions(pdf, pages);
  const counts = [...after.values()];
  if (asides.size > 0) {
    // Text in a pattern or a mask, which the reader finds only on a page.
    const laid = await pdf.save();
    const hidden = withReaderFile(pdfium, laid, password, (file) => countedPages(file, asides));
    if (!hidden) return null;
    counts.push(...hidden.values());
  }
  return {
    text: counts.reduce((sum, { under }) => sum + under, 0),
    outside: new Map([...after].map(([at, { outside }]) => [at, outside])),
    found,
  };
}

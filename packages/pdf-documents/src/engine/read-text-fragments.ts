// A page's fragments (docs/specs/035-pdf-documents/editing-text.md "Text boxes"): each text object the page's own
// content draws visibly, with its characters as the reader maps them, its box along its direction, its font and size
// and the marked content it is drawn in. Text a form object draws is that object's, and invisible text (a scan's
// recognised words) the scan's: neither is read here. Nothing of the page is changed by reading it.
import { PDF_PAGE_FRAGMENTS_MAX, PDF_PAGE_TEXT_MAX_CHARS } from '../limits';
import { TextFragment, type TextFragmentRead } from '../text-fragment';
import { IDENTITY, matrixOf } from './object-matrix';
import type { ReaderFile } from './reader-file';

// FPDF_PAGEOBJ_TEXT.
const OBJECT_TEXT = 1;
// Text rendering modes that draw nothing: invisible (3) and clip only (7).
const INVISIBLE = new Set([3, 7]);
// Room for a font's base name, as the reader writes it.
const NAME_BYTES = 256;
const SPACE = 0x20;

type Read = { codes: number[]; unmapped: number; spaced: boolean };

export type PageFragments = { readonly fragments: readonly TextFragment[]; readonly cut: boolean };

const characterOf = (code: number): string =>
  code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
    ? String.fromCodePoint(code)
    : '\uFFFD';

/**
 * Each fragment's characters, from the reader's text of the page, and whether the reader reads a space before it. A
 * character the reader adds (a space, a line's end) is never a fragment's own: it is the space before what follows.
 */
function charactersOf(file: ReaderFile, page: number, reads: Map<number, Read>): void {
  const { p } = file;
  const text = p.FPDFText_LoadPage(page);
  if (!text) return;
  try {
    const count = Math.min(Math.max(p.FPDFText_CountChars(text), 0), PDF_PAGE_TEXT_MAX_CHARS);
    let gap = false;
    for (let at = 0; at < count; at += 1) {
      if (p.FPDFText_IsGenerated(text, at) === 1) {
        gap = true;
        continue;
      }
      const read = reads.get(p.FPDFText_GetTextObject(text, at));
      if (!read) continue;
      const code = p.FPDFText_GetUnicode(text, at);
      if (gap && read.codes.length === 0) read.spaced = true;
      else if (gap) read.codes.push(SPACE);
      gap = false;
      read.codes.push(code);
      if (p.FPDFText_HasUnicodeMapError(text, at) === 1) read.unmapped += 1;
    }
  } finally {
    p.FPDFText_ClosePage(text);
  }
}

/** The page's fragments in the order drawn, at most `most`; null where there is no such page. */
export function readTextFragments(
  file: ReaderFile,
  index: number,
  most: number = PDF_PAGE_FRAGMENTS_MAX,
): PageFragments | null {
  const { p } = file;
  return file.withPage(index, (page) => {
    const matrix = file.alloc(24);
    const quad = file.alloc(32);
    const size = file.alloc(4);
    const name = file.alloc(NAME_BYTES);
    const objects: {
      object: number;
      fragment: Omit<TextFragmentRead, 'text' | 'readable' | 'spaced'>;
    }[] = [];
    let cut = false;
    try {
      const count = Math.max(p.FPDFPage_CountObjects(page), 0);
      for (let at = 0; at < count; at += 1) {
        const object = p.FPDFPage_GetObject(page, at);
        if (p.FPDFPageObj_GetType(object) !== OBJECT_TEXT) continue;
        if (INVISIBLE.has(p.FPDFTextObj_GetTextRenderMode(object))) continue;
        if (objects.length === most) {
          cut = true;
          break;
        }
        const [a, b, c, d, e, f] = matrixOf(file, object, matrix) ?? IDENTITY;
        if (!p.FPDFPageObj_GetRotatedBounds(object, quad)) continue;
        const corners = [0, 4, 8, 12, 16, 20, 24, 28].map((offset) =>
          file.held(file.runtime.getValue(quad + offset, 'float')),
        );
        file.heap.fill(0, size, size + 4);
        const own = p.FPDFTextObj_GetFontSize(object, size)
          ? file.runtime.getValue(size, 'float')
          : 0;
        const font = p.FPDFTextObj_GetFont(object);
        const written = font ? p.FPDFFont_GetBaseFontName(font, name, NAME_BYTES) : 0;
        objects.push({
          object,
          fragment: {
            at,
            quad: corners,
            origin: { x: e, y: f },
            angle: (Math.atan2(b, a) * 180) / Math.PI,
            size: own * Math.hypot(c, d),
            font: written > 1 && written <= NAME_BYTES ? file.latin1(name, written - 1) : '',
            mcid: p.FPDFPageObj_GetMarkedContentID(object),
          },
        });
      }
    } finally {
      file.free(matrix);
      file.free(quad);
      file.free(size);
      file.free(name);
    }
    if (cut) file.clamped('list');
    const reads = new Map<number, Read>(
      objects.map(({ object }) => [object, { codes: [], unmapped: 0, spaced: false }]),
    );
    charactersOf(file, page, reads);
    // An object the reader reads no character in draws none: a space its text leaves out.
    const fragments = objects.flatMap(({ object, fragment }) => {
      const { codes, unmapped, spaced } = reads.get(object)!;
      if (codes.length === 0) return [];
      const text = codes.map(characterOf).join('');
      return [TextFragment.of({ ...fragment, text, readable: codes.length > unmapped, spaced })];
    });
    return { fragments, cut };
  });
}

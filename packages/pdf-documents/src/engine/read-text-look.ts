// The look of a page's text nearest a place (docs/specs/035-pdf-documents/fields.md "Placing a fill mark": Text): the
// size the file sets that character at and the kind of face its font is, read from the reader's text of the page.
import type { PagePoint } from '../engine-contract';
import { PDF_TEXT_SIZE_MAX_PT, PDF_TEXT_SIZE_MIN_PT } from '../limits';
import { TextLook } from '../text-look';
import type { ReaderFile } from './reader-file';

// A character drawn as nothing: a space, a line end.
const BLANK = /\s/;
// Room for a font's name, as the reader writes it.
const NAME_BYTES = 256;

/**
 * The character the file draws nearest `at`, by the distance to its box; never one the reader made up (a line end)
 * nor a blank. -1 where there is none. `box`: 32 bytes of the reader's memory.
 */
function nearestGlyph(file: ReaderFile, text: number, at: PagePoint, box: number): number {
  const { p } = file;
  let found = -1;
  let best = Infinity;
  const count = p.FPDFText_CountChars(text);
  for (let index = 0; index < count; index += 1) {
    if (p.FPDFText_IsGenerated(text, index) === 1) continue;
    const unicode = p.FPDFText_GetUnicode(text, index);
    // A code the file maps to nothing, or past Unicode, is drawn as something: never taken for a blank.
    const blank =
      unicode !== 0 && unicode <= 0x10ffff && BLANK.test(String.fromCodePoint(unicode));
    if (blank) continue;
    if (!p.FPDFText_GetCharBox(text, index, box, box + 8, box + 16, box + 24)) continue;
    const [left, right, bottom, top] = [0, 8, 16, 24].map((offset) =>
      file.runtime.getValue(box + offset, 'double'),
    ) as [number, number, number, number];
    const dx = Math.max(left - at.x, 0, at.x - right);
    const dy = Math.max(bottom - at.y, 0, at.y - top);
    const distance = Math.hypot(dx, dy);
    if (distance < best) {
      best = distance;
      found = index;
    }
  }
  return found;
}

/** The look of the character nearest `at`; null where the page has no text, or there is no such page. */
export function readTextLook(file: ReaderFile, index: number, at: PagePoint): TextLook | null {
  const { p } = file;
  return (
    file.withPage(index, (page) => {
      if (!Number.isFinite(at.x) || !Number.isFinite(at.y)) return null;
      const text = p.FPDFText_LoadPage(page);
      if (!text) return null;
      const name = file.alloc(NAME_BYTES);
      const flags = file.alloc(4);
      const box = file.alloc(32);
      try {
        const nearest = nearestGlyph(file, text, at, box);
        if (nearest < 0) return null;
        const size = p.FPDFText_GetFontSize(text, nearest);
        file.heap.fill(0, flags, flags + 4);
        const written = p.FPDFText_GetFontInfo(text, nearest, name, NAME_BYTES, flags);
        const font = written > 1 && written <= NAME_BYTES ? file.latin1(name, written - 1) : '';
        const held = Number.isFinite(size) ? size : PDF_TEXT_SIZE_MIN_PT;
        return {
          size: Math.min(Math.max(held, PDF_TEXT_SIZE_MIN_PT), PDF_TEXT_SIZE_MAX_PT),
          face: TextLook.faceOf(font, file.runtime.getValue(flags, 'i32')),
        };
      } finally {
        file.free(name);
        file.free(flags);
        file.free(box);
        p.FPDFText_ClosePage(text);
      }
    }) ?? null
  );
}

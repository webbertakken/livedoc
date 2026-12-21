// A PDF text box's Font menu (docs/specs/035-pdf-documents/editing-text.md "Formatting": Font): the selection's own
// font first, as the file names it, then the page's other fonts, a family once each, then the document fonts the page
// does not hold; each of the page's fonts says how many glyphs it holds where the file embeds it. Pure.
import { MARK_FONTS, type PageFontListed } from '@livedoc/pdf-documents';
import type { FixedFontLayout } from '@/lib/office/office-font-menu';

const GLYPHS = new Intl.NumberFormat('en-GB');

/** How many glyphs a font holds, as its row says it: "38 glyphs", "1 glyph". */
export const glyphsNote = (count: number): string =>
  `${GLYPHS.format(count)} ${count === 1 ? 'glyph' : 'glyphs'}`;

/** The menu's families in order, and how many of them, the page's, lead before its separator, with their notes. */
export function pdfFontMenu(
  own: string,
  page: readonly PageFontListed[],
): { families: readonly string[]; layout: FixedFontLayout } {
  const key = (family: string) => family.toLowerCase();
  const others = page.filter((font) => key(font.family) !== key(own));
  const lead = own ? [own, ...others.map((font) => font.family)] : [];
  const held = new Set(lead.map(key));
  const notes: Record<string, string> = {};
  for (const font of page)
    if (font.glyphs !== undefined) notes[font.family] = glyphsNote(font.glyphs);
  return {
    families: [...lead, ...MARK_FONTS.filter((family) => !held.has(key(family)))],
    layout: { leading: Math.max(1, lead.length), notes },
  };
}

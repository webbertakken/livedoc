// The Default font (docs/specs/035-pdf-documents/editing-text.md "Formatting"): the person's own family for text
// boxes, Arimo until changed, one of the Font control's document fonts. It reaches a box as its fallback, held in the
// box's format by the first change of a person whose Default font is not Arimo ("The Default font is kept with the
// box"), so every browser, the room and the command line draw the box alike.
import { BoxFormat, MARK_FONTS, MarkFonts, PDF_TEXT_DEFAULT_FAMILY } from '@livedoc/pdf-documents';
import { readUserPreferences, type UserPreferences } from '@/lib/user-preferences';

/** The Default font's choices: Arimo, then the Font control's document fonts. */
export const PDF_DEFAULT_FONT_CHOICES: readonly string[] = [PDF_TEXT_DEFAULT_FAMILY, ...MARK_FONTS];

/** The person's Default font: a family of the Font control's, or Arimo for anything else. */
export const pdfDefaultFont = (prefs: UserPreferences): string =>
  MarkFonts.of(prefs.pdfDefaultFont) ?? PDF_TEXT_DEFAULT_FAMILY;

/** The preferences with the Default font set; Arimo is kept as none. */
export const withPdfDefaultFont = (prefs: UserPreferences, font: string): UserPreferences => {
  const { pdfDefaultFont: _, ...rest } = prefs;
  const chosen = MarkFonts.of(font);
  return chosen ? { ...rest, pdfDefaultFont: chosen } : rest;
};

/** A box's format with this person's Default font as its fallback, where it holds none and the font is not Arimo. */
export function withBoxFallback(format: BoxFormat | undefined): BoxFormat | undefined {
  if (format?.fallback) return format;
  const font = pdfDefaultFont(readUserPreferences());
  return font === PDF_TEXT_DEFAULT_FAMILY ? format : BoxFormat.patch(format, { fallback: font });
}

/** Whether a format changes nothing of a box but its fallback: no change to the box at all. */
export const fallbackAlone = (format: BoxFormat | undefined): boolean =>
  BoxFormat.same(BoxFormat.patch(format, { fallback: null }), undefined);

// The families a spreadsheet theme's font is chosen from (docs/specs/029-sheets/formatting.md "Themes"; settings.md
// "Spreadsheet settings", D577): the Font menu's served ones, Arial first, for Customise and Default Font alike.
import { DOCUMENT_FONTS } from '@livedoc/document';

export const THEME_FONTS: readonly string[] = [
  ...new Set(['Arial', ...DOCUMENT_FONTS.filter((f) => f.menu).map((f) => f.name)]),
];

/** The families offered, a theme's own first when the menu has none of it (a file's font, say). */
export function themeFontOptions(current: string): readonly string[] {
  return THEME_FONTS.includes(current) ? THEME_FONTS : [current, ...THEME_FONTS];
}

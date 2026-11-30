// docs/specs/029-sheets/settings.md "Spreadsheet settings" (D577) and formatting.md "Themes": the families a theme's
// font is chosen from, in Customise and in File › Settings' Default Font alike.
import { describe, expect, it } from 'vitest';
import { THEME_FONTS, themeFontOptions } from './theme-fonts';

describe('themeFontOptions', () => {
  it('offers the Font menu’s families, Arial first', () => {
    expect(THEME_FONTS[0]).toBe('Arial');
    expect(themeFontOptions('Arial')).toEqual(THEME_FONTS);
    expect(new Set(THEME_FONTS).size).toBe(THEME_FONTS.length);
  });

  it('lists a theme’s own family first when the menu has none of it', () => {
    expect(themeFontOptions('Calibri')).toEqual(['Calibri', ...THEME_FONTS]);
  });
});

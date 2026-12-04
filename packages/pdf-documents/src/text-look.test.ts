import { describe, expect, it } from 'vitest';
import { MarkFonts } from './mark-fonts';
import { TextLook } from './text-look';

// fields.md "Placing a fill mark": Text takes the face of the page's nearest text: Roboto Mono for a fixed-pitch font,
// Roboto Serif for a serif one, Helvetica otherwise.

describe("a file's face", () => {
  it('is mono by its flag or its name, serif by its flag or its name, and sans otherwise', () => {
    expect(TextLook.faceOf('ABCDEF+Anything', 1)).toBe('mono');
    expect(TextLook.faceOf('Courier', 0)).toBe('mono');
    expect(TextLook.faceOf('ABCDEF+Anything', 2)).toBe('serif');
    expect(TextLook.faceOf('Times-Roman', 32)).toBe('serif');
    expect(TextLook.faceOf('NotoSans-Regular', 2)).toBe('sans');
    expect(TextLook.faceOf('Helvetica', 32)).toBe('sans');
  });

  it('names a family the Font menu holds, or none for Helvetica', () => {
    for (const face of ['mono', 'serif'] as const) {
      const font = TextLook.font({ size: 10, face })!;
      expect(MarkFonts.of(font)).toBe(font);
    }
    expect(TextLook.font({ size: 10, face: 'sans' })).toBeUndefined();
  });
});

import { describe, expect, it } from 'vitest';
import {
  BoxFormat,
  PDF_TEXT_BOX_MIN_WIDTH_PT,
  PDF_TEXT_BOX_PLACE_MAX_PT,
  PDF_TEXT_FONT_NAME_MAX,
  PDF_TEXT_LINE_SPACING_MAX,
  PDF_TEXT_PARAGRAPH_SPACING_MAX,
  PDF_TEXT_SCALE_MAX,
  PDF_TEXT_SCALE_MIN,
  PDF_TEXT_SCRIPT_SIZE,
  PDF_TEXT_RUN_SIZE_MAX_PT,
  PDF_TEXT_SPACING_MAX,
  PDF_TEXT_SPACING_MIN,
  PDF_TEXT_SUBSCRIPT_EM,
  PDF_TEXT_SUPERSCRIPT_EM,
  RunFormat,
} from './text-format';

// editing-text.md "Formatting": each run holds the formats it changes, the box its own; a format put back to the
// fragment's own is no format; a format outside its limits is refused, as it comes from other people's browsers.

describe('RunFormat.parse', () => {
  it('reads every format within its limits', () => {
    const format = {
      size: 14,
      colour: '#1a2b3c',
      underline: true,
      strike: true,
      script: 'super',
      spacing: 50,
      scale: 120,
    };
    expect(RunFormat.parse(format)).toEqual(format);
  });

  it('reads nothing as no format', () => {
    expect(RunFormat.parse(undefined)).toBeUndefined();
    expect(RunFormat.parse({})).toBeUndefined();
  });

  it('refuses a format outside its limits, or malformed', () => {
    for (const value of [
      { size: 0 },
      { size: PDF_TEXT_RUN_SIZE_MAX_PT + 1 },
      { size: Number.NaN },
      { colour: 'red' },
      { colour: '#12345' },
      { underline: false },
      { underline: 'yes' },
      { script: 'middle' },
      { spacing: PDF_TEXT_SPACING_MIN - 1 },
      { spacing: PDF_TEXT_SPACING_MAX + 1 },
      { scale: PDF_TEXT_SCALE_MIN - 1 },
      { scale: PDF_TEXT_SCALE_MAX + 1 },
      { weight: 700 },
      [],
      'bold',
    ])
      expect(RunFormat.parse(value), JSON.stringify(value)).toBeNull();
  });
});

describe('RunFormat.patch', () => {
  it('sets what the patch sets and clears what it clears', () => {
    expect(RunFormat.patch({ size: 10, underline: true }, { size: 12, underline: null })).toEqual({
      size: 12,
    });
  });

  it('keeps no format a fragment has of its own: no spacing, a scale of 100, no line', () => {
    expect(RunFormat.patch({ spacing: 40 }, { spacing: 0 })).toBeUndefined();
    expect(RunFormat.patch(undefined, { scale: 100 })).toBeUndefined();
    expect(RunFormat.patch(undefined, { underline: false })).toBeUndefined();
  });

  it('writes the colour in lower case', () => {
    expect(RunFormat.patch(undefined, { colour: '#AABBCC' })).toEqual({ colour: '#aabbcc' });
  });

  it('clamps a size, a spacing and a scale into their limits', () => {
    expect(RunFormat.patch(undefined, { size: 1000, spacing: 5000, scale: 1 })).toEqual({
      size: PDF_TEXT_RUN_SIZE_MAX_PT,
      spacing: PDF_TEXT_SPACING_MAX,
      scale: PDF_TEXT_SCALE_MIN,
    });
  });
});

describe('RunFormat.same', () => {
  it('compares by value, no format and an empty one alike', () => {
    expect(RunFormat.same({ size: 9, underline: true }, { underline: true, size: 9 })).toBe(true);
    expect(RunFormat.same(undefined, undefined)).toBe(true);
    expect(RunFormat.same({ size: 9 }, undefined)).toBe(false);
  });
});

describe('RunFormat.setting', () => {
  it('sets a run from its fragment’s own size: the size, its script and its rise', () => {
    expect(RunFormat.setting(undefined, 10)).toEqual({ size: 10, rise: 0, scale: 1, spacing: 0 });
    expect(RunFormat.setting({ size: 20, script: 'super' }, 10)).toEqual({
      size: 20 * PDF_TEXT_SCRIPT_SIZE,
      rise: 20 * PDF_TEXT_SUPERSCRIPT_EM,
      scale: 1,
      spacing: 0,
    });
    expect(RunFormat.setting({ script: 'sub', scale: 50, spacing: 100 }, 10)).toEqual({
      size: 10 * PDF_TEXT_SCRIPT_SIZE,
      rise: -10 * PDF_TEXT_SUBSCRIPT_EM,
      scale: 0.5,
      // A thousandth of an em of the size the run is set at.
      spacing: (100 / 1000) * 10 * PDF_TEXT_SCRIPT_SIZE,
    });
  });
});

describe('BoxFormat', () => {
  it('reads a box format within its limits', () => {
    const format = { align: 'centre', lineSpacing: 1.5, before: 6, after: 12 };
    expect(BoxFormat.parse(format)).toEqual(format);
    expect(BoxFormat.parse(undefined)).toBeUndefined();
  });

  it('refuses one outside its limits', () => {
    for (const value of [
      { align: 'middle' },
      { lineSpacing: PDF_TEXT_LINE_SPACING_MAX + 1 },
      { before: -1 },
      { after: PDF_TEXT_PARAGRAPH_SPACING_MAX + 1 },
      { size: 3 },
    ])
      expect(BoxFormat.parse(value), JSON.stringify(value)).toBeNull();
  });

  // editing-text.md "Boxes as objects": a box's place is part of its format, each absent where it is the box's own.
  it('reads a box’s place: moved, its width and its turn', () => {
    const format = { moveX: -20, moveY: 4.5, width: 180, turn: 15 };
    expect(BoxFormat.parse(format)).toEqual(format);
    expect(BoxFormat.parse({ turn: 180 })).toEqual({ turn: 180 });
  });

  it('refuses a place outside its limits, and one that is the box’s own', () => {
    for (const value of [
      { moveX: PDF_TEXT_BOX_PLACE_MAX_PT + 1 },
      { moveY: -PDF_TEXT_BOX_PLACE_MAX_PT - 1 },
      { moveX: 0 },
      { width: PDF_TEXT_BOX_MIN_WIDTH_PT - 1 },
      { width: PDF_TEXT_BOX_PLACE_MAX_PT + 1 },
      { turn: 0 },
      { turn: -180 },
      { turn: 181 },
      { turn: Number.NaN },
      { moveX: '3' },
    ])
      expect(BoxFormat.parse(value), JSON.stringify(value)).toBeNull();
  });

  it('patches a place within its limits, its turn taken into a half turn either way', () => {
    expect(BoxFormat.patch(undefined, { width: 2, moveX: 99_999, turn: 270 })).toEqual({
      width: PDF_TEXT_BOX_MIN_WIDTH_PT,
      moveX: PDF_TEXT_BOX_PLACE_MAX_PT,
      turn: -90,
    });
    expect(BoxFormat.patch({ turn: 15, moveY: 3 }, { turn: 360, moveY: 0 })).toBeUndefined();
    expect(BoxFormat.patch(undefined, { turn: -180 })).toEqual({ turn: 180 });
  });

  it('patches, keeping no zero spacing', () => {
    expect(
      BoxFormat.patch({ align: 'right', before: 4 }, { align: null, before: 0 }),
    ).toBeUndefined();
    expect(BoxFormat.patch(undefined, { lineSpacing: 2 })).toEqual({ lineSpacing: 2 });
  });
});

// editing-text.md "Formatting" (Font) and "The Default font is kept with the box": a run's font and a box's fallback
// are served families of the document fonts' menu, spelt as the catalogue spells them; anything else is refused.
describe('a font in a format', () => {
  it('reads a run’s font and a box’s fallback, as the catalogue spells them', () => {
    expect(RunFormat.parse({ font: 'Lora' })).toEqual({ font: 'Lora' });
    expect(BoxFormat.parse({ fallback: 'Roboto' })).toEqual({ fallback: 'Roboto' });
    expect(RunFormat.patch(undefined, { font: 'lora' })).toEqual({ font: 'Lora' });
    expect(BoxFormat.patch({ align: 'left' }, { fallback: 'roboto' })).toEqual({
      align: 'left',
      fallback: 'Roboto',
    });
  });

  // A family of the page's own fonts is named as a notice names it: printable, and short.
  it('takes a page font’s name, and refuses no name, an unprintable one or a long one', () => {
    for (const font of ['Helvetica', 'Garamond Premier'])
      expect(RunFormat.parse({ font })).toEqual({ font });
    for (const font of [
      '',
      '   ',
      'Bad\u0000name',
      'Ŵide',
      'x'.repeat(PDF_TEXT_FONT_NAME_MAX + 1),
      7,
    ])
      expect(RunFormat.parse({ font })).toBeNull();
    expect(RunFormat.parse({ font: 'x'.repeat(PDF_TEXT_FONT_NAME_MAX) })).not.toBeNull();
  });

  it('holds a fallback only of a family LiveDoc serves', () => {
    expect(BoxFormat.parse({ fallback: 'Arial' })).toBeNull();
  });

  it('takes the font away with null, and holds no fallback of Arimo, the default family', () => {
    expect(RunFormat.patch({ font: 'Lora', size: 9 }, { font: null })).toEqual({ size: 9 });
    expect(BoxFormat.patch(undefined, { fallback: 'Arimo' })).toBeUndefined();
    expect(BoxFormat.parse({ fallback: 'Arimo' })).toBeNull();
  });
});

// editing-text.md "Formatting" (Bold and italic): a run holds the weight and slant it is set to, regular as bold, as
// a fragment bold of its own is made regular; set back to its own, the app takes the format away with null.
describe('a weight and a slant in a format', () => {
  it('reads bold and italic, either way', () => {
    expect(RunFormat.parse({ bold: true, italic: false })).toEqual({ bold: true, italic: false });
  });

  it('refuses one that is no yes or no', () => {
    expect(RunFormat.parse({ bold: 700 })).toBeNull();
    expect(RunFormat.parse({ italic: 'yes' })).toBeNull();
  });

  it('keeps regular as a format, and takes it away with null', () => {
    expect(RunFormat.patch(undefined, { bold: false })).toEqual({ bold: false });
    expect(RunFormat.patch({ bold: true, italic: true }, { bold: null })).toEqual({ italic: true });
  });
});

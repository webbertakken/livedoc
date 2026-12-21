// A field of the file's Look as read (docs/specs/035-pdf-documents/building-fields.md "A field of the file": Look).
import { describe, expect, it } from 'vitest';
import { BUILT_FIELD_LOOK } from './built-field-look';
import { FileFieldLooks } from './file-field-look';

describe('FileFieldLooks.read', () => {
  it('reads the border, fill and rotation from MK, the width and style from BS, the words from DA', () => {
    expect(
      FileFieldLooks.read({
        bc: [1, 0, 0],
        bg: [0, 0, 1],
        r: 90,
        width: 2,
        style: 'D',
        da: '/TiBo 14 Tf 0 0.5 0 rg',
        baseFont: 'Times-Bold',
      }),
    ).toEqual({
      look: {
        border: '#ff0000',
        lineWidth: 2,
        borderStyle: 'dashed',
        fill: '#0000ff',
        font: 'Times-Bold',
        fontSize: 14,
        textColour: '#008000',
        rotation: 90,
      },
      theFiles: {},
    });
  });

  it('shows a grey or CMYK colour as the RGB it draws, an empty one as None, a width of 0 as no border', () => {
    // "A grey or CMYK colour shows as the RGB colour it draws; an empty BC or BG is None; a width of 0 is a border of
    // None."
    const { look } = FileFieldLooks.read({
      bc: [0.5],
      bg: [0, 0, 0, 1],
      width: 1,
      da: '/Helv 0 Tf 0.2 g',
    });
    expect(look).toMatchObject({ border: '#808080', fill: '#000000', textColour: '#333333' });
    expect(FileFieldLooks.read({ bc: [], bg: [] }).look).toMatchObject({
      border: 'none',
      fill: 'none',
    });
    expect(FileFieldLooks.read({ bc: [0, 0, 0], width: 0 }).look.border).toBe('none');
    expect(FileFieldLooks.read({ da: '/Helv 9 Tf 0 0 0 1 k' }).look.textColour).toBe('#000000');
  });

  it('reads a field with no look keys as no border, no fill, Helvetica auto black, upright', () => {
    // A border shows only where BC is (ISO 32000-2, 12.5.6.19).
    expect(FileFieldLooks.read({}).look).toEqual({
      ...BUILT_FIELD_LOOK,
      border: 'none',
      fontSize: 0,
    });
  });

  it('takes Arial as Helvetica, and keeps a font, size or width the panel does not offer as the file has it', () => {
    // "A font, a size or a line width the panel does not offer shows as one more choice ... (the file's)".
    expect(
      FileFieldLooks.read({ da: '/Arial 12 Tf 0 g', baseFont: 'Arial-BoldMT' }).look.font,
    ).toBe('Helvetica-Bold');
    expect(
      FileFieldLooks.read({
        da: '/F1 10.5 Tf 0 g',
        baseFont: 'ABCDEF+Calibri',
        bc: [0],
        width: 0.5,
      }),
    ).toMatchObject({
      look: { font: 'Helvetica', fontSize: 10, lineWidth: 1 },
      theFiles: { font: 'Calibri', fontSize: '10.5 pt', lineWidth: '0.5 pt' },
    });
  });

  it('reads the standard resource names where the form holds no base name, and the five styles', () => {
    expect(FileFieldLooks.read({ da: '/CoOb 8 Tf' }).look.font).toBe('Courier-Oblique');
    expect(FileFieldLooks.read({ da: '/TiRo 8 Tf' }).look.font).toBe('Times-Roman');
    for (const [style, named] of [
      ['S', 'solid'],
      ['D', 'dashed'],
      ['B', 'bevelled'],
      ['I', 'inset'],
      ['U', 'underline'],
    ] as const)
      expect(FileFieldLooks.read({ bc: [0], style }).look.borderStyle).toBe(named);
  });

  it('reads each family and style by its base name, and a style or size not the standard’s as none', () => {
    const face = (baseFont: string) => FileFieldLooks.read({ da: '/F1 9 Tf', baseFont }).look.font;
    expect(face('Courier')).toBe('Courier');
    expect(face('Times-Italic')).toBe('Times-Italic');
    expect(face('TimesNewRomanPS-BoldItalicMT')).toBe('Times-BoldItalic');
    expect(face('Helvetica-Oblique')).toBe('Helvetica-Oblique');
    expect(face('ArialMT')).toBe('Helvetica');
    expect(FileFieldLooks.read({ bc: [0], style: 'X' }).look.borderStyle).toBe('solid');
    expect(FileFieldLooks.read({ da: '/Helv -2 Tf' }).look.fontSize).toBe(0);
    // A colour of two parts is none; a part past 1 is 1.
    expect(FileFieldLooks.read({ bg: [0, 1] }).look.fill).toBe('none');
    expect(FileFieldLooks.read({ bg: [2, 0, 0] }).look.fill).toBe('#ff0000');
  });

  it('reads a rotation not a quarter turn, and a malformed DA, as none', () => {
    expect(FileFieldLooks.read({ r: 45, da: 'nonsense' }).look).toMatchObject({
      rotation: 0,
      font: 'Helvetica',
      fontSize: 0,
      textColour: '#000000',
    });
  });
});

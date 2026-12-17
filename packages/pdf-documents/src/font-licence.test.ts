import { describe, expect, it } from 'vitest';
import { fontEditable } from './font-licence';

// editing-text.md "Missing glyphs": a font whose licence flags forbid editing is never written with. The flags are the
// fsType of its program's OS/2 table: Restricted, Preview and Print or Bitmap only forbid it, unless Editable is set.

const u16 = (value: number) => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number) => [...u16(value >>> 16), ...u16(value & 0xffff)];
const ascii = (text: string) => [...text].map((character) => character.charCodeAt(0));

/** An sfnt holding one OS/2 table whose fsType is `flags`, or none where flags is null. */
function sfnt(flags: number | null, version = 0x00010000): Uint8Array {
  if (flags === null) return new Uint8Array([...u32(version), ...u16(0), 0, 0, 0, 0, 0, 0]);
  const os2 = [...u16(4), ...u16(500), ...u16(400), ...u16(5), ...u16(flags)];
  return new Uint8Array([
    ...u32(version),
    ...u16(1),
    ...u16(16),
    ...u16(0),
    ...u16(0),
    ...ascii('OS/2'),
    ...u32(0),
    ...u32(28),
    ...u32(os2.length),
    ...os2,
  ]);
}

describe('a font’s licence flags', () => {
  it.each([
    ['Installable', 0x0000],
    ['Editable', 0x0008],
    ['Editable with Preview and Print beside it', 0x000c],
    ['No subsetting alone', 0x0100],
  ])('allow editing where they say %s', (_, flags) => {
    expect(fontEditable(sfnt(flags))).toBe(true);
  });

  it.each([
    ['Restricted', 0x0002],
    ['Preview and Print', 0x0004],
    ['Bitmap only', 0x0200],
    ['Bitmap only, Editable', 0x0208],
  ])('forbid editing where they say %s', (_, flags) => {
    expect(fontEditable(sfnt(flags))).toBe(false);
  });

  it('reads an OpenType font with CFF outlines alike', () => {
    expect(fontEditable(sfnt(0x0002, 0x4f54544f))).toBe(false);
  });

  it('allows a program with no OS/2 table, one it cannot read, or one cut short', () => {
    expect(fontEditable(sfnt(null))).toBe(true);
    expect(fontEditable(new Uint8Array(ascii('%!PS-AdobeFont-1.0')))).toBe(true);
    expect(fontEditable(sfnt(0x0002).slice(0, 34))).toBe(true);
  });
});

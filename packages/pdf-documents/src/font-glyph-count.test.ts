import { describe, expect, it } from 'vitest';
import { fontGlyphCount } from './font-glyph-count';

// editing-text.md "Formatting" (Font): each of the file's fonts says how many glyphs it holds, read from its embedded
// program: TrueType and OpenType, CFF, Type 1.

const u16 = (value: number) => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number) => [...u16(value >>> 16), ...u16(value & 0xffff)];
const ascii = (text: string) => [...text].map((character) => character.charCodeAt(0));

/** An sfnt holding one table, `maxp`, its glyph count `glyphs`. */
// `base` is where the font starts in its file: a collection's table offsets count from the file's start.
function sfnt(version: number[], glyphs: number, base = 0): Uint8Array {
  const maxp = [...u32(0x00005000), ...u16(glyphs)];
  return new Uint8Array([
    ...version,
    ...u16(1),
    ...u16(16),
    ...u16(0),
    ...u16(0),
    ...ascii('maxp'),
    ...u32(0),
    ...u32(base + 28),
    ...u32(maxp.length),
    ...maxp,
  ]);
}

/** A CFF INDEX of one-byte offsets. */
function index(items: number[][]): number[] {
  if (items.length === 0) return u16(0);
  const offsets = [1];
  for (const item of items) offsets.push(offsets.at(-1)! + item.length);
  return [...u16(items.length), 1, ...offsets, ...items.flat()];
}

/** A bare CFF font whose Top DICT names its CharStrings INDEX, which holds `glyphs` charstrings. */
function cff(glyphs: number): Uint8Array {
  const header = [1, 0, 4, 1];
  const names = index([ascii('Font')]);
  // A real operand (1) and a FontBBox (operator 5) read past, then the CharStrings offset as a 2-byte operand.
  const before = [30, 0x1f, 139, 139, 139, 139, 5];
  const topLength = before.length + 4;
  const strings = index([]);
  const subrs = index([]);
  const at =
    header.length +
    names.length +
    index([Array<number>(topLength).fill(0)]).length +
    strings.length +
    subrs.length;
  const tops = index([[...before, 28, ...u16(at), 17]]);
  return new Uint8Array([
    ...header,
    ...names,
    ...tops,
    ...strings,
    ...subrs,
    ...index(Array.from({ length: glyphs }, () => [14])),
  ]);
}

/** Type 1's eexec encryption, with its four lead bytes. */
function eexec(plain: string): number[] {
  let r = 55665;
  return [0, 0, 0, 0, ...ascii(plain)].map((byte) => {
    const cipher = byte ^ (r >> 8);
    r = ((cipher + r) * 52845 + 22719) & 0xffff;
    return cipher;
  });
}

const type1Private =
  '/Private 8 dict dup begin end\n2 index /CharStrings 42 dict dup begin\n/a 3 RD xxx ND\nend';

/** A TrueType font of `outlines` glyph lengths in `glyf`, short `loca` offsets: an empty glyph has none. */
function trueType(outlines: number[]): Uint8Array {
  const head = Array<number>(54).fill(0);
  const maxp = [...u32(0x00010000), ...u16(outlines.length)];
  const loca: number[] = [];
  let at = 0;
  for (const length of [...outlines, 0]) {
    loca.push(...u16(at / 2));
    at += length;
  }
  loca.splice(-2, 2, ...u16(outlines.reduce((sum, length) => sum + length, 0) / 2));
  const tables: [string, number[]][] = [
    ['head', head],
    ['loca', loca],
    ['maxp', maxp],
  ];
  let offset = 12 + tables.length * 16;
  const records: number[] = [];
  for (const [tag, bytes] of tables) {
    records.push(...ascii(tag), ...u32(0), ...u32(offset), ...u32(bytes.length));
    offset += bytes.length;
  }
  return new Uint8Array([
    ...u32(0x00010000),
    ...u16(tables.length),
    ...u16(0),
    ...u16(0),
    ...u16(0),
    ...records,
    ...tables.flatMap(([, bytes]) => bytes),
  ]);
}

describe('a font program’s glyph count', () => {
  it('counts a TrueType font’s glyphs with an outline: a subset keeping glyph ids leaves the rest empty', () => {
    expect(fontGlyphCount(trueType([4, 0, 0, 8, 0, 2]))).toBe(3);
  });

  it('counts the charstrings of an OpenType font’s CFF table', () => {
    const table = cff(9);
    const font = new Uint8Array([
      ...ascii('OTTO'),
      ...u16(1),
      ...u16(16),
      ...u16(0),
      ...u16(0),
      ...ascii('CFF '),
      ...u32(0),
      ...u32(28),
      ...u32(table.length),
      ...table,
    ]);
    expect(fontGlyphCount(font)).toBe(9);
  });

  it('reads maxp of a TrueType, an OpenType and a collection’s first font', () => {
    expect(fontGlyphCount(sfnt(u32(0x00010000), 38))).toBe(38);
    expect(fontGlyphCount(sfnt(ascii('OTTO'), 2))).toBe(2);
    expect(fontGlyphCount(sfnt(ascii('true'), 7))).toBe(7);
    const font = sfnt(u32(0x00010000), 5, 16);
    const collection = new Uint8Array([
      ...ascii('ttcf'),
      ...u32(0x00010000),
      ...u32(1),
      ...u32(16),
      ...font,
    ]);
    expect(fontGlyphCount(collection)).toBe(5);
  });

  it('counts a bare CFF font’s charstrings', () => {
    expect(fontGlyphCount(cff(12))).toBe(12);
  });

  it('reads a Type 1 font’s CharStrings, its private part encrypted in binary or in hex', () => {
    const clear = ascii('%!PS-AdobeFont-1.0: Test\ncurrentfile eexec\r\n');
    expect(fontGlyphCount(new Uint8Array([...clear, ...eexec(type1Private)]))).toBe(42);
    const hex = eexec(type1Private)
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
    expect(fontGlyphCount(new Uint8Array([...clear, ...ascii(hex)]))).toBe(42);
  });

  it('says nothing of a program it cannot read, nor of one cut short', () => {
    expect(fontGlyphCount(new Uint8Array())).toBeNull();
    expect(fontGlyphCount(new Uint8Array(ascii('not a font at all')))).toBeNull();
    expect(fontGlyphCount(sfnt(u32(0x00010000), 38).subarray(0, 30))).toBeNull();
    expect(fontGlyphCount(cff(3).subarray(0, 20))).toBeNull();
    expect(
      fontGlyphCount(new Uint8Array(ascii('%!PS-AdobeFont-1.0\ncurrentfile eexec\n'))),
    ).toBeNull();
  });
});

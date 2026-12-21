// How many glyphs a font a file embeds holds (docs/specs/035-pdf-documents/editing-text.md "Formatting": Font), read
// from its program: a TrueType font's glyphs with an outline (a subset that keeps glyph ids leaves the rest empty), an
// OpenType font's or a bare CFF font's CharStrings INDEX, an sfnt's `maxp` where neither is there, or a Type 1 font's
// CharStrings dictionary in its encrypted part. Pure, and bounded by the bytes: a program it cannot read, or one cut
// short, says nothing.

export const SFNT_VERSIONS = new Set([0x00010000, 0x4f54544f /* OTTO */, 0x74727565 /* true */]);
const COLLECTION = 0x74746366; // ttcf
const MAXP = 0x6d617870; // maxp
const HEAD = 0x68656164; // head
const LOCA = 0x6c6f6361; // loca
const CFF = 0x43464620; // 'CFF '
// Where head keeps indexToLocFormat: 1 where loca's offsets are long.
const HEAD_LOCA_FORMAT = 50;
const TABLE_RECORD = 16;
const TABLES_AT = 12;
// A CFF Top DICT's CharStrings operator, its escape byte, and the bytes that start a real operand.
const CFF_CHARSTRINGS = 17;
const CFF_ESCAPE = 12;
const CFF_REAL = 30;
// Type 1's eexec key and constants (Adobe Type 1 Font Format, 7.2), and the lead bytes its cipher starts with.
const EEXEC_KEY = 55665;
const EEXEC_C1 = 52845;
const EEXEC_C2 = 22719;
const EEXEC_LEAD = 4;
const CHARSTRINGS = /\/CharStrings\s+(\d+)/;

export type Reader = { readonly bytes: Uint8Array; readonly view: DataView };

export const readerOf = (bytes: Uint8Array): Reader => ({
  bytes,
  view: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
});

export const u16 = ({ view }: Reader, at: number): number | null =>
  at >= 0 && at + 2 <= view.byteLength ? view.getUint16(at) : null;
const u32 = ({ view }: Reader, at: number): number | null =>
  at >= 0 && at + 4 <= view.byteLength ? view.getUint32(at) : null;

/** An sfnt's tables from the font starting at `start`: each one's offset and length, by tag. */
export function sfntTables(
  reader: Reader,
  start: number,
): Map<number, { at: number; length: number }> {
  const found = new Map<number, { at: number; length: number }>();
  const tables = u16(reader, start + 4) ?? 0;
  for (let table = 0; table < tables; table += 1) {
    const record = start + TABLES_AT + table * TABLE_RECORD;
    const tag = u32(reader, record);
    const at = u32(reader, record + 8);
    const length = u32(reader, record + 12);
    if (tag === null || at === null || length === null) break;
    if (at + length <= reader.bytes.length) found.set(tag, { at, length });
  }
  return found;
}

/** An sfnt's glyph count, from the font starting at `start`. */
function sfntGlyphs(reader: Reader, start: number): number | null {
  if (!SFNT_VERSIONS.has(u32(reader, start) ?? 0)) return null;
  const tables = sfntTables(reader, start);
  const maxp = tables.get(MAXP);
  const count = maxp ? u16(reader, maxp.at + 4) : null;
  const cff = tables.get(CFF);
  if (cff) return cffGlyphs(readerOf(reader.bytes.subarray(cff.at, cff.at + cff.length)));
  const head = tables.get(HEAD);
  const loca = tables.get(LOCA);
  if (count === null || !head || !loca) return count;
  const long = u16(reader, head.at + HEAD_LOCA_FORMAT) === 1;
  const offsetOf = (glyph: number) =>
    long ? u32(reader, loca.at + glyph * 4) : (u16(reader, loca.at + glyph * 2) ?? -1) * 2;
  if ((long ? 4 : 2) * (count + 1) > loca.length) return null;
  let outlined = 0;
  for (let glyph = 0; glyph < count; glyph += 1)
    if ((offsetOf(glyph + 1) ?? 0) > (offsetOf(glyph) ?? 0)) outlined += 1;
  return outlined;
}

type CffIndex = {
  readonly count: number;
  /** Where the INDEX's data ends: the next structure starts there. */
  readonly end: number;
  /** Where item `item`'s data runs, `to` exclusive. */
  readonly item: (item: number) => { from: number; to: number };
};

/** A CFF INDEX at `at`; null where its offsets run past the bytes. */
function cffIndex(reader: Reader, at: number): CffIndex | null {
  const count = u16(reader, at);
  if (count === null) return null;
  if (count === 0) return { count, end: at + 2, item: () => ({ from: at + 2, to: at + 2 }) };
  const size = reader.bytes[at + 2];
  if (size === undefined || size < 1 || size > 4) return null;
  const offsets: number[] = [];
  for (let item = 0; item <= count; item += 1) {
    let value = 0;
    for (let byte = 0; byte < size; byte += 1) {
      const read = reader.bytes[at + 3 + item * size + byte];
      if (read === undefined) return null;
      value = value * 256 + read;
    }
    offsets.push(value);
  }
  // Offsets count from 1, from the byte before the data.
  const data = at + 3 + (count + 1) * size - 1;
  const end = data + offsets[count]!;
  if (end > reader.bytes.length) return null;
  return {
    count,
    end,
    item: (item) => ({ from: data + offsets[item]!, to: data + offsets[item + 1]! }),
  };
}

/** The operand a CFF DICT's operator `wanted` takes last, read from the DICT between `from` and `to`. */
function cffOperand(reader: Reader, from: number, to: number, wanted: number): number | null {
  const { bytes } = reader;
  let last: number | null = null;
  let at = from;
  while (at < to) {
    const b0 = bytes[at]!;
    if (b0 === CFF_ESCAPE) {
      at += 2;
      last = null;
    } else if (b0 <= 21) {
      if (b0 === wanted) return last;
      at += 1;
      last = null;
    } else if (b0 === 28) {
      last = u16(reader, at + 1);
      at += 3;
    } else if (b0 === 29) {
      last = u32(reader, at + 1);
      at += 5;
    } else if (b0 === CFF_REAL) {
      at += 1;
      while (at < to && (bytes[at]! & 0x0f) !== 0x0f && bytes[at]! >> 4 !== 0x0f) at += 1;
      at += 1;
      last = null;
    } else if (b0 >= 32 && b0 <= 246) {
      last = b0 - 139;
      at += 1;
    } else if (b0 >= 247 && b0 <= 250) {
      last = (b0 - 247) * 256 + (bytes[at + 1] ?? 0) + 108;
      at += 2;
    } else if (b0 >= 251 && b0 <= 254) {
      last = -(b0 - 251) * 256 - (bytes[at + 1] ?? 0) - 108;
      at += 2;
    } else return null;
  }
  return null;
}

/** A bare CFF font's glyph count: its first Top DICT's CharStrings INDEX's count. */
function cffGlyphs(reader: Reader): number | null {
  const header = reader.bytes[0] === 1 ? reader.bytes[2] : undefined;
  if (header === undefined) return null;
  const names = cffIndex(reader, header);
  const tops = names && cffIndex(reader, names.end);
  if (!tops || tops.count === 0) return null;
  const { from, to } = tops.item(0);
  const offset = cffOperand(reader, from, to, CFF_CHARSTRINGS);
  return offset === null || offset < 0 ? null : (cffIndex(reader, offset)?.count ?? null);
}

const isHex = (byte: number) =>
  (byte >= 0x30 && byte <= 0x39) ||
  (byte >= 0x41 && byte <= 0x46) ||
  (byte >= 0x61 && byte <= 0x66);
const isSpace = (byte: number) => byte === 0x20 || byte === 0x0a || byte === 0x0d || byte === 0x09;

/** A Type 1 font's glyph count: its CharStrings dictionary's size, read from its eexec-encrypted part. */
function type1Glyphs(bytes: Uint8Array): number | null {
  const marker = new TextDecoder('latin1').decode(
    bytes.subarray(0, Math.min(bytes.length, 1 << 16)),
  );
  const at = marker.indexOf('eexec');
  if (at < 0) return null;
  let start = at + 'eexec'.length;
  while (start < bytes.length && isSpace(bytes[start]!)) start += 1;
  let cipher = bytes.subarray(start);
  if (cipher.length >= EEXEC_LEAD && cipher.subarray(0, EEXEC_LEAD).every(isHex)) {
    const digits = [...cipher].filter(isHex);
    cipher = new Uint8Array(digits.length >> 1);
    for (let byte = 0; byte < cipher.length; byte += 1)
      cipher[byte] = parseInt(String.fromCharCode(digits[byte * 2]!, digits[byte * 2 + 1]!), 16);
  }
  if (cipher.length <= EEXEC_LEAD) return null;
  const plain = new Uint8Array(cipher.length);
  let r = EEXEC_KEY;
  for (let byte = 0; byte < cipher.length; byte += 1) {
    const value = cipher[byte]!;
    plain[byte] = value ^ (r >> 8);
    r = ((value + r) * EEXEC_C1 + EEXEC_C2) & 0xffff;
  }
  const found = CHARSTRINGS.exec(new TextDecoder('latin1').decode(plain.subarray(EEXEC_LEAD)));
  return found ? Number(found[1]) : null;
}

/** How many glyphs a font program holds, or null where it is none LiveDoc reads, or cut short. */
export function fontGlyphCount(bytes: Uint8Array): number | null {
  const reader = readerOf(bytes);
  const tag = u32(reader, 0);
  if (tag === null) return null;
  if (tag === COLLECTION) {
    const first = u32(reader, 12);
    return first === null ? null : sfntGlyphs(reader, first);
  }
  if (SFNT_VERSIONS.has(tag)) return sfntGlyphs(reader, 0);
  return cffGlyphs(reader) ?? type1Glyphs(bytes);
}

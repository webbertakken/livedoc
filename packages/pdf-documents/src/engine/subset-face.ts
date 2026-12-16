// A mark face cut to the glyphs a bake's marks use (docs/specs/035-pdf-documents/marks.md "In the file": a subset of
// only the glyphs its marks use, glyph ids kept). Every other glyph is left empty, so a glyph keeps its id and the
// content's codes need no map; what a PDF never reads of a TrueType face (its character map, its layout tables) is
// dropped. Pure.
import { Sfnt, type SfntTables } from './sfnt';

/** The tables a PDF's TrueType font program keeps: the outlines, their metrics, the face's names and hinting. */
const KEPT = new Set([
  'head',
  'hhea',
  'maxp',
  'hmtx',
  'OS/2',
  'name',
  'cvt ',
  'fpgm',
  'prep',
  'gasp',
]);

// A composite glyph's component flags (the OpenType `glyf` table).
const ARGS_ARE_WORDS = 0x0001;
const HAS_SCALE = 0x0008;
const MORE_COMPONENTS = 0x0020;
const HAS_X_AND_Y_SCALE = 0x0040;
const HAS_TWO_BY_TWO = 0x0080;

/** Where each glyph's outline starts in `glyf`, and where the last ends. */
function locations(tables: SfntTables): number[] {
  const loca = tables.get('loca')!;
  const data = new DataView(loca.buffer, loca.byteOffset, loca.byteLength);
  const long =
    new DataView(tables.get('head')!.buffer, tables.get('head')!.byteOffset).getInt16(50) === 1;
  return Array.from({ length: Sfnt.glyphCount(tables) + 1 }, (_, glyph) =>
    long ? data.getUint32(glyph * 4) : data.getUint16(glyph * 2) * 2,
  );
}

/** The glyphs a composite glyph is built of. */
function componentsOf(outline: Uint8Array): number[] {
  const data = new DataView(outline.buffer, outline.byteOffset, outline.byteLength);
  if (outline.length === 0 || data.getInt16(0) >= 0) return [];
  const components: number[] = [];
  let at = 10;
  for (;;) {
    const flags = data.getUint16(at);
    components.push(data.getUint16(at + 2));
    at += 4 + (flags & ARGS_ARE_WORDS ? 4 : 2);
    if (flags & HAS_SCALE) at += 2;
    else if (flags & HAS_X_AND_Y_SCALE) at += 4;
    else if (flags & HAS_TWO_BY_TWO) at += 8;
    if (!(flags & MORE_COMPONENTS)) return components;
  }
}

/**
 * A `cmap` of one Unicode subtable (platform 3, encoding 1, format 4) mapping each character of the Basic Multilingual
 * Plane given to its glyph: a segment a run of characters whose glyphs follow one another.
 */
export function unicodeCMap(characters: ReadonlyMap<number, number>): Uint8Array<ArrayBuffer> {
  const codes = [...characters.keys()].filter((code) => code < 0xffff).sort((a, b) => a - b);
  const segments: { start: number; end: number; delta: number }[] = [];
  for (const code of codes) {
    const glyph = characters.get(code)!;
    const last = segments.at(-1);
    if (last && last.end === code - 1 && ((code + last.delta) & 0xffff) === glyph) last.end = code;
    else segments.push({ start: code, end: code, delta: (glyph - code) & 0xffff });
  }
  // The table ends with the segment of 0xFFFF, mapped to .notdef.
  segments.push({ start: 0xffff, end: 0xffff, delta: 1 });
  const count = segments.length;
  const power = 2 ** Math.floor(Math.log2(count));
  const length = 16 + count * 8;
  const bytes = new Uint8Array(12 + length);
  const data = new DataView(bytes.buffer);
  data.setUint16(2, 1);
  data.setUint16(4, 3);
  data.setUint16(6, 1);
  data.setUint32(8, 12);
  const at = 12;
  data.setUint16(at, 4);
  data.setUint16(at + 2, length);
  data.setUint16(at + 6, count * 2);
  data.setUint16(at + 8, power * 2);
  data.setUint16(at + 10, Math.log2(power));
  data.setUint16(at + 12, count * 2 - power * 2);
  segments.forEach(({ start, end, delta }, n) => {
    data.setUint16(at + 14 + n * 2, end);
    data.setUint16(at + 16 + count * 2 + n * 2, start);
    data.setUint16(at + 16 + count * 4 + n * 2, delta);
  });
  return bytes;
}

/**
 * The face as a TrueType font holding only `glyphs` (and `.notdef`, and what they are built of), each at its id; with
 * `characters`, a character map of them too, for a reader that maps characters to glyphs itself.
 */
export function subsetFace(
  tables: SfntTables,
  glyphs: Iterable<number>,
  characters?: ReadonlyMap<number, number>,
): Uint8Array<ArrayBuffer> {
  const glyf = tables.get('glyf')!;
  const starts = locations(tables);
  const count = starts.length - 1;
  const outline = (glyph: number) => glyf.subarray(starts[glyph], starts[glyph + 1]);
  const kept = new Set<number>();
  const pending = [0, ...glyphs].filter((glyph) => glyph >= 0 && glyph < count);
  while (pending.length > 0) {
    const glyph = pending.pop()!;
    if (kept.has(glyph)) continue;
    kept.add(glyph);
    pending.push(...componentsOf(outline(glyph)));
  }
  const padded = (length: number) => (length + 3) & ~3;
  const size = [...kept].reduce((sum, glyph) => sum + padded(outline(glyph).length), 0);
  const cut = new Uint8Array(size);
  const loca = new Uint8Array((count + 1) * 4);
  const where = new DataView(loca.buffer);
  let offset = 0;
  for (let glyph = 0; glyph < count; glyph += 1) {
    where.setUint32(glyph * 4, offset);
    if (!kept.has(glyph)) continue;
    cut.set(outline(glyph), offset);
    offset += padded(outline(glyph).length);
  }
  where.setUint32(count * 4, offset);
  const head = tables.get('head')!.slice();
  // The cut glyphs are located by four-byte offsets.
  new DataView(head.buffer).setInt16(50, 1);
  // A version 3 `post` names no glyph: a PDF reads glyphs by id.
  const post = tables.get('post')!.slice(0, 32);
  new DataView(post.buffer).setUint32(0, 0x00030000);
  const out = new Map([...tables].filter(([tag]) => KEPT.has(tag)));
  out.set('head', head);
  out.set('post', post);
  out.set('glyf', cut);
  out.set('loca', loca);
  if (characters) out.set('cmap', unicodeCMap(characters));
  return Sfnt.build(out);
}

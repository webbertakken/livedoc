// A WOFF2 file's transformed outlines (WOFF2 §5.1) written back as the `glyf` and `loca` tables a TrueType font
// holds. The transform splits the glyphs into streams by kind (contours, points, flags, coordinates, composites, boxes,
// instructions); each glyph is read across them in turn. The overlap bitmap that may follow is a hint to a rasteriser,
// and is left out. Pure.

/** The transformed table's header: two shorts, the glyph count, the `loca` format, then each stream's size. */
const HEADER_BYTES = 36;
const STREAMS = 7;

const ON_CURVE = 0x01;
const X_SHORT = 0x02;
const Y_SHORT = 0x04;
const REPEAT = 0x08;
/** With the short bit, the coordinate's sign; without it, the coordinate is the last one again. */
const X_SAME = 0x10;
const Y_SAME = 0x20;

const ARGUMENTS_ARE_WORDS = 0x0001;
const HAS_SCALE = 0x0008;
const MORE_COMPONENTS = 0x0020;
const HAS_X_AND_Y_SCALE = 0x0040;
const HAS_TWO_BY_TWO = 0x0080;
const HAS_INSTRUCTIONS = 0x0100;

/** The file is not a WOFF2 file LiveDoc reads: a failure with a name of its own, since only a failure's name is logged. */
export class NotWoff2 extends Error {
  override readonly name = 'NotWoff2';
}

/** One stream, read from its start to its end. */
class Stream {
  private readonly bytes: Uint8Array;
  private at = 0;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  take(length: number): Uint8Array {
    if (this.at + length > this.bytes.length)
      throw new NotWoff2('the transformed outlines are cut short');
    this.at += length;
    return this.bytes.subarray(this.at - length, this.at);
  }

  byte(): number {
    return this.take(1)[0]!;
  }

  word(): number {
    const [high, low] = this.take(2);
    return (high! << 8) | low!;
  }

  /** A 255UInt16: a byte, or a marker and what it adds (WOFF2 §5.1). */
  short(): number {
    const code = this.byte();
    if (code === 253) return this.word();
    if (code === 254) return this.byte() + 506;
    if (code === 255) return this.byte() + 253;
    return code;
  }
}

type Point = { readonly dx: number; readonly dy: number; readonly onCurve: boolean };

/** A point's move from the one before: its flag says how many bytes hold it and how (WOFF2 §5.2, triplets). */
function point(flag: number, glyphs: Stream): Point {
  const code = flag & 0x7f;
  const sign = (bit: number, value: number) => ((code >> bit) & 1 ? value : -value);
  let dx = 0;
  let dy = 0;
  if (code < 10) dy = sign(0, ((code & 14) << 7) + glyphs.byte());
  else if (code < 20) dx = sign(0, (((code - 10) & 14) << 7) + glyphs.byte());
  else if (code < 84) {
    const base = code - 20;
    const next = glyphs.byte();
    dx = sign(0, 1 + (base & 0x30) + (next >> 4));
    dy = sign(1, 1 + ((base & 0x0c) << 2) + (next & 0x0f));
  } else if (code < 120) {
    const base = code - 84;
    dx = sign(0, 1 + (Math.floor(base / 12) << 8) + glyphs.byte());
    dy = sign(1, 1 + (((base % 12) >> 2) << 8) + glyphs.byte());
  } else if (code < 124) {
    const [first, middle, last] = glyphs.take(3);
    dx = sign(0, (first! << 4) + (middle! >> 4));
    dy = sign(1, ((middle! & 0x0f) << 8) + last!);
  } else {
    dx = sign(0, glyphs.word());
    dy = sign(1, glyphs.word());
  }
  return { dx, dy, onCurve: flag < 0x80 };
}

/** Bytes written one after another, big-endian. */
class Glyph {
  readonly bytes: number[] = [];

  word(value: number): void {
    this.bytes.push((value >> 8) & 0xff, value & 0xff);
  }

  add(bytes: Uint8Array): void {
    for (const byte of bytes) this.bytes.push(byte);
  }
}

/** A simple glyph's flags and coordinates, each move packed as short as it fits and like flags run together. */
function writePoints(glyph: Glyph, points: readonly Point[]): void {
  const flags = points.map(({ dx, dy, onCurve }) => {
    let flag = onCurve ? ON_CURVE : 0;
    if (dx === 0) flag |= X_SAME;
    else if (Math.abs(dx) < 256) flag |= X_SHORT | (dx > 0 ? X_SAME : 0);
    if (dy === 0) flag |= Y_SAME;
    else if (Math.abs(dy) < 256) flag |= Y_SHORT | (dy > 0 ? Y_SAME : 0);
    return flag;
  });
  for (let at = 0; at < flags.length;) {
    const flag = flags[at]!;
    let repeats = 0;
    while (repeats < 255 && flags[at + repeats + 1] === flag) repeats += 1;
    if (repeats > 0) glyph.bytes.push(flag | REPEAT, repeats);
    else glyph.bytes.push(flag);
    at += repeats + 1;
  }
  const coordinates = (values: readonly number[]) => {
    for (const value of values) {
      if (value === 0) continue;
      if (Math.abs(value) < 256) glyph.bytes.push(Math.abs(value));
      else glyph.word(value);
    }
  };
  coordinates(points.map((p) => p.dx));
  coordinates(points.map((p) => p.dy));
}

/** The box round a simple glyph's points, for a glyph the transform stored none for. */
function boxOf(points: readonly Point[]): readonly number[] {
  let x = 0;
  let y = 0;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { dx, dy } of points) {
    x += dx;
    y += dy;
    box[0] = Math.min(box[0]!, x);
    box[1] = Math.min(box[1]!, y);
    box[2] = Math.max(box[2]!, x);
    box[3] = Math.max(box[3]!, y);
  }
  return box;
}

/** A composite glyph's parts, copied as they stand, and whether instructions follow them. */
function components(glyph: Glyph, composites: Stream): boolean {
  let flags: number;
  let instructed = false;
  do {
    flags = composites.word();
    instructed ||= (flags & HAS_INSTRUCTIONS) !== 0;
    const scale =
      flags & HAS_SCALE ? 2 : flags & HAS_X_AND_Y_SCALE ? 4 : flags & HAS_TWO_BY_TWO ? 8 : 0;
    glyph.word(flags);
    // The part's glyph, its offset or anchor points, and its scale.
    glyph.add(composites.take(2 + (flags & ARGUMENTS_ARE_WORDS ? 4 : 2) + scale));
  } while (flags & MORE_COMPONENTS);
  return instructed;
}

/** A hollow rectangle from the baseline: what a character a face lacks shows. */
export type MissingBox = {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly stroke: number;
};

/** The box as a glyph: its outside clockwise, its inside the other way, so only the frame is filled. */
function boxGlyph({ left, right, top, stroke }: MissingBox): number[] {
  const corners: readonly (readonly [number, number])[] = [
    [left, 0],
    [left, top],
    [right, top],
    [right, 0],
    [left + stroke, stroke],
    [right - stroke, stroke],
    [right - stroke, top - stroke],
    [left + stroke, top - stroke],
  ];
  const points = corners.map(([x, y], n) => {
    const [fromX, fromY] = corners[n - 1] ?? [0, 0];
    return { dx: x - fromX, dy: y - fromY, onCurve: true };
  });
  const glyph = new Glyph();
  // Two contours, their box, each contour's last point, and no instructions.
  for (const value of [2, left, 0, right, top, 3, 7, 0]) glyph.word(value);
  writePoints(glyph, points);
  return glyph.bytes;
}

/** The `glyf` and `loca` tables a transformed `glyf` table stands for; an empty first glyph drawn as `missing`. */
export function glyphsOfTransformed(
  table: Uint8Array,
  missing: MissingBox | null = null,
): { glyf: Uint8Array; loca: Uint8Array } {
  const data = new DataView(table.buffer, table.byteOffset, table.byteLength);
  const count = data.getUint16(4);
  const long = data.getUint16(6) !== 0;
  let start = HEADER_BYTES;
  const [contours, pointCounts, flags, coordinates, composites, boxes, instructions] = Array.from(
    { length: STREAMS },
    (_, n) => {
      const size = data.getUint32(8 + n * 4);
      start += size;
      return new Stream(table.subarray(start - size, start));
    },
  ) as [Stream, Stream, Stream, Stream, Stream, Stream, Stream];
  // The box stream opens with a bit a glyph, set where the glyph's box is stored.
  const boxed = boxes.take(Math.floor((count + 31) / 32) * 4);

  const glyphs = Array.from({ length: count }, (_, index) => {
    const glyph = new Glyph();
    const lines = (contours.word() << 16) >> 16;
    const stored = (boxed[index >> 3]! & (0x80 >> (index & 7))) !== 0 ? boxes.take(8) : null;
    if (lines === 0) return glyph.bytes;
    const writeInstructions = () => {
      const length = coordinates.short();
      glyph.word(length);
      glyph.add(instructions.take(length));
    };
    glyph.word(lines);
    if (lines < 0) {
      if (!stored) throw new NotWoff2('a composite glyph has no box');
      glyph.add(stored);
      if (components(glyph, composites)) writeInstructions();
      return glyph.bytes;
    }
    let total = 0;
    const ends = Array.from({ length: lines }, () => (total += pointCounts.short()) - 1);
    const points = Array.from({ length: total }, () => point(flags.byte(), coordinates));
    if (stored) glyph.add(stored);
    else for (const value of boxOf(points)) glyph.word(value);
    for (const end of ends) glyph.word(end);
    writeInstructions();
    writePoints(glyph, points);
    return glyph.bytes;
  });

  if (missing && glyphs[0]?.length === 0) glyphs[0] = boxGlyph(missing);

  // The short `loca` holds half of each offset, so its glyphs start on even bytes; the long one's on fours.
  const boundary = long ? 4 : 2;
  const padded = (length: number) => Math.ceil(length / boundary) * boundary;
  const glyf = new Uint8Array(glyphs.reduce((sum, bytes) => sum + padded(bytes.length), 0));
  if (!long && glyf.length > 0xffff * 2)
    throw new NotWoff2('the outlines are too large for a short loca');
  const loca = new Uint8Array((count + 1) * (long ? 4 : 2));
  const offsets = new DataView(loca.buffer);
  const writeOffset = (index: number, offset: number) =>
    long ? offsets.setUint32(index * 4, offset) : offsets.setUint16(index * 2, offset / 2);
  let offset = 0;
  glyphs.forEach((bytes, index) => {
    writeOffset(index, offset);
    glyf.set(bytes, offset);
    offset += padded(bytes.length);
  });
  writeOffset(count, offset);
  return { glyf, loca };
}

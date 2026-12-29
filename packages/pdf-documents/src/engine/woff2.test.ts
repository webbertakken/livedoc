// A WOFF2 file read as its sfnt tables (docs/specs/035-pdf-documents/marks.md "Words in every script"). The transform is
// pinned by a file written here byte by byte; Roboto Serif 5 ships one font as both WOFF and WOFF2, so its WOFF, the
// tables only zlib-compressed, says what a real face's WOFF2 holds.
import { brotliCompressSync, inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { markFaceFiles } from '../testing/fixtures';
import { Sfnt, TRUETYPE, type SfntTables } from './sfnt';
import { NotWoff2, sfntOfWoff2, woff2Tables } from './woff2';

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const words = (...values: number[]) => values.flatMap((v) => [(v >> 8) & 0xff, v & 0xff]);
const longs = (...values: number[]) => values.flatMap((v) => words(v >>> 16, v & 0xffff));

function woffTables(woff: Uint8Array): SfntTables {
  const data = view(woff);
  return new Map(
    Array.from({ length: data.getUint16(12) }, (_, n) => {
      const entry = 44 + n * 20;
      const offset = data.getUint32(entry + 4);
      const stored = data.getUint32(entry + 8);
      const body = woff.subarray(offset, offset + stored);
      return [
        String.fromCharCode(...woff.subarray(entry, entry + 4)),
        stored < data.getUint32(entry + 12) ? new Uint8Array(inflateSync(body)) : body,
      ] as const;
    }),
  );
}

type Point = [x: number, y: number, onCurve: number];
type Glyph = { box: number[]; contours: Point[][]; instructions: number[]; parts: number[] };

/** What a glyph holds, its points unpacked; a composite's parts as their bytes, and drawn where each is placed. */
function glyphOf(tables: SfntTables, id: number): Glyph | null {
  const loca = view(tables.get('loca')!);
  const long = view(tables.get('head')!).getInt16(50) === 1;
  const at = (n: number) => (long ? loca.getUint32(n * 4) : loca.getUint16(n * 2) * 2);
  const bytes = tables.get('glyf')!.subarray(at(id), at(id + 1));
  if (bytes.length === 0) return null;
  const data = view(bytes);
  const count = data.getInt16(0);
  const box = [2, 4, 6, 8].map((from) => data.getInt16(from));
  let next = 10;
  const instructions = () => {
    const length = data.getUint16(next);
    next += 2 + length;
    return [...bytes.subarray(next - length, next)];
  };
  if (count < 0) {
    const contours: Point[][] = [];
    let flags: number;
    let instructed = false;
    do {
      flags = data.getUint16(next);
      instructed ||= (flags & 0x100) !== 0;
      const wide = (flags & 0x01) !== 0;
      const x = wide ? data.getInt16(next + 4) : data.getInt8(next + 4);
      const y = wide ? data.getInt16(next + 6) : data.getInt8(next + 5);
      for (const contour of glyphOf(tables, data.getUint16(next + 2))?.contours ?? [])
        contours.push(contour.map(([px, py, on]) => [px + x, py + y, on]));
      next += 4 + (wide ? 4 : 2);
      next += flags & 0x08 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0;
    } while (flags & 0x20);
    const parts = [...bytes.subarray(10, next)];
    return { box, contours, parts, instructions: instructed ? instructions() : [] };
  }
  const ends = Array.from({ length: count }, (_, n) => data.getUint16(10 + n * 2));
  next += count * 2;
  const hinting = instructions();
  const flags: number[] = [];
  while (flags.length < ends.at(-1)! + 1) {
    const flag = bytes[next++]!;
    flags.push(flag);
    if (flag & 0x08) for (let n = bytes[next++]!; n > 0; n -= 1) flags.push(flag);
  }
  const coordinates = (short: number, same: number) => {
    let value = 0;
    return flags.map((flag) => {
      if (flag & short) value += (flag & same ? 1 : -1) * bytes[next++]!;
      else if (!(flag & same)) {
        value += data.getInt16(next);
        next += 2;
      }
      return value;
    });
  };
  const x = coordinates(0x02, 0x10);
  const y = coordinates(0x04, 0x20);
  const points = flags.map((flag, n): Point => [x[n]!, y[n]!, flag & 1]);
  const contours = ends.map((end, n) => points.slice(n === 0 ? 0 : ends[n - 1]! + 1, end + 1));
  return { box, contours, parts: [], instructions: hinting };
}

/** A WOFF2 file of these tables, each plain unless `transformed`, its directory naming every tag in full. */
function woff2Of(
  tables: readonly { tag: string; body: number[]; transformed?: boolean }[],
  flavour = TRUETYPE,
): Uint8Array<ArrayBuffer> {
  const base128 = (value: number): number[] =>
    value < 0x80 ? [value] : [...base128(value >> 7).map((b) => b | 0x80), value & 0x7f];
  const directory = tables.flatMap(({ tag, body, transformed }) => {
    const outlines = tag === 'glyf' || tag === 'loca';
    const version = outlines ? (transformed ? 0 : 3) : transformed ? 1 : 0;
    const lengths = transformed ? [...base128(9), ...base128(body.length)] : base128(body.length);
    return [(version << 6) | 63, ...[...tag].map((c) => c.charCodeAt(0)), ...lengths];
  });
  const stream = brotliCompressSync(new Uint8Array(tables.flatMap((table) => table.body)));
  const header = new Uint8Array(48);
  const data = view(header);
  data.setUint32(0, 0x774f4632);
  data.setUint32(4, flavour);
  data.setUint16(12, tables.length);
  data.setUint32(20, stream.length);
  return new Uint8Array([...header, ...directory, ...stream]);
}

/** A transformed `glyf` table: its header and seven streams, the box stream led by its bits. */
function transformed(glyphs: {
  format: number;
  contours: number[];
  points?: number[];
  flags?: number[];
  coordinates?: number[];
  composites?: number[];
  boxed?: number[];
  boxes?: number[];
  instructions?: number[];
}): number[] {
  const bits = Array.from({ length: Math.floor((glyphs.contours.length + 31) / 32) * 4 }, () => 0);
  for (const id of glyphs.boxed ?? []) bits[id >> 3]! |= 0x80 >> (id & 7);
  const streams = [
    words(...glyphs.contours),
    glyphs.points ?? [],
    glyphs.flags ?? [],
    glyphs.coordinates ?? [],
    glyphs.composites ?? [],
    [...bits, ...(glyphs.boxes ?? [])],
    glyphs.instructions ?? [],
  ];
  return [
    ...words(0, 0, glyphs.contours.length, glyphs.format),
    ...longs(...streams.map((stream) => stream.length)),
    ...streams.flat(),
  ];
}

const faceOf = (glyf: number[], format: number) =>
  woff2Of([
    { tag: 'glyf', body: glyf, transformed: true },
    { tag: 'head', body: [...Array.from({ length: 50 }, () => 0), ...words(format, 0)] },
    { tag: 'loca', body: [], transformed: true },
  ]);

/** How far apart, in the face's 2048ths of its size, two builds of one face round a point. */
const ROUNDING_UNITS = 4;

const LATIN = 'noto-sans/files/noto-sans-latin-400-normal.woff2';

const FACES = [
  'roboto-serif/files/roboto-serif-latin-400-normal',
  'roboto-serif/files/roboto-serif-latin-ext-700-italic',
];

/** Each character's advance, and how far what it draws reaches. */
function drawings(tables: SfntTables) {
  const advances = Sfnt.advances(tables);
  return new Map(
    [...Sfnt.characters(tables)].map(([code, id]) => {
      const points = glyphOf(tables, id)?.contours.flat() ?? [];
      const xs = points.map(([x]) => x);
      const ys = points.map(([, y]) => y);
      const reach = points.length
        ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
        : [];
      return [code, { advance: advances[id]!, reach }] as const;
    }),
  );
}

describe('a WOFF2 face', () => {
  it.each([0, 1])(
    'reads every kind of move a point is stored as (loca format %i)',
    async (format) => {
      // One flag a kind of triplet: y alone, x alone, a nibble each, a byte each, twelve bits each, two bytes each;
      // then a point off the curve, and three moves alike.
      const flags = [1, 12, 23, 87, 123, 127, 0x81, 1, 1, 1];
      const coordinates = [
        ...[5],
        ...[7],
        ...[0x12],
        ...[10, 20],
        ...[0x12, 0x34, 0x56],
        ...[0x01, 0x00, 0x02, 0x00],
        ...[4],
        ...[5, 5, 5],
        // No instructions.
        0,
      ];
      const glyf = transformed({
        format,
        contours: [0, 1],
        points: [flags.length],
        flags,
        coordinates,
      });

      const tables = await woff2Tables(faceOf(glyf, format));

      expect(glyphOf(tables, 0)).toBeNull();
      expect(glyphOf(tables, 1)).toEqual({
        box: [-263, 5, 297, 1670],
        contours: [
          [
            [0, 5, 1],
            [-263, 5, 1],
            [-261, 8, 1],
            [-250, 29, 1],
            [41, 1139, 1],
            [297, 1651, 1],
            [297, 1655, 0],
            [297, 1660, 1],
            [297, 1665, 1],
            [297, 1670, 1],
          ],
        ],
        instructions: [],
        parts: [],
      });
    },
  );

  it('reads a composite glyph, a stored box and instructions of every length', async () => {
    const hinting = (length: number) => Array.from({ length }, (_, n) => n % 251);
    // Glyph 0: two parts and instructions. Glyphs 1 to 3: one point each, its instruction length stored each long way.
    const lengths = [253 + 2, 506 + 3, 762];
    const composites = [
      ...words(0x0001 | 0x0020 | 0x0100, 1, 10, 20),
      ...words(0x0008, 1),
      ...[3, 4],
      ...words(0x4000),
    ];
    const glyf = transformed({
      format: 1,
      contours: [0xffff, 1, 1, 1],
      points: [1, 1, 1],
      flags: [23, 23, 23],
      coordinates: [2, 0x12, 255, 2, 0x12, 254, 3, 0x12, 253, ...words(762)],
      composites,
      boxed: [0, 1],
      boxes: words(1, 2, 3, 4, 5, 6, 7, 8),
      instructions: [9, 9, ...lengths.flatMap(hinting)],
    });
    const tables = await woff2Tables(faceOf(glyf, 1));

    expect(glyphOf(tables, 0)).toMatchObject({
      box: [1, 2, 3, 4],
      parts: composites,
      instructions: [9, 9],
    });
    expect(glyphOf(tables, 1)).toMatchObject({ box: [5, 6, 7, 8], contours: [[[2, 3, 1]]] });
    expect(glyphOf(tables, 1)!.instructions).toEqual(hinting(lengths[0]!));
    expect(glyphOf(tables, 2)).toMatchObject({ box: [2, 3, 2, 3] });
    expect(glyphOf(tables, 2)!.instructions).toEqual(hinting(lengths[1]!));
    expect(glyphOf(tables, 3)!.instructions).toEqual(hinting(lengths[2]!));
  });

  // Fontsource 6 leaves `.notdef` empty; a character a face lacks still shows as a box, as tall as the capitals.
  it('draws the missing box where a face leaves it empty, within its advance', async () => {
    const tables = await woff2Tables(await markFaceFiles(LATIN));

    const advance = Sfnt.advances(tables)[0]!;
    const { box, contours } = glyphOf(tables, 0)!;
    expect(contours.map((contour) => contour.length)).toEqual([4, 4]);
    expect(box).toEqual([90, 0, advance - 90, 714]);
    expect(contours[1]![0]).toEqual([140, 50, 1]);
  });

  it('leaves it empty in a glyph too narrow for a box, or in a face with no metrics', async () => {
    const glyf = transformed({ format: 0, contours: [0] });
    const narrow = woff2Of([
      { tag: 'glyf', body: glyf, transformed: true },
      { tag: 'head', body: Array.from({ length: 54 }, (_, at) => (at === 18 ? 8 : 0)) },
      { tag: 'hmtx', body: words(10, 0) },
      { tag: 'OS/2', body: [...words(2), ...Array.from({ length: 94 }, () => 0)] },
      { tag: 'loca', body: [], transformed: true },
    ]);

    for (const face of [narrow, faceOf(glyf, 0)])
      expect(glyphOf(await woff2Tables(face), 0)).toBeNull();
  });

  it('keeps plain tables as they are', async () => {
    const tables = await woff2Tables(
      woff2Of([
        { tag: 'glyf', body: [1, 2] },
        { tag: 'loca', body: [0, 0, 0, 1] },
      ]),
    );

    expect([...tables.get('glyf')!]).toEqual([1, 2]);
    expect([...tables.get('loca')!]).toEqual([0, 0, 0, 1]);
  });

  // The two files are builds apart, a few points of a curve packed differently: what a character draws is the same.
  it.each(FACES)('draws every character as its WOFF does (%s)', async (face) => {
    const expected = drawings(woffTables(await markFaceFiles(`${face}.woff`)));

    const read = drawings(await woff2Tables(await markFaceFiles(`${face}.woff2`)));

    const apart = [...expected].filter(([code, was]) => {
      const is = read.get(code);
      return (
        is?.advance !== was.advance ||
        is.reach.some((edge, n) => Math.abs(edge - was.reach[n]!) > ROUNDING_UNITS)
      );
    });
    expect(apart).toEqual([]);
    expect(read.size).toBe(expected.size);
  });

  it('wraps as a TrueType font', async () => {
    const bytes = await sfntOfWoff2(await markFaceFiles(`${FACES[0]}.woff2`));

    expect(view(bytes).getUint32(0)).toBe(TRUETYPE);
    expect(Sfnt.metrics(Sfnt.tables(bytes)).unitsPerEm).toBeGreaterThan(0);
  });

  it('refuses a file that is not WOFF2, or not one of TrueType outlines', async () => {
    await expect(woff2Tables(new Uint8Array(64))).rejects.toBeInstanceOf(NotWoff2);
    await expect(woff2Tables(new Uint8Array(8))).rejects.toThrow('not a WOFF2 file');
    await expect(woff2Tables(woff2Of([], 0x4f54544f))).rejects.toThrow('TrueType');
  });

  it('refuses a transform it does not read', async () => {
    const face = woff2Of([{ tag: 'hmtx', body: [0], transformed: true }]);

    await expect(woff2Tables(face)).rejects.toThrow('transform');
  });

  it('refuses a cut or lying file by its name', async () => {
    const face = await markFaceFiles(`${FACES[0]}.woff2`);
    const short = transformed({ format: 0, contours: [1] });
    const boxless = transformed({ format: 0, contours: [0xffff] });
    const lying = woff2Of([{ tag: 'name', body: [1, 2, 3] }]);
    // The directory's last byte is the table's length: one more than the stream holds.
    lying[53]! += 1;

    for (const bytes of [
      face.slice(0, face.length / 2),
      face.slice(0, 49),
      faceOf(short, 0),
      faceOf(boxless, 0),
      lying,
    ])
      await expect(woff2Tables(bytes)).rejects.toBeInstanceOf(NotWoff2);
  });
});

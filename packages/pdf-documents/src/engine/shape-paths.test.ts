// docs/specs/035-pdf-documents/objects.md "Shapes": A shape of the file's own. A copy is an added shape of the path and
// look the page draws it with: put in its place, the page draws as it did.
import { beforeAll, describe, expect, it } from 'vitest';
import { AddedShape, type AddedShapeEntry } from '../added-shape';
import type { PageBitmap, PdfEngine } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import { ObjectPlace } from '../object-place';
import { PdfChange } from '../pdf-change';
import { PageName } from '../page-name';
import { rawPdf, readerWasm, stream } from '../testing/fixtures';
import { createPdfEngine } from './index';

let engine: PdfEngine;

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm(), log: () => {} });
});

/** The shapes of a page, each by what it shows. */
const SHAPES = {
  // A ring in a space of half size, turned a little: two curved runs, the inner cut out by the even-odd rule.
  ring: 'q 0.5 0.1 -0.1 0.5 80 500 cm 0.8 0.1 0.1 rg 0 100 m 0 155 45 200 100 200 c 155 200 200 155 200 100 c 200 45 155 0 100 0 c 45 0 0 45 0 100 c h 50 100 m 50 128 72 150 100 150 c 128 150 150 128 150 100 c 150 72 128 50 100 50 c 72 50 50 72 50 100 c h f* Q',
  // A dash no line style has, thick by its space, with round ends.
  dash: 'q 2 0 0 2 0 0 cm 0 0 1 RG 3 w 1 J 1 j [9 5 1 5] 2 d 40 200 m 120 240 l 200 200 l S Q',
  // Filled and outlined, its left third cut away.
  cut: 'q 120 100 200 300 re W n 0 0.6 0 rg 0 0 0 RG 6 w 60 120 180 90 re B Q',
  // Pointed corners reach far past the line.
  spike: '1 0 1 RG 8 w 360 120 m 380 300 l 400 120 l S',
  // An outline of the standard's thinnest, in a line style.
  thin: '0 0 0 RG 0.25 w 360 400 160 90 re S',
} as const;

const page = (content: string) =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 7 0 R >> /XObject << /Form 6 0 R >> /Pattern << /Cells 5 0 R /Fade << /Type /Pattern /PatternType 2 /Shading << /ShadingType 2 /ColorSpace /DeviceRGB /Coords [0 0 99 0] /Function << /FunctionType 2 /Domain [0 1] /C0 [1 0 0] /C1 [0 0 1] /N 1 >> >> >> >> >> >>',
    stream('', content),
    stream(
      '/Type /Pattern /PatternType 1 /PaintType 1 /TilingType 1 /BBox [0 0 9 9] /XStep 9 /YStep 9 /Resources << >>',
      '0 0 1 rg 0 0 4 4 re f',
    ),
    stream('/Type /XObject /Subtype /Form /BBox [0 0 99 99]', '0 0 99 99 re f'),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]);

async function opened(content: string): Promise<PageName> {
  const result = await engine.open(page(content));
  if (!result.ok) throw new Error('the fixture did not open');
  return result.pages[0]!.name;
}

/** How many pixels of two pictures of a page differ by more than the edge of a curve drawn again may. */
const differing = (one: PageBitmap, other: PageBitmap): number => {
  let count = 0;
  for (let at = 0; at < one.rgba.length; at += 4)
    if ([0, 1, 2].some((n) => Math.abs(one.rgba[at + n]! - other.rgba[at + n]!) > 48)) count += 1;
  return count;
};

const drawn = async () => (await engine.drawPage(0, 2))!;

/** An entry as the engine is told of it, on page one. */
function editOf(entry: AddedShapeEntry) {
  const { shape: _, ...read } = AddedShape.parse(entry)!;
  return { page: 0, name: 'n:copy' as const, ...read };
}

describe('a copy of a shape the file came with', () => {
  it.each(Object.entries(SHAPES))('draws as it did: %s', async (_, content) => {
    await opened(content);
    const before = await drawn();
    const copy = (await engine.objectShape(0, 0))!;
    await engine.showObjectEdits([{ page: 0, object: 0, place: null }]);
    const without = await drawn();
    await engine.showObjectEdits([{ page: 0, object: 0, place: null }], [editOf(copy)]);
    const after = await drawn();
    expect(differing(before, without)).toBeGreaterThan(200);
    expect(differing(before, after)).toBeLessThan(5);
  });

  it('holds the path in page space with what no Shape tool draws', async () => {
    await opened(SHAPES.dash);
    expect(await engine.objectShape(0, 0)).toEqual({
      kind: 'shape',
      shape: 'path',
      points: [80, 400, 240, 480, 400, 400],
      closed: false,
      path: { segments: 'MLL', dash: [18, 10, 2, 10], phase: 4, cap: 'round', join: 'round' },
      stroke: '#0000ff',
      fill: 'none',
      lineWidth: 6,
      opacity: 1,
    });
    await opened(SHAPES.ring);
    const ring = (await engine.objectShape(0, 0))!;
    expect(ring.path).toEqual({ segments: 'MCCCCZMCCCCZ', evenOdd: true });
    expect(ring).toMatchObject({ stroke: 'none', fill: '#cc1a1a' });
    await opened(SHAPES.thin);
    expect(await engine.objectShape(0, 0)).toMatchObject({
      path: { segments: 'MLLLLZ' },
      lineWidth: 0.25,
      lineStyle: 'solid',
    });
    // Only a clip that cuts it is held.
    await opened(SHAPES.cut);
    expect((await engine.objectShape(0, 0))!.path!.clip).toEqual([120, 100, 320, 400]);
  });

  it('is written into the file, read back as it was, moved and in another look', async () => {
    const name = await opened(SHAPES.ring);
    const copy = (await engine.objectShape(0, 0))!;
    const doc = PdfLiveChanges.load();
    const moved = { ...copy, fill: '#0000ff', moveX: 200, moveY: -300 };
    expect(PdfChange.apply(doc, PdfChange.addShape(name, 'n:copy', moved))).toBeNull();
    const baked = await engine.bake(PdfLiveChanges.encode(doc));
    if (!baked.ok) throw new Error(baked.refusal);
    await engine.open(baked.bytes);
    const { objects } = (await engine.pageObjects(0))!;
    expect(objects).toHaveLength(2);
    expect(objects[1]!.look).toMatchObject({ fill: '#0000ff' });
    const written = (await engine.objectShape(0, 1))!;
    expect(written.path).toEqual(copy.path);
    const own = AddedShape.parse(copy)!.box;
    AddedShape.parse(written)!.box.forEach((side, at) =>
      expect(side).toBeCloseTo(own[at]! + (at % 2 === 0 ? 200 : -300), 1),
    );
  });

  it('is a shape in the greys a pattern reads as, where it is in one', async () => {
    await opened('0.75 g 0 0 99 99 re f 1 g 100 100 99 99 re f');
    expect((await engine.objectShape(0, 0))!.fill).toBe('#bfbfbf');
    expect((await engine.objectShape(0, 1))!.fill).toBe('#ffffff');
  });

  it('is none for a pattern’s colour, a form, text, or what is not there', async () => {
    await opened(
      '/Pattern cs /Cells scn 0 0 99 99 re f /Form Do BT /F1 12 Tf 72 700 Td (Words) Tj ET /Fade scn 0 200 99 99 re f /Pattern CS /Cells SCN 9 w 200 200 99 99 re S',
    );
    expect(await engine.objectShape(0, 0)).toBeNull();
    expect(await engine.objectShape(0, 1)).toBeNull();
    expect(await engine.objectShape(0, 2)).toBeNull();
    // A shading, and an outline drawn in the pattern.
    expect(await engine.objectShape(0, 3)).toBeNull();
    expect(await engine.objectShape(0, 4)).toBeNull();
    expect(await engine.objectShape(0, 9)).toBeNull();
    expect(await engine.objectShape(4, 0)).toBeNull();
  });
});

describe('a place carried to another box', () => {
  it('puts the object where it stood', () => {
    const from = [100, 100, 200, 160] as const;
    const to = [104, 104, 190, 150] as const;
    const place = { moveX: 12, moveY: -7, scaleX: 2, scaleY: 0.5, turn: 30, flipX: true } as const;
    const was = ObjectPlace.matrix(place, from);
    ObjectPlace.matrix(ObjectPlace.about(place, from, to), to).forEach((part, at) =>
      expect(part).toBeCloseTo(was[at]!, 6),
    );
    expect(ObjectPlace.about({}, from, to)).toEqual({});
  });
});

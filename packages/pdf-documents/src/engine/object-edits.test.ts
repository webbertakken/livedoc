import { beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { PdfLiveChanges } from '../live-changes';
import { PdfChange } from '../pdf-change';
import { ObjectName } from '../text-box-entry';
import type { AddedName } from '../added-text-box';
import {
  OBJECTS_LINE,
  objectsPdf,
  pageNamesOf,
  rawPdf,
  readerWasm,
  stream,
} from '../testing/fixtures';
import { PdfReader, startReader } from './reader';
import type { Pdfium } from './reader-file';
import { rewriteTextBoxes } from './text-rewrite';
import type { ObjectEdited } from '../live-changes';
import type { ObjectPlace } from '../object-place';

// objects.md "Selecting", "Placing", "In the file": a page's pictures and shapes read as Editing reaches them, drawn
// where their places put them, and written into the page's content as a rewrite, guarded.

let pdfium: Pdfium;
let reader: PdfReader;

beforeAll(async () => {
  pdfium = await startReader(readerWasm());
  reader = new PdfReader(pdfium);
});

const RED = 0;
/** The red rectangle's look: filled, not outlined. */
const RED_LOOK = { fill: '#ff0000', lineWidth: 1, lineStyle: 'solid', opacity: 1 } as const;
const BLUE = 1;

/** The pixel at a place of the page, drawn at one pixel a point. */
function pixelAt(at: { x: number; y: number }): [number, number, number] {
  const drawn = reader.drawPage(0, 1)!;
  const x = Math.round(at.x);
  const y = drawn.height - Math.round(at.y);
  const from = (y * drawn.width + x) * 4;
  return [drawn.rgba[from]!, drawn.rgba[from + 1]!, drawn.rgba[from + 2]!];
}

async function rewritten(objects: readonly ObjectEdited[]) {
  const stored = objectsPdf();
  const written = await rewriteTextBoxes(pdfium, stored, [], {
    password: null,
    faces: null,
    objects,
  });
  if (!written || 'faceFailed' in written || 'guardFailed' in written)
    throw new Error(`not rewritten: ${JSON.stringify(written)}`);
  return written;
}

async function placed(object: number, place: ObjectPlace | null): Promise<ObjectEdited> {
  const [page] = await pageNamesOf(objectsPdf());
  return { page: page!, object: ObjectName.of(object), place };
}

describe('a page’s pictures and shapes', () => {
  it('reads each object that is not text, with what it is and its bounds', () => {
    reader.open(objectsPdf());
    const read = reader.pageObjects(0)!;
    reader.close();
    expect(read.cut).toBe(false);
    expect(read.objects).toEqual([
      { name: 'o:0', kind: 'shape', bounds: [72, 600, 172, 650], look: RED_LOOK },
      { name: 'o:1', kind: 'picture', bounds: [300, 600, 420, 680] },
    ]);
  });

  it('lists no more than it is given, saying so', () => {
    reader.open(objectsPdf());
    expect(reader.pageObjects(0, 1)).toMatchObject({ cut: true, objects: [{ name: 'o:0' }] });
    reader.close();
  });

  it('draws an object where its place puts it, and none deleted, the file untouched', () => {
    reader.open(objectsPdf());
    reader.showObjectEdits([
      { page: 0, object: BLUE, place: { moveX: -200, moveY: -300 } },
      { page: 0, object: RED, place: null },
    ]);
    // The picture moved, its clip with it; the rectangle gone.
    expect(pixelAt({ x: 160, y: 340 })).toEqual([0, 0, 255]);
    expect(pixelAt({ x: 360, y: 640 })).toEqual([255, 255, 255]);
    expect(pixelAt({ x: 120, y: 625 })).toEqual([255, 255, 255]);
    reader.showObjectEdits([]);
    expect(pixelAt({ x: 120, y: 625 })).toEqual([255, 0, 0]);
    reader.close();
  });

  it('writes a moved picture and a deleted shape into the page, its text kept', async () => {
    const written = await rewritten([
      await placed(BLUE, { moveX: -200, moveY: -300 }),
      await placed(RED, null),
    ]);
    expect(written.objects).toEqual({ count: 2, lost: 0 });
    reader.open(written.bytes);
    expect(reader.pageObjects(0)!.objects).toEqual([
      { name: 'o:0', kind: 'picture', bounds: [100, 300, 220, 380] },
    ]);
    expect(reader.pageText(0)!.text).toContain(OBJECTS_LINE);
    reader.close();
  });

  // editing-text.md "Guards": the reader draws a spot colour and writes none, and the change is within the shape's box.
  it('refuses a shape moved whose colour the reader would not write, naming its page', async () => {
    const spot = rawPdf([
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /ColorSpace << /Spot [/Separation /Brand /DeviceCMYK << /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [0 1 1 0] /N 1 >>] >> >> >>',
      stream('', '/Spot cs 1 scn 72 600 100 50 re f'),
    ]);
    const [page] = await pageNamesOf(spot);
    const logged: string[] = [];
    const written = await rewriteTextBoxes(pdfium, spot, [], {
      password: null,
      faces: null,
      objects: [{ page: page!, object: ObjectName.of(0), place: { moveX: 20 } }],
      log: (line) => logged.push(line),
    });
    expect(written).toEqual({ guardFailed: { page: 1, reason: 'colours', share: 0 } });
    expect(logged).toContain('[pdf] edit-guard failed reason=colours share=0');
  });

  it('writes a turned, sized and flipped picture about its middle', async () => {
    const written = await rewritten([await placed(BLUE, { turn: 90, scaleX: 0.5, flipY: true })]);
    reader.open(written.bytes);
    const [, picture] = reader.pageObjects(0)!.objects;
    reader.close();
    // 60 by 80 about (360, 640), turned a quarter: 80 by 60.
    expect(picture!.bounds.map((side) => Math.round(side))).toEqual([320, 610, 400, 670]);
  });

  it('counts an object whose page is gone as lost, and writes nothing for it alone', async () => {
    const written = await rewritten([{ page: 'p:999', object: ObjectName.of(0), place: null }]);
    expect(written).toMatchObject({ count: 0, objects: { count: 0, lost: 1 } });
    expect(written.bytes).toEqual(objectsPdf());
  });
});

describe('a picture’s or a shape’s edit in the live changes', () => {
  it('is put whole, then set by what differs, and deleted under its key', async () => {
    const doc = new Y.Doc();
    const [page] = await pageNamesOf(objectsPdf());
    const name = ObjectName.of(BLUE);
    PdfChange.apply(doc, PdfChange.placeObject(page!, name, null, { moveX: 5 })!);
    PdfChange.apply(doc, PdfChange.placeObject(page!, name, { moveX: 5 }, { turn: 90 })!);
    PdfChange.apply(doc, PdfChange.removeObject(page!, ObjectName.of(RED)));
    expect(PdfLiveChanges.objectEdits(doc)).toEqual([
      { page, object: 'o:0', place: null },
      { page, object: 'o:1', place: { turn: 90 } },
    ]);
    expect(PdfLiveChanges.rewrites(doc)).toBe(true);
    expect(PdfLiveChanges.textBoxEdits(doc)).toEqual([]);
    expect(PdfChange.placeObject(page!, name, { turn: 90 }, { turn: 90 })).toBeNull();
    expect(PdfChange.placeObject(page!, name, null, {})).toBeNull();
  });

  it('holds a crop with the place, each side set alone', async () => {
    const doc = new Y.Doc();
    const [page] = await pageNamesOf(objectsPdf());
    const name = ObjectName.of(BLUE);
    PdfChange.apply(doc, PdfChange.placeObject(page!, name, null, { cropLeft: 0.5 })!);
    const change = PdfChange.placeObject(page!, name, { cropLeft: 0.5 }, { cropTop: 0.25 })!;
    expect(change).toMatchObject({ set: { cropTop: 0.25 }, unset: ['cropLeft'] });
    PdfChange.apply(doc, change);
    expect(PdfLiveChanges.objectEdits(doc)).toEqual([
      { page, object: 'o:1', place: { cropTop: 0.25 } },
    ]);
  });
});

// objects.md "Pictures": Crop, In the file: a clip around what the crop leaves, carried with the picture by its
// place; read back, an object's bounds are cut by its clip.
describe('a cropped picture', () => {
  // The blue picture's left half and its bottom quarter cut: what is left stands at 360, 620 to 420, 680.
  const CROP = { cropLeft: 0.5, cropBottom: 0.25 };

  it('reads an object’s bounds cut by the clip the file draws it in', () => {
    reader.open(objectsPdf([300, 600, 60, 80]));
    expect(reader.pageObjects(0)!.objects[1]).toEqual({
      name: 'o:1',
      kind: 'picture',
      bounds: [300, 600, 360, 680],
    });
    reader.close();
  });

  it('draws only what the crop leaves, where it stood, the file untouched', () => {
    reader.open(objectsPdf());
    reader.showObjectEdits([{ page: 0, object: BLUE, place: CROP }]);
    expect(pixelAt({ x: 390, y: 650 })).toEqual([0, 0, 255]);
    expect(pixelAt({ x: 330, y: 650 })).toEqual([255, 255, 255]);
    expect(pixelAt({ x: 390, y: 605 })).toEqual([255, 255, 255]);
    // The rectangle and the line of text are drawn as they were.
    expect(pixelAt({ x: 120, y: 625 })).toEqual([255, 0, 0]);
    expect(reader.pageObjects(0)!.objects[1]!.bounds).toEqual([300, 600, 420, 680]);
    reader.close();
  });

  it('keeps the file’s own clip under the crop', () => {
    reader.open(objectsPdf([300, 600, 80, 80]));
    reader.showObjectEdits([{ page: 0, object: BLUE, place: { cropLeft: 0.25 } }]);
    // The file's clip ends at 380 as read: the crop, from 330, gives none of it back.
    expect(pixelAt({ x: 350, y: 650 })).toEqual([0, 0, 255]);
    expect(pixelAt({ x: 390, y: 650 })).toEqual([255, 255, 255]);
    reader.close();
  });

  it('carries the crop with the picture where its place puts it', () => {
    reader.open(objectsPdf());
    reader.showObjectEdits([{ page: 0, object: BLUE, place: { ...CROP, moveX: -200 } }]);
    expect(pixelAt({ x: 190, y: 665 })).toEqual([0, 0, 255]);
    expect(pixelAt({ x: 130, y: 665 })).toEqual([255, 255, 255]);
    expect(pixelAt({ x: 390, y: 650 })).toEqual([255, 255, 255]);
    reader.close();
  });

  it('writes the crop as a clip, read back as the picture’s bounds, its text kept', async () => {
    const written = await rewritten([await placed(BLUE, CROP)]);
    expect(written.objects).toEqual({ count: 1, lost: 0 });
    reader.open(written.bytes);
    expect(reader.pageObjects(0)!.objects).toEqual([
      { name: 'o:0', kind: 'shape', bounds: [72, 600, 172, 650], look: RED_LOOK },
      { name: 'o:1', kind: 'picture', bounds: [360, 620, 420, 680] },
    ]);
    expect(pixelAt({ x: 390, y: 650 })).toEqual([0, 0, 255]);
    expect(pixelAt({ x: 330, y: 650 })).toEqual([255, 255, 255]);
    expect(reader.pageText(0)!.text).toContain(OBJECTS_LINE);
    reader.close();
  });

  it('writes a cropped picture turned about the middle of what is left', async () => {
    const written = await rewritten([await placed(BLUE, { ...CROP, turn: 90 })]);
    reader.open(written.bytes);
    const [, picture] = reader.pageObjects(0)!.objects;
    reader.close();
    // 60 by 60 about (390, 650), turned a quarter: the same square.
    expect(picture!.bounds.map((side) => Math.round(side))).toEqual([360, 620, 420, 680]);
  });
});

// objects.md "Shapes": Restyle, Read, In the file: a path's look read, a restyle drawn over it and written as the
// path's own colours, width, dashes and opacity, its wider outline within its guard.
describe('a restyled shape', () => {
  it('reads a path’s look: its inside’s colour, its width, its style and its opacity', () => {
    reader.open(objectsPdf());
    const [shape, picture] = reader.pageObjects(0)!.objects;
    reader.close();
    expect(shape!.look).toEqual({ fill: '#ff0000', lineWidth: 1, lineStyle: 'solid', opacity: 1 });
    expect(picture!.look).toBeUndefined();
  });

  it('draws an outline given and an inside taken away, the file untouched', () => {
    reader.open(objectsPdf());
    reader.showObjectEdits([
      {
        page: 0,
        object: RED,
        place: {},
        restyle: { stroke: '#0000ff', lineWidth: 8, fill: 'none' },
      },
    ]);
    expect(pixelAt({ x: 120, y: 625 })).toEqual([255, 255, 255]);
    // The outline straddles the left side, 4 points each way.
    expect(pixelAt({ x: 70, y: 625 })).toEqual([0, 0, 255]);
    expect(pixelAt({ x: 75, y: 625 })).toEqual([0, 0, 255]);
    reader.close();
  });

  it('writes a restyle as the path’s own look, read back, the text kept', async () => {
    const restyle = {
      stroke: '#00ff00',
      fill: '#0000ff',
      lineWidth: 4,
      lineStyle: 'dashed' as const,
      opacity: 0.5,
    };
    const written = await rewritten([{ ...(await placed(RED, {})), restyle }]);
    reader.open(written.bytes);
    const [shape] = reader.pageObjects(0)!.objects;
    expect(shape!.look).toEqual(restyle);
    expect(reader.pageText(0)!.text).toContain(OBJECTS_LINE);
    reader.close();
  });

  it('holds a restyle in the live changes, each property set alone', async () => {
    const doc = new Y.Doc();
    const [page] = await pageNamesOf(objectsPdf());
    const name = ObjectName.of(RED);
    PdfChange.apply(doc, PdfChange.restyleObject(page!, name, null, { fill: 'none' })!);
    const change = PdfChange.restyleObject(
      page!,
      name,
      { restyle: { fill: 'none' } },
      {
        fill: 'none',
        opacity: 0.5,
      },
    )!;
    expect(change).toMatchObject({ set: { opacity: 0.5 }, unset: [] });
    PdfChange.apply(doc, change);
    expect(PdfLiveChanges.objectEdits(doc)).toEqual([
      { page, object: 'o:0', place: {}, restyle: { fill: 'none', opacity: 0.5 } },
    ]);
    expect(
      PdfChange.restyleObject(page!, name, { restyle: { fill: 'none' } }, { fill: 'none' }),
    ).toBeNull();
  });
});

// objects.md "Shapes": Add, In the file: a shape added is a path above the page's own content, in its look.
describe('a shape added', () => {
  const NAME = 'n:00000000-0000-4000-8000-000000000002' as AddedName;
  const SQUARE = [
    { x: 400, y: 100 },
    { x: 480, y: 100 },
    { x: 480, y: 180 },
    { x: 400, y: 180 },
  ];
  const shape = (page: number) => ({
    page,
    name: NAME,
    box: [400, 100, 480, 180] as const,
    place: {},
    points: SQUARE,
    closed: true,
    look: { stroke: '#0000ff', fill: '#00ff00', lineWidth: 4, opacity: 1 },
  });

  it('draws above the page in its look, the file untouched', () => {
    reader.open(objectsPdf());
    reader.showObjectEdits([], [shape(0)]);
    expect(pixelAt({ x: 440, y: 140 })).toEqual([0, 255, 0]);
    expect(pixelAt({ x: 400, y: 140 })).toEqual([0, 0, 255]);
    expect(pixelAt({ x: 390, y: 140 })).toEqual([255, 255, 255]);
    reader.close();
  });

  it('is written into the page as a path, read back with its look', async () => {
    const [page] = await pageNamesOf(objectsPdf());
    const written = await rewriteTextBoxes(pdfium, objectsPdf(), [], {
      password: null,
      faces: null,
      added: [{ ...shape(0), page: page!, shape: 'rectangle' }],
    });
    if (!written || 'faceFailed' in written || 'guardFailed' in written)
      throw new Error(`not rewritten: ${JSON.stringify(written)}`);
    reader.open(written.bytes);
    const objects = reader.pageObjects(0)!.objects;
    expect(objects.at(-1)).toMatchObject({
      kind: 'shape',
      look: { stroke: '#0000ff', fill: '#00ff00', lineWidth: 4, opacity: 1 },
    });
    expect(objects.at(-1)!.bounds.map(Math.round)).toEqual([396, 96, 484, 184]);
    expect(reader.pageText(0)!.text).toContain(OBJECTS_LINE);
    reader.close();
  });
});

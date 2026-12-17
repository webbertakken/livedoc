import { beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { PdfLiveChanges } from '../live-changes';
import { PdfChange } from '../pdf-change';
import { ObjectName } from '../text-box-entry';
import { OBJECTS_LINE, objectsPdf, pageNamesOf, readerWasm } from '../testing/fixtures';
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
      { name: 'o:0', kind: 'shape', bounds: [72, 600, 172, 650] },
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
});

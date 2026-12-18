import { beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { AddedPicture } from '../added-picture';
import type { StampPicture } from '../custom-stamp';
import { PdfLiveChanges } from '../live-changes';
import { PdfChange } from '../pdf-change';
import { AddedShape } from '../added-shape';
import { AddedName } from '../added-text-box';
import type { AddedShapeEdited, ObjectEdited } from '../live-changes';
import type { AddedShapeEdit, ObjectEdit } from '../page-objects';
import { ObjectName } from '../text-box-entry';
import { overlappingObjectsPdf, pageNamesOf, readerWasm } from '../testing/fixtures';
import { PdfReader, startReader } from './reader';
import type { Pdfium } from './reader-file';
import { rewriteTextBoxes } from './text-rewrite';

// objects.md "Arranging": A rank, In the file: the page drawn and written in the order its objects' ranks put them.

let pdfium: Pdfium;
let reader: PdfReader;

beforeAll(async () => {
  pdfium = await startReader(readerWasm());
  reader = new PdfReader(pdfium);
});

const RED = 0;
const BLUE = 1;
const RED_RGB = [255, 0, 0];
const BLUE_RGB = [0, 0, 255];
const GREEN_RGB = [0, 255, 0];
/** Where the two rectangles overlap, and where only the red one draws. */
const OVERLAP = { x: 150, y: 640 };
const RED_ONLY = { x: 90, y: 610 };
const GREEN_ONLY = { x: 230, y: 595 };

/** A green rectangle added under both, at 60, 590 to 240, 690. */
const GREEN = AddedShape.parse(
  AddedShape.of(
    'rectangle',
    { kind: 'rectangle', rect: [60, 590, 240, 690], width: 1 },
    {
      fill: '#00ff00',
      stroke: 'none',
    },
  ),
)!;
const GREEN_NAME = AddedName.parse('n:green')!;
const PICTURE: StampPicture = {
  key: 'a'.repeat(64) as StampPicture['key'],
  type: 'png',
  width: 2,
  height: 2,
};

/** The pixel at a place of the page, drawn at one pixel a point. */
function pixelAt(at: { x: number; y: number }): number[] {
  const drawn = reader.drawPage(0, 1)!;
  const from = ((drawn.height - Math.round(at.y)) * drawn.width + Math.round(at.x)) * 4;
  return [drawn.rgba[from]!, drawn.rgba[from + 1]!, drawn.rgba[from + 2]!];
}

const ordered = (object: number, order: number): ObjectEdit => ({
  page: 0,
  object,
  place: {},
  order,
});

const green = (order?: number): AddedShapeEdit => ({
  page: 0,
  name: GREEN_NAME,
  ...GREEN,
  ...(order === undefined ? {} : { order }),
});

async function rewritten(
  stored: Uint8Array<ArrayBuffer>,
  objects: readonly { object: number; order: number }[],
  added: readonly { order?: number }[] = [],
) {
  const [page] = await pageNamesOf(stored);
  const edits: ObjectEdited[] = objects.map(({ object, order }) => ({
    page: page!,
    object: ObjectName.of(object),
    place: {},
    order,
  }));
  const shapes: AddedShapeEdited[] = added.map(({ order }) => ({
    page: page!,
    name: GREEN_NAME,
    ...GREEN,
    ...(order === undefined ? {} : { order }),
  }));
  const written = await rewriteTextBoxes(pdfium, stored, [], {
    password: null,
    faces: null,
    objects: edits,
    added: shapes,
  });
  if (!written || 'faceFailed' in written || 'guardFailed' in written)
    throw new Error(`not rewritten: ${JSON.stringify(written)}`);
  return written.bytes;
}

describe('a page’s draw order', () => {
  it('reads how many objects the page holds', () => {
    reader.open(overlappingObjectsPdf());
    expect(reader.pageObjects(0)).toMatchObject({ count: 2, cut: false });
    reader.close();
  });

  it('draws an object sent behind another, the file untouched', () => {
    reader.open(overlappingObjectsPdf());
    expect(pixelAt(OVERLAP)).toEqual(BLUE_RGB);
    reader.showObjectEdits([ordered(BLUE, -1)]);
    expect(pixelAt(OVERLAP)).toEqual(RED_RGB);
    reader.showObjectEdits([]);
    expect(pixelAt(OVERLAP)).toEqual(BLUE_RGB);
    reader.close();
  });

  it('draws an object ranked between two', () => {
    reader.open(overlappingObjectsPdf());
    reader.showObjectEdits([], [green(0.5)]);
    expect(pixelAt(OVERLAP)).toEqual(BLUE_RGB);
    expect(pixelAt(RED_ONLY)).toEqual(GREEN_RGB);
    reader.showObjectEdits([ordered(RED, 1.5)], [green(0.5)]);
    expect(pixelAt(OVERLAP)).toEqual(RED_RGB);
    expect(pixelAt(GREEN_ONLY)).toEqual(GREEN_RGB);
    reader.close();
  });

  it('draws a shape added beneath the page’s own content', () => {
    reader.open(overlappingObjectsPdf());
    reader.showObjectEdits([], [green()]);
    expect(pixelAt(OVERLAP)).toEqual(GREEN_RGB);
    reader.showObjectEdits([], [green(-1)]);
    expect(pixelAt(OVERLAP)).toEqual(BLUE_RGB);
    expect(pixelAt(RED_ONLY)).toEqual(RED_RGB);
    reader.close();
  });

  it.each([
    ['one content stream', false],
    ['a content stream each', true],
  ])('writes an object sent behind another in %s', async (_, apart) => {
    const bytes = await rewritten(overlappingObjectsPdf(apart), [{ object: BLUE, order: -1 }]);
    reader.open(bytes);
    expect(pixelAt(OVERLAP)).toEqual(RED_RGB);
    expect(reader.pageObjects(0)!.objects.map(({ look }) => look?.fill)).toEqual([
      '#0000ff',
      '#ff0000',
    ]);
    reader.close();
  });

  it.each([
    ['one content stream', false],
    ['a content stream each', true],
  ])('writes a shape added beneath the page’s own content in %s', async (_, apart) => {
    const bytes = await rewritten(overlappingObjectsPdf(apart), [], [{ order: -1 }]);
    reader.open(bytes);
    expect(pixelAt(OVERLAP)).toEqual(BLUE_RGB);
    expect(pixelAt(RED_ONLY)).toEqual(RED_RGB);
    expect(reader.pageObjects(0)!.objects.map(({ look }) => look?.fill)).toEqual([
      '#00ff00',
      '#ff0000',
      '#0000ff',
    ]);
    reader.close();
  });
});

describe('an order in the live changes', () => {
  it('is set on an object of the file, put whole where it has no entry, and on one added', async () => {
    const doc = new Y.Doc();
    const [page] = await pageNamesOf(overlappingObjectsPdf());
    const blue = ObjectName.of(BLUE);
    PdfChange.apply(doc, PdfChange.orderObject(page!, blue, null, -1)!);
    expect(PdfLiveChanges.objectEdits(doc)).toEqual([{ page, object: blue, place: {}, order: -1 }]);
    expect(PdfLiveChanges.rewrites(doc)).toBe(true);
    expect(PdfChange.orderObject(page!, blue, { order: -1 }, -1)).toBeNull();
    PdfChange.apply(doc, PdfChange.orderObject(page!, blue, { order: -1 }, 0.5)!);
    expect(PdfLiveChanges.objectEdits(doc)[0]).toMatchObject({ order: 0.5 });

    const shape = AddedShape.of(
      'rectangle',
      { kind: 'rectangle', rect: [60, 590, 240, 690], width: 1 },
      {},
    )!;
    PdfChange.apply(doc, PdfChange.addShape(page!, GREEN_NAME, shape));
    PdfChange.apply(doc, PdfChange.orderObject(page!, GREEN_NAME, {}, -2)!);
    expect(PdfLiveChanges.addedShapes(doc)[0]).toMatchObject({ name: GREEN_NAME, order: -2 });
  });

  it('reads an entry whose order is no finite number as no edit', async () => {
    const doc = new Y.Doc();
    const [page] = await pageNamesOf(overlappingObjectsPdf());
    PdfChange.apply(doc, {
      root: 'objects',
      id: `${page}/o:1`,
      put: { kind: 'object', order: 'top' },
    });
    PdfChange.apply(doc, {
      root: 'objects',
      id: `${page}/n:bad`,
      put: { ...AddedPicture.of(PICTURE, [1, 2, 3, 4]), order: null },
    });
    expect(PdfLiveChanges.objectEdits(doc)).toEqual([]);
    expect(PdfLiveChanges.addedPictures(doc)).toEqual([]);
  });
});

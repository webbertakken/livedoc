import { phonePhoto, toldBy } from '@livedoc/api-schema/testing-photos';
import { beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { blobKeyOf } from '@livedoc/document';
import { AddedPicture } from '../added-picture';
import { AddedName } from '../added-text-box';
import type { StampPicture } from '../custom-stamp';
import { pdfDigest } from '../digest';
import { PdfLiveChanges, type AddedPictureEdited, type ObjectEdited } from '../live-changes';
import { PdfChange } from '../pdf-change';
import { ObjectName } from '../text-box-entry';
import {
  OBJECTS_LINE,
  objectsPdf,
  pageNamesOf,
  pngOf,
  readerWasm,
  taggedPicturePdf,
  TINY_JPEG,
} from '../testing/fixtures';
import { PdfReader, startReader } from './reader';
import type { Pdfium } from './reader-file';
import { rewriteTextBoxes } from './text-rewrite';

// objects.md "Pictures": a picture added, put in another's place and described, drawn into the page as it came and
// written into its content as a rewrite, guarded; a picture saved as the file holds it.

let pdfium: Pdfium;
let reader: PdfReader;

beforeAll(async () => {
  pdfium = await startReader(readerWasm());
  reader = new PdfReader(pdfium);
});

const BLUE = 1;
const GREEN = new Uint8Array(pngOf(4, 2, [0, 200, 0, 255]));

async function pictureOf(bytes: Uint8Array<ArrayBuffer>, type: StampPicture['type']) {
  const key = await blobKeyOf(bytes);
  const picture: StampPicture = { key, type, width: 4, height: 2 };
  return { picture, pictures: new Map([[key, bytes]]) };
}

/** The pixel at a place of the page, drawn at one pixel a point. */
function pixelAt(at: { x: number; y: number }): [number, number, number] {
  const drawn = reader.drawPage(0, 1)!;
  const from = ((drawn.height - Math.round(at.y)) * drawn.width + Math.round(at.x)) * 4;
  return [drawn.rgba[from]!, drawn.rgba[from + 1]!, drawn.rgba[from + 2]!];
}

async function rewritten(
  stored: Uint8Array<ArrayBuffer>,
  objects: readonly ObjectEdited[],
  added: readonly AddedPictureEdited[],
  pictures: ReadonlyMap<string, Uint8Array>,
) {
  const written = await rewriteTextBoxes(pdfium, stored, [], {
    password: null,
    faces: null,
    objects,
    added,
    pictures,
  });
  if (!written || 'faceFailed' in written || 'guardFailed' in written)
    throw new Error(`not rewritten: ${JSON.stringify(written)}`);
  return written;
}

const NAME = 'n:00000000-0000-4000-8000-000000000001' as AddedName;

describe('a picture added', () => {
  it('draws in its box, placed about it, above the page’s own content, the file untouched', async () => {
    const { picture, pictures } = await pictureOf(GREEN, 'png');
    reader.open(objectsPdf());
    reader.showObjectEdits(
      [],
      [{ page: 0, name: NAME, box: [60, 590, 140, 630], place: {}, picture }],
      pictures,
    );
    // Over the red rectangle, which it covers.
    expect(pixelAt({ x: 100, y: 610 })).toEqual([0, 200, 0]);
    reader.showObjectEdits(
      [],
      [{ page: 0, name: NAME, box: [60, 590, 140, 630], place: { moveY: -300 }, picture }],
      pictures,
    );
    expect(pixelAt({ x: 100, y: 310 })).toEqual([0, 200, 0]);
    expect(pixelAt({ x: 100, y: 610 })).toEqual([255, 0, 0]);
    expect(reader.pageObjects(0)!.objects).toHaveLength(2);
    reader.close();
  });

  it('is not drawn where its bytes are not handed in, or are not its form’s', async () => {
    const { picture } = await pictureOf(GREEN, 'png');
    reader.open(objectsPdf());
    const added = [{ page: 0, name: NAME, box: [60, 590, 140, 630] as const, place: {}, picture }];
    reader.showObjectEdits([], added, new Map());
    expect(pixelAt({ x: 100, y: 610 })).toEqual([255, 0, 0]);
    reader.showObjectEdits([], added, new Map([[picture.key, TINY_JPEG]]));
    expect(pixelAt({ x: 100, y: 610 })).toEqual([255, 0, 0]);
    reader.close();
  });

  it('is written into the page as it came: a JPEG its own bytes, described, the text kept', async () => {
    const [page] = await pageNamesOf(objectsPdf());
    const { picture, pictures } = await pictureOf(TINY_JPEG, 'jpeg');
    const written = await rewritten(
      objectsPdf(),
      [],
      [
        {
          page: page!,
          name: NAME,
          box: [400, 100, 480, 140],
          place: { moveX: 10 },
          picture,
          alt: 'Een blauwe rechthoek — één',
        },
      ],
      pictures,
    );
    expect(written.objects).toEqual({ count: 1, lost: 0 });
    reader.open(written.bytes);
    const objects = reader.pageObjects(0)!.objects;
    expect(objects).toHaveLength(3);
    expect(objects[2]).toEqual({
      name: 'o:3',
      kind: 'picture',
      bounds: [410, 100, 490, 140],
      alt: 'Een blauwe rechthoek — één',
    });
    expect(reader.objectPicture(0, 3)).toEqual({ type: 'image/jpeg', bytes: TINY_JPEG });
    expect(reader.pageText(0)!.text).toContain(OBJECTS_LINE);
    reader.close();
  });

  it('is written without what a photo’s camera wrote beside its picture', async () => {
    const [page] = await pageNamesOf(objectsPdf());
    const { picture, pictures } = await pictureOf(phonePhoto(), 'jpeg');
    const added = {
      page: page!,
      name: NAME,
      box: [400, 100, 480, 140],
      place: {},
      picture,
    } as const;
    const written = await rewritten(objectsPdf(), [], [added], pictures);
    expect(written.objects).toEqual({ count: 1, lost: 0 });
    expect(toldBy(written.bytes)).toEqual([]);
  });

  it('counts a picture whose page is gone as lost', async () => {
    const { picture, pictures } = await pictureOf(GREEN, 'png');
    const written = await rewritten(
      objectsPdf(),
      [],
      [{ page: 'p:999', name: NAME, box: [400, 100, 480, 140], place: {}, picture }],
      pictures,
    );
    expect(written).toMatchObject({ count: 0, objects: { count: 0, lost: 1 } });
    expect(written.bytes).toEqual(objectsPdf());
  });
});

describe('a picture cropped', () => {
  // objects.md "Pictures": Crop. A picture added is cut as one of the file is; its bytes and description are kept.
  it('writes an added JPEG cut, its own bytes kept, described', async () => {
    const [page] = await pageNamesOf(objectsPdf());
    const { picture, pictures } = await pictureOf(TINY_JPEG, 'jpeg');
    const written = await rewritten(
      objectsPdf(),
      [],
      [
        {
          page: page!,
          name: NAME,
          box: [400, 100, 480, 140],
          place: { cropRight: 0.5 },
          picture,
          alt: 'Half a picture',
        },
      ],
      pictures,
    );
    reader.open(written.bytes);
    expect(reader.pageObjects(0)!.objects[2]).toEqual({
      name: 'o:3',
      kind: 'picture',
      bounds: [400, 100, 440, 140],
      alt: 'Half a picture',
    });
    expect(reader.objectPicture(0, 3)).toEqual({ type: 'image/jpeg', bytes: TINY_JPEG });
    reader.close();
  });

  it('keeps a tagged Figure’s description and the picture put in its place', async () => {
    const [page] = await pageNamesOf(taggedPicturePdf());
    const { picture, pictures } = await pictureOf(GREEN, 'png');
    const written = await rewritten(
      taggedPicturePdf(),
      [{ page: page!, object: ObjectName.of(0), place: { cropTop: 0.5 }, picture }],
      [],
      pictures,
    );
    reader.open(written.bytes);
    expect(reader.pageObjects(0)!.objects).toEqual([
      { name: 'o:0', kind: 'picture', bounds: [300, 600, 420, 640], alt: 'A blue square' },
    ]);
    expect(pixelAt({ x: 360, y: 620 })).toEqual([0, 200, 0]);
    expect(pixelAt({ x: 360, y: 660 })).toEqual([255, 255, 255]);
    reader.close();
  });
});

describe('a picture of the file', () => {
  it('draws another picture in its place and bounds, and writes it so', async () => {
    const [page] = await pageNamesOf(objectsPdf());
    const { picture, pictures } = await pictureOf(GREEN, 'png');
    reader.open(objectsPdf());
    reader.showObjectEdits([{ page: 0, object: BLUE, place: {}, picture }], [], pictures);
    expect(pixelAt({ x: 360, y: 640 })).toEqual([0, 200, 0]);
    reader.close();
    const written = await rewritten(
      objectsPdf(),
      [{ page: page!, object: ObjectName.of(BLUE), place: {}, picture }],
      [],
      pictures,
    );
    reader.open(written.bytes);
    expect(reader.pageObjects(0)!.objects[1]).toMatchObject({
      kind: 'picture',
      bounds: [300, 600, 420, 680],
    });
    const saved = reader.objectPicture(0, 1);
    expect(saved).toMatchObject({ type: 'rgba', width: 4, height: 2 });
    expect([...(saved as { pixels: Uint8Array }).pixels.slice(0, 4)]).toEqual([0, 200, 0, 255]);
    reader.close();
  });

  it('is described in a Span of its own, read back', async () => {
    const [page] = await pageNamesOf(objectsPdf());
    const written = await rewritten(
      objectsPdf(),
      [{ page: page!, object: ObjectName.of(BLUE), place: {}, alt: 'A blue square' }],
      [],
      new Map(),
    );
    reader.open(written.bytes);
    expect(reader.pageObjects(0)!.objects[1]).toMatchObject({ alt: 'A blue square' });
    reader.close();
  });

  it('reads its tagged Figure’s description, and takes a new one on its marked content', async () => {
    reader.open(taggedPicturePdf());
    expect(reader.pageObjects(0)!.objects).toEqual([
      { name: 'o:0', kind: 'picture', bounds: [300, 600, 420, 680], alt: 'A blue square' },
    ]);
    reader.close();
    const [page] = await pageNamesOf(taggedPicturePdf());
    const written = await rewritten(
      taggedPicturePdf(),
      [{ page: page!, object: ObjectName.of(0), place: {}, alt: 'A square of blue' }],
      [],
      new Map(),
    );
    reader.open(written.bytes);
    expect(reader.pageObjects(0)!.objects[0]).toMatchObject({ alt: 'A square of blue' });
    reader.close();
  });

  it('is saved as the file holds it; a shape or an index past the page saves nothing', () => {
    reader.open(objectsPdf());
    expect(reader.objectPicture(0, BLUE)).toMatchObject({ type: 'rgba', width: 2, height: 2 });
    expect(reader.objectPicture(0, 0)).toBeNull();
    expect(reader.objectPicture(0, 99)).toBeNull();
    expect(reader.objectPicture(0, -1)).toBeNull();
    reader.close();
  });
});

describe('a picture’s edits in the live changes', () => {
  it('adds, describes, replaces and deletes a picture, each taken back', async () => {
    const doc = new Y.Doc();
    const [page] = await pageNamesOf(objectsPdf());
    const { picture } = await pictureOf(GREEN, 'png');
    const { picture: other } = await pictureOf(TINY_JPEG, 'jpeg');
    const name = AddedName.fresh();
    PdfChange.apply(doc, PdfChange.addPicture(page!, name, AddedPicture.of(picture, [1, 2, 3, 4])));
    const describe = PdfChange.describeObject(page!, name, {}, 'A chart')!;
    const undescribe = PdfChange.inverse(doc, describe)!;
    PdfChange.apply(doc, describe);
    PdfChange.apply(doc, PdfChange.replacePicture(page!, name, { picture }, other)!);
    PdfChange.apply(doc, PdfChange.placeObject(page!, name, {}, { moveX: 4 })!);
    expect(PdfLiveChanges.addedPictures(doc)).toEqual([
      { page, name, picture: other, box: [1, 2, 3, 4], place: { moveX: 4 }, alt: 'A chart' },
    ]);
    expect(PdfLiveChanges.objectEdits(doc)).toEqual([]);
    expect(PdfLiveChanges.rewrites(doc)).toBe(true);
    expect(pdfDigest(doc).blobKeys).toEqual([other.key]);
    PdfChange.apply(doc, undescribe);
    expect(PdfLiveChanges.addedPictures(doc)[0]).not.toHaveProperty('alt');
    PdfChange.apply(doc, PdfChange.removeAddedObject(page!, name));
    expect(PdfLiveChanges.addedPictures(doc)).toEqual([]);
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
  });

  it('describes and replaces a picture of the file, put whole where it has no entry', async () => {
    const doc = new Y.Doc();
    const [page] = await pageNamesOf(objectsPdf());
    const { picture } = await pictureOf(GREEN, 'png');
    const name = ObjectName.of(BLUE);
    PdfChange.apply(doc, PdfChange.describeObject(page!, name, null, 'A blue square')!);
    PdfChange.apply(doc, PdfChange.replacePicture(page!, name, { alt: 'A blue square' }, picture)!);
    expect(PdfLiveChanges.objectEdits(doc)).toEqual([
      { page, object: name, place: {}, alt: 'A blue square', picture },
    ]);
    expect(pdfDigest(doc).blobKeys).toEqual([picture.key]);
    expect(PdfChange.describeObject(page!, name, { alt: 'A blue square' }, 'A blue square')).toBe(
      null,
    );
    expect(PdfChange.describeObject(page!, name, null, '')).toBeNull();
    expect(PdfChange.replacePicture(page!, name, { picture }, picture)).toBeNull();
    expect(PdfChange.describeObject(page!, name, { alt: 'x' }, '')).toEqual({
      root: 'objects',
      id: `${page}/${name}`,
      set: {},
      unset: ['alt'],
    });
  });

  it('reads an entry whose description or picture is malformed as no edit', async () => {
    const doc = new Y.Doc();
    const [page] = await pageNamesOf(objectsPdf());
    const id = `${page}/o:1`;
    PdfChange.apply(doc, { root: 'objects', id, put: { kind: 'object', alt: 7 } });
    expect(PdfLiveChanges.objectEdits(doc)).toEqual([]);
    PdfChange.apply(doc, { root: 'objects', id, put: { kind: 'object', picture: { key: 'x' } } });
    expect(PdfLiveChanges.objectEdits(doc)).toEqual([]);
  });
});

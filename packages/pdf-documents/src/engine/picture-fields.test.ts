// fields.md "Picture fields" (which push buttons ask for a picture; the picture placed whole and centred in each of the
// field's places; emptied, no face; every reader draws it from a copy, a picture not read leaving the field as the
// file drew it), "In the file" (its face and `MK` `I` written; a picture given a field that is no picture field is not
// written), "Telemetry and observability" (field-pictures-drawn).
import { beforeAll, describe, expect, it } from 'vitest';
import { PDF } from '@libpdf/core';
import type { BlobKey } from '@livedoc/document';
import type { PageBitmap, PdfEngine } from '../engine-contract';
import type { FieldPicture, FieldValue } from '../field-value';
import { PdfChange } from '../pdf-change';
import { PdfLiveChanges } from '../live-changes';
import { PageView } from '../page-view';
import { fillablePdf, picturePdf, pngOf, readerWasm, TINY_JPEG } from '../testing/fixtures';
import { createPdfEngine } from './index';
import { fittedIn, pictureFieldsOf } from './picture-fields';

let engine: PdfEngine;
const logged: string[] = [];

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
});

const RED_KEY = 'a'.repeat(64) as BlobKey;
const JPEG_KEY = 'b'.repeat(64) as BlobKey;
// Twice as wide as tall: fitted in the photo's 200 by 140 box, it is 200 by 100, from 20 above the box's foot.
const red: FieldPicture = { key: RED_KEY, type: 'png', width: 4, height: 2 };
const blue: FieldPicture = { key: JPEG_KEY, type: 'jpeg', width: 4, height: 2 };
const pictures = new Map<string, Uint8Array>([
  [RED_KEY, pngOf(4, 2, [255, 0, 0, 255])],
  [JPEG_KEY, TINY_JPEG],
]);
const pictured = (field: string, picture?: FieldPicture): FieldValue => ({
  field,
  value: '',
  by: 'Ada',
  at: 1,
  ...(picture ? { picture } : {}),
});

/** The colour of the page at a point of it (page points). */
function colourAt(bitmap: PageBitmap, x: number, y: number): number[] {
  const at = PageView.toView(bitmap.toView, { x, y });
  const n = (Math.round(at.y) * bitmap.width + Math.round(at.x)) * 4;
  return [...bitmap.rgba.slice(n, n + 3)];
}
const RED = [255, 0, 0];
const WHITE = [255, 255, 255];
// The grey the file draws the photo's face in.
const GREY = [153, 153, 153];

describe('which fields are picture fields', () => {
  it('reads a push button that shows its icon and asks for one as a picture field, in each place', async () => {
    await engine.open(picturePdf());
    const types = new Map((await engine.fields(0)).map((field) => [field.name, field.type]));
    expect(Object.fromEntries(types)).toEqual({
      photo: 'picture',
      badge: 'picture',
      logo: 'button',
      print: 'button',
    });
    expect((await engine.fields(0)).filter((field) => field.name === 'badge')).toHaveLength(2);
  });

  it('finds none in a file without picture fields, or with no writer', async () => {
    expect(pictureFieldsOf(await PDF.load(fillablePdf()))).toEqual(new Set());
    expect(pictureFieldsOf(null)).toEqual(new Set());
  });
});

describe('fitting a picture in a box', () => {
  it('draws it whole, as large as the box allows, its shape kept and centred', () => {
    expect(fittedIn({ width: 200, height: 140 }, { width: 4, height: 2 })).toEqual({
      scale: 50,
      x: 0,
      y: 20,
    });
    expect(fittedIn({ width: 100, height: 100 }, { width: 1, height: 2 })).toEqual({
      scale: 50,
      x: 25,
      y: 0,
    });
  });
});

describe('drawing a picture field’s value', () => {
  it('draws the picture fitted in the field’s box, on every page drawn, and the file’s face again once taken back', async () => {
    await engine.open(picturePdf());
    expect(colourAt((await engine.drawPage(0, 1))!, 172, 630)).toEqual(GREY);
    expect(await engine.showFieldValues([pictured('photo', red)], pictures)).toBe(0);
    const page = (await engine.drawPage(0, 1))!;
    expect(colourAt(page, 172, 630)).toEqual(RED);
    // Above and below the picture, within the box: no face.
    expect(colourAt(page, 172, 690)).toEqual(WHITE);
    expect(colourAt(page, 172, 570)).toEqual(WHITE);
    await engine.showFieldValues([]);
    expect(colourAt((await engine.drawPage(0, 1))!, 172, 630)).toEqual(GREY);
  });

  it('draws a JPEG in each of a field’s places', async () => {
    await engine.open(picturePdf());
    await engine.showFieldValues([pictured('badge', blue)], pictures);
    const page = (await engine.drawPage(0, 1))!;
    for (const y of [650, 500]) expect(colourAt(page, 370, y)[2]).toBeGreaterThan(150);
  });

  it('shows no face for a picture field emptied', async () => {
    await engine.open(picturePdf());
    await engine.showFieldValues([pictured('photo')], pictures);
    expect(colourAt((await engine.drawPage(0, 1))!, 172, 630)).toEqual(WHITE);
  });

  it('leaves the field as the file drew it while its picture is not read, and logs it', async () => {
    await engine.open(picturePdf());
    logged.length = 0;
    await engine.showFieldValues([pictured('photo', red)]);
    expect(colourAt((await engine.drawPage(0, 1))!, 172, 630)).toEqual(GREY);
    expect(logged).toContain('[pdf] field-pictures-drawn count=1 missing=1');
  });

  it('refuses a picture given a field that is no picture field', async () => {
    await engine.open(picturePdf());
    expect(await engine.showFieldValues([pictured('logo', red)], pictures)).toBe(1);
  });

  it('draws pictures from a copy that is no layer view', async () => {
    await engine.open(picturePdf());
    await engine.showFieldValues([pictured('photo', red)], pictures);
    expect(await engine.layerView([])).toBe(false);
  });
});

describe('a picture field in the bake', () => {
  const baked = async (values: readonly FieldValue[], given = pictures) => {
    const changes = PdfLiveChanges.load();
    for (const value of values) PdfChange.apply(changes, PdfChange.fill(value));
    return engine.bake(PdfLiveChanges.encode(changes), given);
  };

  it('writes the picture as the field’s face and icon, so the file shows it in any reader', async () => {
    await engine.open(picturePdf());
    const result = await baked([pictured('photo', red)]);
    if (!result.ok) throw new Error(result.refusal);
    expect(result.fieldsLost).toBe(0);
    const pdf = await PDF.load(result.bytes);
    const widget = pdf
      .getForm()!
      .getButtons()
      .find((button) => button.name === 'photo')!;
    expect(widget.getWidgets()[0]!.dict.getDict('MK')?.get('I')).toBeDefined();
    await engine.open(result.bytes);
    expect(colourAt((await engine.drawPage(0, 1))!, 172, 630)).toEqual(RED);
  });

  it('writes an emptied picture field as an empty face and no icon', async () => {
    await engine.open(picturePdf());
    const result = await baked([pictured('photo')]);
    if (!result.ok) throw new Error(result.refusal);
    await engine.open(result.bytes);
    expect(colourAt((await engine.drawPage(0, 1))!, 172, 630)).toEqual(WHITE);
  });

  it('counts a picture given a field that is no picture field as not written', async () => {
    await engine.open(picturePdf());
    const result = await baked([pictured('logo', red)]);
    expect(result.ok && result.fieldsLost).toBe(1);
  });

  it('refuses a bake whose picture is not handed in, or is not what it says', async () => {
    await engine.open(picturePdf());
    expect(await baked([pictured('photo', red)], new Map())).toEqual({
      ok: false,
      refusal: 'pictures-unavailable',
    });
    expect(await baked([pictured('photo', red)], new Map([[RED_KEY, TINY_JPEG]]))).toEqual({
      ok: false,
      refusal: 'pictures-unavailable',
    });
  });
});

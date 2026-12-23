// docs/specs/035-pdf-documents/organising-pages.md "Scaling a page's content": what is on a page scaled with it, drawn
// as it was at another size; its marks, fields and links where they now stand; and all that leads to it, measures it
// or says where something on it stands, led with it.
import { PDF, PdfArray, PdfDict, PdfNumber, PdfRef, PdfString, type PdfObject } from '@libpdf/core';
import { beforeAll, describe, expect, it } from 'vitest';
import type { PageBitmap, PdfEngine } from '../engine-contract';
import type { Box } from '../mark';
import { PageScale } from '../page-scale';
import { protectedPdf, readerWasm, textPdf, pageTextsOf } from '../testing/fixtures';
import { SCALING_PAGE, scalingPdf } from '../testing/scaling';
import { createPdfEngine } from './index';
import { scalePages } from './scale-pages';
import { statesOf } from './scale-content';

let engine: PdfEngine;
let half: Uint8Array;

/** Half the page, centred on it: a page of 300 by 400. */
const HALF = PageScale.fit(SCALING_PAGE, [300, 400], 0)!;

/** A value of the file with its numbers, names and words plain, a reference as its object's number. */
function plain(pdf: PDF, read: PdfObject | null | undefined): unknown {
  if (read instanceof PdfNumber) return read.value;
  if (read instanceof PdfString) return read.asString();
  if (read instanceof PdfArray) return read.toArray().map((each) => plain(pdf, each));
  if (read instanceof PdfDict)
    return Object.fromEntries([...read].map(([key, each]) => [key.value, plain(pdf, each)]));
  return read && 'value' in read ? read.value : read instanceof PdfRef ? read.objectNumber : null;
}

const pageOf = (pdf: PDF, at = 0) => pdf.getPages()[at]!.dict;

/** The objects of the file whose entries `is` finds, plain: a save numbers its objects anew. */
function found(pdf: PDF, is: (dict: PdfDict) => boolean): Record<string, unknown>[] {
  return Array.from({ length: 60 }, (_, at) => pdf.getObject(PdfRef.of(at + 1)))
    .filter((each): each is PdfDict => each instanceof PdfDict && is(each))
    .map((each) => plain(pdf, each) as Record<string, unknown>);
}

const kindIs = (kind: string) => (dict: PdfDict) => dict.getName('Type')?.value === kind;

/** A page's marks and fields by their names, each entry plain. */
async function marksOf(
  bytes: Uint8Array,
  at = 0,
): Promise<Record<string, Record<string, unknown>>> {
  const pdf = await PDF.load(bytes.slice());
  const list = pageOf(pdf, at).getArray('Annots', (ref) => pdf.getObject(ref))!;
  return Object.fromEntries(
    list.toArray().map((entry, place) => {
      const dict = (entry instanceof PdfRef ? pdf.getObject(entry) : entry) as PdfDict;
      const name = dict.getString('NM') ?? dict.getString('T');
      return [name?.asString() ?? `at ${place}`, plain(pdf, dict) as Record<string, unknown>];
    }),
  );
}

async function drawn(bytes: Uint8Array, index: number, scale: number): Promise<PageBitmap> {
  await engine.open(bytes.slice());
  return (await engine.drawPage(index, scale))!;
}

/** The share of pixels two pictures of one size differ on, past a colour distance. */
function apart(one: PageBitmap, other: PageBitmap, past = 0.3): number {
  expect([one.width, one.height]).toEqual([other.width, other.height]);
  let differ = 0;
  for (let at = 0; at < one.rgba.length; at += 4) {
    const far = Math.hypot(
      one.rgba[at]! - other.rgba[at]!,
      one.rgba[at + 1]! - other.rgba[at + 1]!,
      one.rgba[at + 2]! - other.rgba[at + 2]!,
    );
    if (far > past * 255) differ += 1;
  }
  return differ / (one.rgba.length / 4);
}

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm() });
  half = (await scalePages(scalingPdf(), [{ page: 0, to: HALF }], null))!.bytes;
});

describe('scalePages', () => {
  it('draws the page as it was, at another size: patterns, gradients, forms, masks, marks and fields', async () => {
    // A note keeps its size, so it is drawn larger on a page looked at closer: hidden in both.
    const before = await drawn(scalingPdf(false), 0, 1);
    const scaled = await scalePages(scalingPdf(false), [{ page: 0, to: HALF }], null);
    const after = await drawn(scaled!.bytes, 0, 2);
    // Edges alone: each size smooths them its own way.
    expect(apart(before, after)).toBeLessThan(0.003);
    // And nothing by much but a field’s border, which stays a whole point wide: a pattern’s cells lie where they lay.
    expect(apart(before, after, 0.8)).toBeLessThan(0.0015);
  });

  it('gives the page its new sheet and crop box, and its other boxes with the content, cut to it', async () => {
    const page = pageOf(await PDF.load(half.slice()));
    const boxOf = (key: string) =>
      page
        .getArray(key)
        ?.toArray()
        .map((side) => plain({} as PDF, side));
    expect(boxOf('MediaBox')).toEqual([150, 200, 450, 600]);
    expect(boxOf('CropBox')).toEqual([150, 200, 450, 600]);
    expect(boxOf('TrimBox')).toEqual([160, 210, 440, 590]);
    expect(boxOf('BleedBox')).toEqual([150, 200, 450, 600]);
    expect(page.has('Thumb')).toBe(false);
  });

  it('scales each mark: where it stands, its points, its line and its words', async () => {
    const marks = await marksOf(half);
    expect(marks['highlight']).toMatchObject({
      Rect: [170, 415, 290, 435],
      QuadPoints: [170, 435, 290, 435, 170, 415, 290, 415],
    });
    expect(marks['highlight']).not.toHaveProperty('BS');
    expect(marks['ink']).toMatchObject({
      InkList: [[300, 300, 325, 330, 350, 300]],
      BS: { W: 2 },
    });
    expect(marks['line']).toMatchObject({
      L: [300, 280, 360, 280],
      Border: [0, 0, 1, [3, 1.5]],
      LL: 5,
      LLE: 2,
    });
    // A mark that says no line is drawn with one a point wide: half of that now.
    expect(marks['polygon']).toMatchObject({
      Vertices: [370, 270, 430, 270, 400, 330],
      BS: { W: 0.5 },
    });
    expect(marks['words']).toMatchObject({
      Rect: [170, 300, 280, 340],
      DA: '/Helv 6 Tf 0 g',
      DS: 'font: Helvetica 6pt; -livedoc-comb: 12pt',
      RC: '<p style="font-size:6pt">Twelve 12pt points</p>',
      RD: [5, 2.5, 5, 2.5],
      CL: [280, 320, 300, 320],
      BS: { W: 0.5, D: [1.5, 1] },
    });
  });

  it('keeps the size of a note, and of a mark that does not zoom, its top left corner moved', async () => {
    const marks = await marksOf(half);
    expect(marks['note']?.Rect).toEqual([410, 540, 430, 560]);
    expect(marks['pinned']?.Rect).toEqual([410, 520, 430, 540]);
  });

  it('scales each field and the size it takes from its parent or its form, but one that sizes itself', async () => {
    const marks = await marksOf(half);
    expect(marks['form']).toMatchObject({ Rect: [170, 260, 250, 270], DA: '/Helv 5 Tf 0 g' });
    expect(marks['itself']).toMatchObject({ DA: '/Helv 0 Tf 0 g', BS: { W: 1 } });
    expect(marks['form']).not.toHaveProperty('BS');
    const place = Object.values(marks).find(
      (each) => each.T === undefined && each.Subtype === 'Widget',
    );
    expect(place).toMatchObject({ Rect: [170, 280, 250, 290], DA: '/Helv 7 Tf 0 g' });
    // The field's place on the other page is as it was.
    const other = Object.values(await marksOf(half, 1)).find(
      (each) => each.T === undefined && each.Subtype === 'Widget',
    );
    expect(other).toMatchObject({ Rect: [40, 160, 200, 180] });
    expect(other).not.toHaveProperty('DA');
  });

  it('leads links, bookmarks, named places and the open action to where the spot now is', async () => {
    const pdf = await PDF.load(half.slice());
    const catalog = plain(pdf, pdf.getCatalog()) as Record<string, unknown>;
    const [one, two] = pdf.getPages().map((page) => page.ref.objectNumber);
    expect(catalog.OpenAction).toEqual([one, 'FitR', 200, 300, 300, 400]);
    expect(catalog).toHaveProperty('Dests.Old', [one, 'FitH', 550]);
    // What a destination leaves to the reader stays left to it, its zoom with it.
    expect(catalog).toHaveProperty('Names.Dests.Names[1].D', [one, 'XYZ', 170, null, 2]);
    const marks = await marksOf(half);
    expect(marks['link']).toMatchObject({ A: { D: [one, 'XYZ', 170, 580, 0] }, BS: { W: 0.5 } });
    const others = Object.values(await marksOf(half, 1));
    expect(others.find((each) => each.Dest)?.Dest).toEqual([one, 'FitV', 300]);
    const [bookmark] = found(pdf, (dict) => dict.getString('Title')?.asString() === 'Drawing');
    expect(bookmark).toHaveProperty('A.D', [one, 'FitBH', 520]);
    // One that leads to a page not scaled is as it was.
    expect(bookmark).toHaveProperty('A.Next.D', [two, 'XYZ', 10, 20, 0]);
  });

  it('keeps what is measured on the page true, and says where its figure and its article stand', async () => {
    const pdf = await PDF.load(half.slice());
    const page = plain(pdf, pageOf(pdf)) as Record<string, unknown>;
    expect(page).toMatchObject({
      VP: [{ BBox: [170, 360, 270, 400], Measure: { X: [{ U: 'm', C: 0.1 }], D: [{ C: 1 }] } }],
    });
    expect(found(pdf, kindIs('Bead'))[0]?.R).toEqual([170, 360, 270, 440]);
    const two = pdf.getPages()[1]!.ref.objectNumber;
    const elements = found(pdf, kindIs('StructElem'));
    const other = elements.find((each) => each.Pg === two);
    const figure = elements.find((each) => each !== other);
    expect(figure?.A).toEqual([
      { O: 'Layout', BBox: [250, 520, 330, 580], Width: 80, Placement: 'Block' },
      0,
      { O: 'Table', RowSpan: 2 },
    ]);
    expect(other).toHaveProperty('A.BBox', [0, 0, 10, 10]);
  });

  it('leaves the pages not chosen, and the bytes handed in, as they were', async () => {
    const file = scalingPdf();
    const before = file.slice();
    const scaled = (await scalePages(file, [{ page: 1, to: HALF }], null))!;
    expect(file).toEqual(before);
    expect(apart(await drawn(before, 0, 1), await drawn(scaled.bytes, 0, 1), 0)).toBe(0);
    expect(scaled).toMatchObject({ marks: 2, patterns: 2 });
  });

  it('cuts the content to what was shown where the page shows more, and never where it does not', async () => {
    const pdf = await PDF.load(await textPdf(1));
    const page = pdf.getPages()[0]!;
    page.dict.set('CropBox', new PdfArray([100, 100, 300, 300].map((n) => PdfNumber.of(n))));
    const cropped = await pdf.save();
    const contents = async (size: readonly [number, number]) => {
      const shown: Box = [100, 100, 300, 300];
      const to = PageScale.fit(shown, size, 0)!;
      const scaled = (await scalePages(cropped, [{ page: 0, to }], null))!;
      const read = await PDF.load(scaled.bytes);
      const [first] = pageOf(read).getArray('Contents')!.toArray();
      const stream = read.getObject(first as PdfRef) as unknown as { getDecodedData(): Uint8Array };
      return new TextDecoder().decode(stream.getDecodedData());
    };
    expect(await contents([400, 400])).not.toContain('re W n');
    expect(await contents([800, 400])).toContain('100 100 200 200 re W n');
  });

  it('opens a protected file with its password, and is none for a file or a page it cannot read', async () => {
    const file = await protectedPdf({ userPassword: 'open sesame' });
    const to = PageScale.fit([0, 0, 612, 792], [306, 396], 0)!;
    const scaled = await scalePages(file, [{ page: 0, to }], 'open sesame');
    expect(scaled).not.toBeNull();
    expect(await scalePages(file, [{ page: 0, to }], 'wrong')).toBeNull();
    expect(await scalePages(new Uint8Array([1, 2, 3]), [{ page: 0, to }], null)).toBeNull();
    expect(await scalePages(scalingPdf(), [], null)).toBeNull();
    expect(await scalePages(scalingPdf(), [{ page: 9, to }], null)).toBeNull();
    expect(
      await scalePages(
        scalingPdf(),
        [
          { page: 0, to },
          { page: 0, to },
        ],
        null,
      ),
    ).toBeNull();
  });

  it('keeps the words, read in the order they were', async () => {
    const file = await textPdf(1);
    const to = PageScale.fit([0, 0, 612, 792], [306, 396], 0)!;
    const scaled = (await scalePages(file, [{ page: 0, to }], null))!;
    expect(await pageTextsOf(scaled.bytes)).toEqual(await pageTextsOf(file));
  });
});

describe('statesOf', () => {
  const of = (content: string) => statesOf(new TextEncoder().encode(content));

  it('counts the states left open, and finds each closed though never opened', () => {
    expect(of('q 1 0 0 rg Q')).toEqual({ open: 0, surplus: [] });
    expect(of('q q Q')).toEqual({ open: 1, surplus: [] });
    expect(of('Q q Q Q')).toEqual({ open: 0, surplus: [0, 6] });
  });

  it('reads none in a string, a comment or an inline picture', () => {
    expect(of('(Q Q) Tj % Q\nBI /W 1 ID Q Q EI q')).toEqual({ open: 1, surplus: [] });
  });
});

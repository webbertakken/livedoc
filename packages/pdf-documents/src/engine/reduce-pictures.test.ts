// document-tools.md "Balanced, in the file": pictures above 1.5 times 150 dpi made 150 dpi, a photograph as JPEG and
// any other with Flate; one drawn larger elsewhere judged there; black and white left as it is; a rewrite kept only
// where it is smaller; the page still drawing every picture.
import { PdfDict, PdfRef, PdfStream, type PDF } from '@libpdf/core';
import { encode } from 'jpeg-js';
import { REDUCE_PRESET_SETTINGS } from '../reduce-settings';
import { beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine } from '../engine-contract';
import { balancedPdf, readerWasm } from '../testing/fixtures';
import { pdfEngineOver } from './engine';
import { picturesToRewrite, targetsOf, type JpegEncode } from './reduce-pictures';
import { startReader, type Pdfium } from './reader';
import { openWriter } from './writer';

let pdfium: Pdfium;
beforeAll(async () => {
  pdfium = await startReader(readerWasm());
});

const BALANCED = targetsOf(REDUCE_PRESET_SETTINGS.balanced);
const jpeg: JpegEncode = async (rgba, width, height, quality) =>
  new Uint8Array(encode({ data: rgba, width, height }, quality).data);

/** Each picture of the page by its name: its size, its filter and its colours. */
async function picturesOf(bytes: Uint8Array) {
  const pdf: PDF = (await openWriter(bytes, null))!;
  const resolve = (value: unknown) =>
    (value instanceof PdfRef ? pdf.getObject(value) : value) as PdfDict;
  const objects = resolve(resolve(pdf.getPages()[0]!.dict.get('Resources')).get('XObject'));
  return Object.fromEntries(
    [...objects].map(([name, ref]) => {
      const stream = resolve(ref) as PdfStream;
      return [
        name.value,
        {
          width: stream.getNumber('Width')?.value,
          filter: stream.getName('Filter')?.value,
          space: stream.getName('ColorSpace')?.value,
        },
      ];
    }),
  );
}

describe('the pictures Balanced rewrites', () => {
  it('downsamples a photograph and a chart above the resolution, a photograph as JPEG, the chart with Flate', async () => {
    const rewrites = (await picturesToRewrite(pdfium, balancedPdf(), null, BALANCED, jpeg))!;
    const made = [...rewrites.values()].map(({ width, height, grey, jpeg }) => ({
      width,
      height,
      grey,
      jpeg,
    }));
    expect(made).toEqual(
      expect.arrayContaining([
        { width: 150, height: 150, grey: false, jpeg: true },
        { width: 150, height: 150, grey: false, jpeg: false },
        { width: 64, height: 64, grey: false, jpeg: true },
      ]),
    );
    // Black and white is left as it is.
    expect(rewrites.size).toBe(3);
  });

  it('judges a picture where it is drawn largest', async () => {
    // The photograph drawn 200 points across too: 108 dpi there, so it is not downsampled, only made a JPEG.
    const rewrites = (await picturesToRewrite(pdfium, balancedPdf(200), null, BALANCED, jpeg))!;
    expect([...rewrites.values()].filter((each) => each.width === 300)).toEqual([
      expect.objectContaining({ jpeg: true }),
    ]);
  });

  it('writes a photograph with Flate where nothing encodes a JPEG, and leaves one not downsampled', async () => {
    const rewrites = (await picturesToRewrite(pdfium, balancedPdf(), null, BALANCED, null))!;
    expect([...rewrites.values()].map((each) => [each.width, each.jpeg])).toEqual([
      [150, false],
      [150, false],
    ]);
  });

  it('answers none for a file the reader cannot open', async () => {
    expect(
      await picturesToRewrite(pdfium, new TextEncoder().encode('no pdf'), null, BALANCED, jpeg),
    ).toBeNull();
  });
});

describe('reducing a file, Balanced', () => {
  const engine = (encoder: JpegEncode | null): PdfEngine =>
    pdfEngineOver(pdfium, undefined, () => {}, null, encoder);

  it('writes the pictures smaller, each where the page draws it', async () => {
    const before = balancedPdf();
    const reduced = (await engine(jpeg).reduceSize(before, REDUCE_PRESET_SETTINGS.balanced))!;
    expect(reduced.pictures).toBe(3);
    expect(reduced.bytes.length).toBeLessThan(before.length / 10);
    expect(await picturesOf(reduced.bytes)).toEqual({
      Photo: { width: 150, filter: 'DCTDecode', space: 'DeviceRGB' },
      Chart: { width: 150, filter: 'FlateDecode', space: 'DeviceRGB' },
      Mono: { width: 304, filter: 'ASCIIHexDecode', space: 'DeviceGray' },
      Small: { width: 64, filter: 'DCTDecode', space: 'DeviceRGB' },
    });
    const reopened = engine(jpeg);
    expect((await reopened.open(reduced.bytes)).ok).toBe(true);
    // Each decodes again, its middle pixel the colour it was: the chart's blue at its left.
    const read = (await reopened.pagePictures(0))!.pictures;
    expect(read.map((each) => [each.width, each.picture !== null])).toEqual([
      [150, true],
      [150, true],
      [304, true],
      [64, true],
    ]);
    const chart = read[1]!.picture!;
    if (chart.type !== 'rgba') throw new Error(chart.type);
    expect([...chart.pixels.slice((75 * 150 + 10) * 4, (75 * 150 + 10) * 4 + 3)]).toEqual([
      51, 102, 204,
    ]);
  });

  // document-tools.md "Smallest, in the file": the same at 96 dpi.
  it('downsamples to 96 dpi for Smallest', async () => {
    const reduced = (await engine(jpeg).reduceSize(
      balancedPdf(),
      REDUCE_PRESET_SETTINGS.smallest,
    ))!;
    const pictures = await picturesOf(reduced.bytes);
    expect([pictures.Photo!.width, pictures.Chart!.width, pictures.Small!.width]).toEqual([
      96, 96, 64,
    ]);
  });

  // document-tools.md "Advanced": black and white downsampled where asked, at one bit a pixel; colour left alone.
  it('downsamples black and white where Advanced asks, leaving colour as it is', async () => {
    const settings = {
      ...REDUCE_PRESET_SETTINGS.advanced,
      colour: { dpi: null, quality: 'high' as const },
      mono: 150,
    };
    const reduced = (await engine(jpeg).reduceSize(balancedPdf(), settings))!;
    const pictures = await picturesOf(reduced.bytes);
    expect(pictures.Mono).toEqual({ width: 152, filter: 'FlateDecode', space: 'DeviceGray' });
    expect(pictures.Photo).toEqual({ width: 300, filter: 'ASCIIHexDecode', space: 'DeviceRGB' });
    const reopened = engine(jpeg);
    expect((await reopened.open(reduced.bytes)).ok).toBe(true);
    const mono = (await reopened.pagePictures(0))!.pictures[2]!;
    expect([mono.width, mono.height, mono.picture !== null]).toEqual([152, 150, true]);
  });

  it('leaves every picture as it is for Light', async () => {
    const reduced = (await engine(jpeg).reduceSize(balancedPdf(), REDUCE_PRESET_SETTINGS.light))!;
    expect(reduced.pictures).toBe(0);
    expect((await picturesOf(reduced.bytes)).Photo).toEqual({
      width: 300,
      filter: 'ASCIIHexDecode',
      space: 'DeviceRGB',
    });
  });
});

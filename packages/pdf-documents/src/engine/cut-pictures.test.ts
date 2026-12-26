// redaction-and-protection.md "Cutting a picture to what shows": a picture the pages show only in part is found, and
// what does not show of it is taken out of its bytes and its masks, the page drawn as before; one shown whole anywhere
// is left as it is, and one that cannot be cut stops the removal.
import { PDF, PdfArray, PdfNumber, type PdfStream } from '@libpdf/core';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HiddenInformation,
  PICTURE_UNCUT,
  type HiddenRemoval,
  type HiddenRemoved,
} from '../hidden-information';
import {
  croppedPicturesPdf,
  FAX_STENCIL,
  pictureStreamsOf,
  RAMP,
  RAMP_PICTURE,
  RED_BLUE_JPEG,
} from '../testing/cropped-pictures';
import { pageContentsOf, readerWasm, TINY_JPEG } from '../testing/fixtures';
import { PICTURE_CUT_KEY } from './cut-pictures';
import { drawPage } from './draw-page';
import { startReader, type Pdfium } from './reader';
import { withReaderFile } from './reader-file';
import { pixelsOf } from './read-pictures';
import type { JpegEncode } from './reduce-pictures';
import { findHidden, removeHidden } from './remove-hidden';

let pdfium: Pdfium;
const lines: string[] = [];

beforeAll(async () => {
  pdfium = await startReader(readerWasm());
});

beforeEach(() => {
  lines.length = 0;
});

const CROPPED: HiddenRemoval = {
  kinds: new Set(['croppedContent']),
  marks: 'remove',
  keepTitle: true,
};

const removing = (bytes: Uint8Array, jpeg: JpegEncode | null = null) =>
  removeHidden(pdfium, bytes, CROPPED, null, { jpeg, log: (line) => lines.push(line) });

/** The file with its cropped-off content removed. */
async function remove(bytes: Uint8Array, jpeg: JpegEncode | null = null): Promise<HiddenRemoved> {
  const removed = await removing(bytes, jpeg);
  const file = HiddenInformation.file(removed);
  if (!file) throw new Error(removed === null ? 'not written' : 'a picture was not cut');
  return file;
}

const found = async (bytes: Uint8Array) => (await findHidden(pdfium, bytes, null))?.croppedContent;

/** Every page as the reader draws it, four pixels a point. */
const drawn = (bytes: Uint8Array) =>
  withReaderFile(pdfium, bytes, null, (file) =>
    Array.from({ length: file.count }, (_, at) => [...drawPage(file, at, 4)!.rgba]),
  );

/** The ramp's pixels as `[red, green]`, its column and row, read from a stream's own samples. */
const columnsAndRows = (stream: PdfStream) => {
  const data = stream.getDecodedData();
  const at = (x: number, y: number) => [
    (data[(y * 8 + x) * 3]! - 1) / 30,
    (data[(y * 8 + x) * 3 + 1]! - 1) / 30,
  ];
  return { at, all: Array.from({ length: 64 }, (_, n) => at(n % 8, Math.floor(n / 8))) };
};

const WHOLE_PAGE = 'q 100 0 0 100 0 0 cm /Pic Do Q';

describe('a picture that shows only in part', () => {
  it('is cropped-off content, found on its page', async () => {
    const pages = [
      { content: WHOLE_PAGE },
      { content: '', crop: '0 0 50 100' },
      { content: 'q 100 0 0 100 0 0 cm /Pic Do Q' },
    ];
    expect(await found(croppedPicturesPdf(pages))).toEqual({ count: 0, pages: [] });
    const cropped = croppedPicturesPdf([
      { content: '' },
      { content: WHOLE_PAGE, crop: '0 0 50 100' },
    ]);
    expect(await found(cropped)).toEqual({ count: 1, pages: [1] });
  });

  it('keeps what the crop box shows exactly, its colour space, and the page’s look', async () => {
    const bytes = croppedPicturesPdf([{ content: WHOLE_PAGE, crop: '0 50 50 100' }]);
    const removed = await remove(bytes);
    expect(lines).toEqual(['[pdf] pictures-cut count=1']);
    const [picture] = await pictureStreamsOf(removed.bytes);
    expect(picture!.getName('ColorSpace')?.value).toBe('DeviceRGB');
    const { at, all } = columnsAndRows(picture!);
    // The left four columns and the top four rows show; a pixel more is kept, for the picture's smoothing.
    for (let y = 0; y < 5; y += 1) for (let x = 0; x < 5; x += 1) expect(at(x, y)).toEqual([x, y]);
    for (const [column, row] of all) {
      expect(column).toBeLessThanOrEqual(4);
      expect(row).toBeLessThanOrEqual(4);
    }
    expect(drawn(removed.bytes)).toEqual(drawn(bytes));
    // Nothing of the file's bytes holds what was cut, and there is nothing left to find.
    expect(await found(removed.bytes)).toEqual({ count: 0, pages: [] });
  });

  it('is found again where less of it shows than it was cut to', async () => {
    const removed = await remove(croppedPicturesPdf([{ content: WHOLE_PAGE, crop: '0 0 50 100' }]));
    const pdf = await PDF.load(removed.bytes);
    pdf
      .getPages()[0]!
      .dict.set('CropBox', new PdfArray([0, 0, 20, 100].map((n) => PdfNumber.of(n))));
    const narrower = await pdf.save();
    expect(await found(narrower)).toEqual({ count: 1, pages: [0] });
    const { all } = columnsAndRows((await pictureStreamsOf((await remove(narrower)).bytes))[0]!);
    expect(Math.max(...all.map(([column]) => column!))).toBe(2);
  });

  it('is cut where the page’s content holds it itself, though an object holds the same bytes', async () => {
    const samples = RAMP.map((byte) => byte.toString(16).padStart(2, '0')).join('');
    const inline = `q 100 0 0 100 0 0 cm BI /W 8 /H 8 /CS /RGB /BPC 8 /F /AHx ID ${samples}> EI Q`;
    const bytes = croppedPicturesPdf([{ content: inline, crop: '0 0 50 100' }]);
    expect(await found(bytes)).toEqual({ count: 1, pages: [0] });
    const removed = await remove(bytes);
    const cut = (await pictureStreamsOf(removed.bytes)).find((stream) =>
      stream.has(PICTURE_CUT_KEY),
    )!;
    expect(Math.max(...columnsAndRows(cut).all.map(([column]) => column!))).toBe(4);
    expect(drawn(removed.bytes)).toEqual(drawn(bytes));
    expect((await pageContentsOf(removed.bytes))[0]).not.toContain('BI ');
  });

  it('is not cut where its page would no longer draw what stands beside it', async () => {
    const samples = RAMP.map((byte) => byte.toString(16).padStart(2, '0')).join('');
    const inline = `q 100 0 0 100 0 0 cm BI /W 8 /H 8 /CS /RGB /BPC 8 /F /AHx ID ${samples}> EI Q`;
    const beside = 'q 1 0 0 rg 10 10 20 20 re f Q';
    const bytes = croppedPicturesPdf([{ content: `${inline} ${beside}`, crop: '0 0 50 100' }]);
    // The reader writes the page without its last object: what it lost is seen, whatever it is.
    const generate = pdfium.FPDFPage_GenerateContent.bind(pdfium);
    const written = vi.spyOn(pdfium, 'FPDFPage_GenerateContent').mockImplementation((page) => {
      pdfium.FPDFPage_RemoveObject(page, pdfium.FPDFPage_GetObject(page, 1));
      return generate(page);
    });
    expect(await removing(bytes)).toBe(PICTURE_UNCUT);
    expect(lines).toContain('[pdf] page-lost again');
    written.mockRestore();
  });

  it('is cut to its own clip, turned and within a form as well', async () => {
    const bytes = croppedPicturesPdf([
      {
        // The form drawn a quarter turned, half of it shown by a clip; the picture fills the form.
        content: 'q 0 0 50 100 re W n q 0 100 -100 0 100 0 cm /Form Do Q Q',
      },
    ]);
    expect(await found(bytes)).toEqual({ count: 1, pages: [0] });
    const removed = await remove(bytes);
    const { all } = columnsAndRows((await pictureStreamsOf(removed.bytes))[0]!);
    // Turned a quarter anticlockwise, the page's left half is the picture's upper half.
    expect(Math.max(...all.map(([, row]) => row!))).toBe(4);
    expect(Math.max(...all.map(([column]) => column!))).toBe(7);
    expect(drawn(removed.bytes)).toEqual(drawn(bytes));
  });

  it('keeps what every place it is drawn shows', async () => {
    const halves = croppedPicturesPdf([
      { content: WHOLE_PAGE, crop: '0 0 25 100' },
      { content: WHOLE_PAGE, crop: '25 0 50 100' },
    ]);
    expect(await found(halves)).toEqual({ count: 2, pages: [0, 1] });
    const { all } = columnsAndRows((await pictureStreamsOf((await remove(halves)).bytes))[0]!);
    expect(Math.max(...all.map(([column]) => column!))).toBe(4);
    const whole = croppedPicturesPdf([
      { content: WHOLE_PAGE, crop: '0 0 25 100' },
      { content: WHOLE_PAGE },
    ]);
    expect(await found(whole)).toEqual({ count: 0, pages: [] });
  });

  it('is left whole where a mark draws it too', async () => {
    const bytes = croppedPicturesPdf([
      {
        content: WHOLE_PAGE,
        crop: '0 0 50 100',
        rest: '/Annots [<< /Type /Annot /Subtype /Stamp /Rect [0 0 20 20] /AP << /N 5 0 R >> >>]',
      },
    ]);
    expect(await found(bytes)).toEqual({ count: 0, pages: [] });
    const { all } = columnsAndRows((await pictureStreamsOf((await remove(bytes)).bytes))[0]!);
    expect(all.flat()).toEqual(RAMP.flatMap((n, at) => (at % 3 === 2 ? [] : [(n - 1) / 30])));
    expect(lines).toEqual([]);
  });

  it('has its soft mask cut with it, another picture’s use of the mask left alone', async () => {
    const mask = `<< /Type /XObject /Subtype /Image /Width 4 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /ASCIIHexDecode /Length 9 >>\nstream\n10203040>\nendstream`;
    const other = `<< ${RAMP_PICTURE.dict.replace('/Width 8 /Height 8', '/Width 1 /Height 1')} /SMask 6 0 R /Length 7 >>\nstream\n0a0b0c>\nendstream`;
    const bytes = croppedPicturesPdf(
      [
        {
          content: `${WHOLE_PAGE} q 10 0 0 10 0 0 cm /Other Do Q`,
          crop: '0 0 50 100',
        },
      ],
      { ...RAMP_PICTURE, dict: `${RAMP_PICTURE.dict} /SMask 6 0 R` },
      { more: [mask, other], names: '/Other 7 0 R' },
    );
    const removed = await remove(bytes);
    const masks = (await pictureStreamsOf(removed.bytes))
      .filter((stream) => stream.getName('ColorSpace')?.value === 'DeviceGray')
      .map((stream) => [...stream.getDecodedData()]);
    expect(masks).toHaveLength(2);
    expect(masks).toContainEqual([0x10, 0x20, 0x30, 0x30]);
    expect(masks).toContainEqual([0x10, 0x20, 0x30, 0x40]);
    expect(drawn(removed.bytes)).toEqual(drawn(bytes));
  });
});

describe('a picture of plain samples', () => {
  // The colour space, the bits a channel, and the samples of eight pixels in a row, each its own.
  const RUN = [1, 2, 3, 4, 5, 6, 7, 8];
  it.each([
    ['/DeviceGray', 8, RUN],
    ['/DeviceCMYK', 8, RUN.flatMap((n) => [n, 0, 0, n])],
    ['[/ICCBased 6 0 R]', 8, RUN.flatMap((n) => [n, n, 0])],
    ['[/CalRGB << /WhitePoint [0.95 1 1.09] >>]', 8, RUN.flatMap((n) => [n, n, 0])],
    [
      '[/Indexed /DeviceRGB 15 <0a0b0c0a0b0c0a0b0c0a0b0c0a0b0c0a0b0c0a0b0c0a0b0c0a0b0c0a0b0c0a0b0c0a0b0c0a0b0c0a0b0c0a0b0c0a0b0c>]',
      4,
      [0x12, 0x34, 0x56, 0x78],
    ],
    ['[/Separation /Gold /DeviceGray 7 0 R]', 8, RUN],
    ['[/DeviceN [/Gold /Silver] /DeviceGray 8 0 R]', 8, RUN.flatMap((n) => [n, 0])],
  ])('keeps the colours of %s', async (space, bits, samples) => {
    const tint = (inputs: number) =>
      `<< /FunctionType 4 /Domain [${'0 1 '.repeat(inputs)}] /Range [0 1] /Length 9 >>\nstream\n{${'pop '.repeat(inputs - 1).padEnd(7)}}\nendstream`;
    const bytes = croppedPicturesPdf(
      [{ content: WHOLE_PAGE, crop: '0 0 50 100' }],
      {
        dict: `/Type /XObject /Subtype /Image /Width 8 /Height 1 /ColorSpace ${space} /BitsPerComponent ${bits} /Filter /ASCIIHexDecode`,
        content: `${samples.map((n) => n.toString(16).padStart(2, '0')).join('')}>`,
      },
      { more: ['<< /N 3 /Length 0 >>\nstream\n\nendstream', tint(1), tint(2)] },
    );
    const removed = await remove(bytes);
    const [picture] = await pictureStreamsOf(removed.bytes);
    const cut = [...picture!.getDecodedData()];
    // Five of the eight pixels are kept, and the other three are the fifth again.
    const pixel = samples.length / 8;
    expect(cut.slice(0, 5 * pixel)).toEqual(samples.slice(0, 5 * pixel));
    if (pixel >= 1)
      expect(cut.slice(5 * pixel)).toEqual(
        Array.from({ length: 3 }, () => samples.slice(4 * pixel, 5 * pixel)).flat(),
      );
    else expect(cut).toEqual([0x12, 0x34, 0x55, 0x55]);
    expect(picture!.getNumber('BitsPerComponent')?.value).toBe(bits);
    expect(drawn(removed.bytes)).toEqual(drawn(bytes));
  });
});

describe('a picture the writer holds no plain samples of', () => {
  const pixelsIn = (bytes: Uint8Array) =>
    withReaderFile(pdfium, bytes, null, (file) =>
      file.withPage(0, (page) => pixelsOf(file, pdfium.FPDFPage_GetObject(page, 0))),
    )!;

  it('is decoded and, a photograph, written as a JPEG where one can be made', async () => {
    const bytes = croppedPicturesPdf([{ content: WHOLE_PAGE, crop: '0 0 40 100' }], RED_BLUE_JPEG);
    const jpeg = vi.fn<JpegEncode>(async () => TINY_JPEG);
    const made = await remove(bytes, jpeg);
    expect((await pictureStreamsOf(made.bytes))[0]!.getName('Filter')?.value).toBe('DCTDecode');
    const [rgba, width, height, quality] = jpeg.mock.calls[0]!;
    expect([width, height, quality]).toEqual([32, 16, 95]);
    // No pixel handed to the encoder is blue: the blue half was cropped off.
    const blue = (pixels: Uint8Array) =>
      pixels.some((n, at) => at % 4 === 2 && n > 150 && pixels[at - 2]! < 100);
    expect(blue(rgba)).toBe(false);
    // Without an encoder it is written without loss, and the page looks as it did.
    const plain = await remove(bytes);
    expect((await pictureStreamsOf(plain.bytes))[0]!.getName('Filter')?.value).toBe('FlateDecode');
    const read = pixelsIn(plain.bytes);
    expect(read?.type === 'rgba' && blue(read.pixels)).toBe(false);
    expect(drawn(plain.bytes)).toEqual(drawn(bytes));
  });

  it('keeps a fax’s stencil a stencil, its shown block as it was', async () => {
    const bytes = croppedPicturesPdf(
      [{ content: `1 0 0 rg ${WHOLE_PAGE}`, crop: '0 0 45 100' }],
      FAX_STENCIL,
    );
    const removed = await remove(bytes);
    const [stencil] = await pictureStreamsOf(removed.bytes);
    expect(stencil!.getBool('ImageMask')?.value).toBe(true);
    expect(stencil!.has('ColorSpace')).toBe(false);
    expect(drawn(removed.bytes)).toEqual(drawn(bytes));
    // Columns 8 to 15 are the row's second byte: past the ninth, the last one kept, none tells of the second block.
    const second = [...stencil!.getDecodedData()].filter((_, at) => at % 2 === 1);
    expect(second).toHaveLength(8);
    for (const byte of second) expect([0x00, 0xff]).toContain(byte);
  });
});

describe('a picture that cannot be cut', () => {
  const refused = async (bytes: Uint8Array, why: string) => {
    expect(await removing(bytes)).toBe(PICTURE_UNCUT);
    expect(lines).toEqual([`[pdf] picture-cut-failed why=${why}`]);
  };

  it('stops the removal, one the engine cannot decode', async () => {
    await refused(
      croppedPicturesPdf([{ content: WHOLE_PAGE, crop: '0 0 40 100' }], {
        ...RED_BLUE_JPEG,
        content: 'ffd8ffd9>',
      }),
      'undecoded',
    );
  });

  it('stops it, one a form’s content holds itself', async () => {
    await refused(
      croppedPicturesPdf(
        [{ content: 'q 100 0 0 100 0 0 cm /Form Do Q', crop: '0 0 50 100' }],
        RAMP_PICTURE,
        {
          form: 'q BI /W 4 /H 1 /CS /G /BPC 8 /F /AHx ID 0a0b0c0d> EI Q',
        },
      ),
      'unread',
    );
  });

  it('stops it, a photograph seen through by a colour', async () => {
    await refused(
      croppedPicturesPdf([{ content: WHOLE_PAGE, crop: '0 0 40 100' }], {
        ...RED_BLUE_JPEG,
        dict: `${RED_BLUE_JPEG.dict} /Mask [0 1 0 1 0 1]`,
      }),
      'see-through',
    );
  });

  it('is left alone where cropped-off content is not removed', async () => {
    const bytes = croppedPicturesPdf([{ content: WHOLE_PAGE, crop: '0 0 40 100' }]);
    const kept = { ...CROPPED, kinds: new Set(['scripts'] as const) };
    const removed = (await removeHidden(pdfium, bytes, kept, null)) as HiddenRemoved;
    const { all } = columnsAndRows((await pictureStreamsOf(removed.bytes))[0]!);
    expect(Math.max(...all.map(([column]) => column!))).toBe(7);
  });
});

// What a file asks for (docs/specs/035-pdf-documents/performance.md "What a file asks for"): counted from its bytes, in
// step with its size, whatever it draws.
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { PDF_SERVER_ASKS } from '../limits';
import { corpusBytes, corpusFiles } from '../testing/corpus';
import { rawPdf, stream, textPdf } from '../testing/fixtures';
import { bookPdf, drawingPdf, nestedFormsPdf, packedSpaces } from '../testing/hostile';
import { pdfAsks } from './asks';
import type { PdfAskCeilings } from './budget';

const WIDE: PdfAskCeilings = {
  objects: 1e6,
  pages: 1e6,
  unpacked: 1e9,
  'page-content': 1e12,
  'file-content': 1e12,
  drawing: 1e15,
};
const PAGE = 3;

function asks(bytes: Uint8Array, ceilings: Partial<PdfAskCeilings> = {}) {
  const read = pdfAsks(bytes, { ...WIDE, ...ceilings });
  if (!read.ok) throw new Error(`asks too much: ${read.what}`);
  return read.asks;
}
const refusal = (bytes: Uint8Array, ceilings: Partial<PdfAskCeilings> = {}) => {
  const read = pdfAsks(bytes, { ...PDF_SERVER_ASKS, ...ceilings });
  return read.ok ? null : read.what;
};
const drawing = (resources: string, content: string, more: readonly string[] = []) =>
  asks(drawingPdf(resources, content, more)).drawing(PAGE);

describe('what a file asks for', () => {
  it('counts a form as often as it is drawn, however deep', () => {
    const words = 'BT /F1 12 Tf 60 110 Td (words) Tj ET\n'.length;
    const { fileContent } = asks(nestedFormsPdf(10, 3));
    expect(fileContent).toBeGreaterThanOrEqual(1_000 * words);
    expect(fileContent).toBeLessThan(1_300 * words);
  });

  it('refuses forms in forms before they are walked, at the ceilings of a server', () => {
    expect(refusal(nestedFormsPdf(18, 4))).toBe('page-content');
    expect(refusal(nestedFormsPdf(30, 20))).toBe('page-content');
  });

  it('refuses forms that draw one another in a circle, and leaves one that draws itself to the reader', () => {
    const form = (name: number) =>
      stream(
        `/Type /XObject /Subtype /Form /BBox [0 0 9 9] /Resources << /XObject << /X ${name} 0 R >> >>`,
        '/X Do\n',
      );
    const circle = drawingPdf('/XObject << /X 5 0 R >>', '/X Do\n', [form(6), form(5)]);
    expect(refusal(circle)).toBe('page-content');
  });

  it('stops unpacking at the ceiling', () => {
    const bomb = (bytes: number) =>
      rawPdf([
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 9 9] /Contents 4 0 R /Resources << >> >>',
        packedSpaces(bytes),
      ]);
    expect(asks(bomb(5_000)).unpacked).toBeGreaterThanOrEqual(5_000);
    expect(refusal(bomb(500_000), { unpacked: 100_000 })).toBe('unpacked');
  });

  it('counts what a font’s file unpacks to', () => {
    const font = (bytes: number) =>
      drawingPdf('/Font << /F 5 0 R >>', 'BT /F 9 Tf (a) Tj ET', [
        '<< /Type /Font /Subtype /TrueType /BaseFont /A /FontDescriptor 6 0 R >>',
        '<< /Type /FontDescriptor /FontName /A /FontFile2 7 0 R >>',
        packedSpaces(bytes),
      ]);
    expect(refusal(font(500_000), { unpacked: 100_000 })).toBe('unpacked');
    expect(refusal(font(5_000), { unpacked: 100_000 })).toBeNull();
  });

  it('finds the objects an object stream holds', () => {
    const held =
      '1 0 2 34 << /Type /Catalog /Pages 2 0 R >> << /Type /Pages /Kids [4 0 R 4 0 R 4 0 R] >>';
    const packed = `${Buffer.from(deflateSync(held)).toString('hex')}>`;
    const file = rawPdf([
      'null',
      'null',
      stream('/Type /ObjStm /N 2 /First 9 /Filter [/ASCIIHexDecode /FlateDecode]', packed),
      '<< /Type /Page /MediaBox [0 0 9 9] >>',
    ]);
    expect(asks(file).pages).toBe(3);
  });

  it('counts a page tree as it is walked and as it says of itself', () => {
    const tree = (kids: string, count: number, more: readonly string[] = []) =>
      rawPdf([
        '<< /Type /Catalog /Pages 2 0 R >>',
        `<< /Type /Pages /Kids [${kids}] /Count ${count} >>`,
        ...more,
        '<< /Type /Page /MediaBox [0 0 9 9] >>',
      ]);
    const twice = '<< /Type /Pages /Kids [4 0 R 4 0 R] >>';
    expect(asks(tree('3 0 R 3 0 R 3 0 R', 3, [twice])).pages).toBe(6);
    expect(refusal(tree('3 0 R', 2_000_000_000))).toBe('pages');
    expect(refusal(tree('3 0 R '.repeat(20_000), 1))).toBe('pages');
    expect(asks(tree('2 0 R 2 0 R', 0)).pages).toBeLessThan(3);
  });

  it('counts the fields of a form as they are walked', () => {
    const level = (kid: number) => `<< /T (f) /Kids [${`${kid} 0 R `.repeat(10)}] >>`;
    const file = rawPdf([
      '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [4 0 R] >> >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 9 9] >>',
      ...Array.from({ length: 9 }, (_, at) => level(5 + at)),
      '<< /FT /Tx /T (x) >>',
    ]);
    expect(refusal(file)).toBe('objects');
  });

  it('reads a page tree a hundred thousand deep without falling over', { timeout: 20_000 }, () => {
    const deep = 100_000;
    const file = rawPdf([
      '<< /Type /Catalog /Pages 2 0 R >>',
      ...Array.from(
        { length: deep },
        (_, at) => `<< /Type /Pages /Kids [${at + 3} 0 R] /Count 1 >>`,
      ),
      '<< /Type /Page /MediaBox [0 0 9 9] >>',
    ]);
    expect(asks(file).pages).toBe(1);
  });

  it('reads on past a cross-reference that points in a circle', () => {
    const file = rawPdf(
      [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page >>',
      ],
      '/Prev 9',
    );
    expect(asks(file).pages).toBe(1);
  });

  it('says a file is encrypted', () => {
    expect(asks(rawPdf(['<< /Type /Catalog >>'], '/Encrypt 2 0 R')).encrypted).toBe(true);
    expect(asks(rawPdf(['<< /Type /Catalog >>'])).encrypted).toBe(false);
  });
});

describe('the work of drawing a page', () => {
  const picture = (side: number, more = '') =>
    stream(
      `/Type /XObject /Subtype /Image /Width ${side} /Height ${side} /BitsPerComponent 8 /ColorSpace /DeviceRGB ${more}`,
      'x',
    );
  const cell = (step: string, matrix = '') =>
    stream(
      `/Type /Pattern /PatternType 1 /BBox [0 0 1 1] /XStep ${step} /YStep ${step} ${matrix}`,
      '0 0 1 1 re f',
    );
  const fill = '/Pattern cs /P scn 0 0 600 800 re f\n';
  const most = PDF_SERVER_ASKS.drawing;

  it('grows with a picture’s pixels, each time it is drawn', () => {
    const drawn = (side: number, times = 1) =>
      drawing('/XObject << /X 5 0 R >>', '/X Do\n'.repeat(times), [picture(side)]);
    expect(drawn(1_000)).toBeLessThan(most / 100);
    expect(drawn(100_000)).toBeGreaterThan(most);
    expect(drawn(10_000, 20)).toBeGreaterThan(most);
    expect(drawing('', 'BI /W 100000 /H 100000 /BPC 8 /CS /RGB ID x EI')).toBeGreaterThan(most);
  });

  it('grows as a pattern’s step shrinks', () => {
    const drawn = (step: string, matrix?: string, times = 1) =>
      drawing('/Pattern << /P 5 0 R >>', fill.repeat(times), [cell(step, matrix)]);
    expect(drawn('8')).toBeLessThan(most / 100);
    expect(drawn('0.000001')).toBeGreaterThan(most);
    expect(drawn('8', '/Matrix [.001 0 0 .001 0 0]')).toBeGreaterThan(most);
    expect(drawn('1', '', 1_000)).toBeGreaterThan(most);
  });

  it('counts a glyph for every character shown, in the heaviest there is', () => {
    const font = '<< /Type /Font /Subtype /Type3 /CharProcs << /a 6 0 R >> /Resources << >> >>';
    const drawn = (rects: number) =>
      drawing('/Font << /T 5 0 R >>', `BT /T 9 Tf (${'a'.repeat(3_000)}) Tj ET`, [
        font,
        stream('', '0 0 5 5 re f\n'.repeat(rects)),
      ]);
    expect(drawn(1)).toBeLessThan(most / 50);
    expect(drawn(5_000)).toBeGreaterThan(most);
  });

  it('counts a soft mask for everything painted under it, and none after it is let go', () => {
    const group = stream('/Type /XObject /Subtype /Form /BBox [0 0 600 800]', '0 0 9 9 re f\n');
    const drawn = (content: string) =>
      drawing(
        '/ExtGState << /G << /SMask << /S /Luminosity /G 5 0 R >> >> /N << /SMask /None >> >>',
        content,
        [group],
      );
    const boxes = '0 0 9 9 re f\n'.repeat(1_000);
    expect(drawn(`/G gs ${boxes}`)).toBeGreaterThan(most);
    expect(drawn(`q /G gs Q ${boxes}`)).toBeLessThan(most / 100);
    expect(drawn(`/G gs /N gs ${boxes}`)).toBeLessThan(most / 100);
  });

  it('counts a function for every pixel it colours, and a mesh by its size', () => {
    const shaded = (steps: number) =>
      drawing('/Shading << /S 6 0 R >>', '/S sh', [
        stream(
          '/FunctionType 4 /Domain [0 1 0 1] /Range [0 1]',
          `{ ${'2 copy mul pop '.repeat(steps)} add }`,
        ),
        '<< /ShadingType 1 /ColorSpace /DeviceGray /Function 5 0 R >>',
      ]);
    const mesh = (bytes: number) =>
      drawing('/Shading << /S 5 0 R >>', '/S sh', [
        stream('/ShadingType 7 /ColorSpace /DeviceRGB', 'x'.repeat(bytes)),
      ]);
    expect(shaded(10)).toBeLessThan(most / 10);
    expect(shaded(10_000)).toBeGreaterThan(most);
    expect(mesh(45_000)).toBeLessThan(most / 10);
    expect(mesh(4_500_000)).toBeGreaterThan(most);
  });

  it('counts the looks of a page’s marks', () => {
    const look = stream('/Type /XObject /Subtype /Form /BBox [0 0 9 9]', '0 0 9 9 re f');
    const marked = (marks: number) =>
      asks(
        drawingPdf(
          '',
          '',
          ['<< /Type /Annot /Subtype /Square /AP << /N 6 0 R >> >>', look],
          `/Annots [${'5 0 R '.repeat(marks)}]`,
        ),
      );
    expect(marked(100).pageContent).toBeGreaterThanOrEqual(100 * '0 0 9 9 re f'.length);
  });
});

describe('honest files', () => {
  it('leave room under every ceiling, a book of 1,000 pages among them', () => {
    const {
      drawing: work,
      objects,
      pages,
      unpacked,
      pageContent,
      fileContent,
    } = asks(bookPdf(1_000));
    expect(pages).toBe(1_000);
    expect(objects).toBe(2_003);
    expect(4 * pages).toBeLessThan(PDF_SERVER_ASKS.pages);
    expect(4 * unpacked).toBeLessThan(PDF_SERVER_ASKS.unpacked);
    expect(4 * pageContent).toBeLessThan(PDF_SERVER_ASKS['page-content']);
    expect(4 * fileContent).toBeLessThan(PDF_SERVER_ASKS['file-content']);
    expect(4 * work(4)).toBeLessThan(PDF_SERVER_ASKS.drawing);
  });

  it('are all within a quarter of the ceilings in the corpus', () => {
    const quarter = Object.fromEntries(
      Object.entries(PDF_SERVER_ASKS).map(([what, most]) => [what, most / 4]),
    ) as PdfAskCeilings;
    const refused = corpusFiles().filter((file) => !pdfAsks(corpusBytes(file), quarter).ok);
    expect(refused.map(({ file }) => file)).toEqual([]);
  });

  it('are counted in all the pages the reader finds', async () => {
    const miscounted = corpusFiles()
      .filter(({ pages, password }) => pages !== undefined && password === undefined)
      .filter((file) => asks(corpusBytes(file)).pages < (file.pages ?? 0));
    expect(miscounted.map(({ file }) => file)).toEqual([]);
    expect(asks(await textPdf(2)).pages).toBe(2);
  });
});

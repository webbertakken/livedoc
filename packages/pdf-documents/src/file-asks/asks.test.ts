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

describe('the work of a picture’s colours', () => {
  /** What a picture of a million pixels works out for each, in the colours `space` says. */
  const each = (space: string, more: readonly string[] = [], dict = '/BitsPerComponent 8') => {
    const drawn = (width: number) =>
      drawing('/XObject << /X 5 0 R >>', '/X Do', [
        stream(
          `/Subtype /Image /Width ${width} /Height 1000 /ColorSpace ${space} ${dict}`,
          'x'.repeat(4),
        ),
        ...more,
      ]);
    return (drawn(1_000) - drawn(0)) / 1_000_000;
  };
  const power = '<< /FunctionType 2 /N 1 >>';

  it.each([
    ['/DeviceRGB', 4, []],
    ['[/ICCBased 6 0 R]', 3, [stream('/N 3', 'profile')]],
    ['[/ICCBased 6 0 R]', 4, [stream('', 'profile')]],
    ['[/ICCBased 6 0 R]', 4, ['null']],
    ['[/ICCBased (none)]', 4, []],
    ['[/Lab << >>]', 3, []],
    ['[/CalRGB << >>]', 3, []],
    ['[/CalGray << >>]', 4, []],
    ['[/Indexed /DeviceRGB 1 (x)]', 1, []],
    ['[/Indexed [/ICCBased 6 0 R] 1 (x)]', 1, [stream('/N 3', 'profile')]],
    ['[/Separation /Gold /DeviceCMYK]', 1, []],
    ['[/Separation /Gold /DeviceCMYK 6 0 R]', 1 + 32, [power]],
    [`[/Separation /Gold /DeviceCMYK ${power}]`, 1 + 32, []],
    ['[/DeviceN [/Gold /Tin] /DeviceCMYK 6 0 R]', 2 + 32, [power]],
    ['[/Separation /Gold /DeviceCMYK [6 0 R 6 0 R]]', 1 + 64, [power]],
    [
      '[/Separation /Gold /DeviceCMYK 6 0 R]',
      1 + 64,
      ['<< /FunctionType 3 /Functions [7 0 R] >>', power],
    ],
    [
      '[/Separation /Gold /DeviceCMYK 6 0 R]',
      1 + 100,
      [stream('/FunctionType 4', `{${' '.repeat(397)}}`)],
    ],
    ['[/Separation /Gold /DeviceCMYK 6 0 R]', 1 + 32, [stream('/FunctionType 0', 'samples')]],
  ])('is worked out in %s as %d a pixel', (space, work, more) => {
    expect(each(space, more)).toBe(work);
  });

  it('grows with its bits, a slow filter and its masks, a range of colours being none', () => {
    const mask = stream('/Subtype /Image /Width 1000 /Height 1000 /BitsPerComponent 1', 'x');
    expect(each('/DeviceRGB', [], '')).toBe(1);
    expect(each('/DeviceRGB', [], '/BitsPerComponent 8 /Filter /JPXDecode')).toBe(4 * 25);
    const masked = (name: string) =>
      drawing('/XObject << /X 5 0 R >>', '/X Do', [
        stream(`/Subtype /Image /Width 1 /Height 1 ${name}`, 'x'),
        mask,
      ]);
    expect(masked('/SMask 6 0 R') - masked('/SMask [0 1]')).toBe(1_000_000);
    expect(masked('/Mask 6 0 R') - masked('/Mask [0 1]')).toBe(1_000_000);
  });

  it.each([
    ['a function made of itself', '<< /FunctionType 3 /Functions [6 0 R] >>'],
    ['a list of functions that holds itself', '[6 0 R]'],
  ])('has no end with %s', (_, itself) => {
    const space = '/ColorSpace [/Separation /Gold /DeviceCMYK 6 0 R] /BitsPerComponent 8';
    const drawn = (width: number, content = '/X Do') =>
      drawing('/XObject << /X 5 0 R /Y 7 0 R >>', content, [
        stream(`/Subtype /Image /Width ${width} /Height 9 ${space}`, 'x'),
        itself,
        stream('/Subtype /Image /Width 100000 /Height 100000', 'x'),
      ]);
    expect(drawn(9)).toBe(Number.POSITIVE_INFINITY);
    // One that shows nothing asks for nothing, and hides nothing drawn beside it.
    expect(drawn(0)).toBeLessThan(PDF_SERVER_ASKS.drawing);
    expect(drawn(0, '/X Do /Y Do')).toBeGreaterThan(PDF_SERVER_ASKS.drawing);
  });
});

describe('what a page names', () => {
  const most = PDF_SERVER_ASKS.drawing;
  const heavyCell = stream(
    '/PatternType 1 /BBox [0 0 1 1] /XStep .000001 /YStep .000001',
    '0 0 1 1 re f',
  );
  const boxes = '0 0 9 9 re f\n'.repeat(1_000);
  const group = stream('/Subtype /Form /BBox [0 0 600 800]', '0 0 9 9 re f\n');
  const masks = '/ExtGState << /G << /SMask << /G 5 0 R >> >> /N << /SMask /None >> >>';

  it('asks for nothing where it stands for nothing', () => {
    const content = '/A Do /A gs /A sh /A scn 0 0 9 9 re f /A SCN 0 0 9 9 re S /A 9 Tf (a) Tj ';
    const named = ['XObject', 'ExtGState', 'Shading', 'Pattern', 'Font'];
    const all = (value: string) => named.map((kind) => `/${kind} << /A ${value} >>`).join(' ');
    const none = drawing('', content);
    expect(drawing(all('9 0 R'), content)).toBe(none);
    expect(drawing(all('5 0 R'), content, ['null'])).toBe(none);
    expect(drawing(all('(words)'), content)).toBe(none);
    expect(drawing(named.map((kind) => `/${kind} 5 0 R`).join(' '), content, ['null'])).toBe(none);
  });

  it('counts a pattern for lines as for fills, until another colour is set', () => {
    const drawn = (content: string) => drawing('/Pattern << /P 5 0 R >>', content, [heavyCell]);
    expect(drawn('/Pattern CS /P SCN 0 0 9 9 re S')).toBeGreaterThan(most);
    expect(drawn('/P SCN 0 0 9 9 re B')).toBeGreaterThan(most);
    expect(drawn('/P SCN 0 0 9 9 re f')).toBeLessThan(most);
    expect(drawn('/P scn 0 0 9 9 re S')).toBeLessThan(most);
    expect(drawn('/P SCN 0 G 0 0 9 9 re S')).toBeLessThan(most);
    expect(drawn('/P SCN 1 0 0 SCN 0 0 9 9 re S')).toBeLessThan(most);
    expect(drawn('/P scn 1 0 0 scn 0 0 9 9 re f')).toBeLessThan(most);
  });

  it('counts a shading written where it is named, as a pattern too, and in its own colours', () => {
    const axial = (space: string) =>
      `<< /ShadingType 2 /ColorSpace ${space} /Function << /FunctionType 2 /N 1 >> >>`;
    const shaded = drawing(`/Shading << /S ${axial('/DeviceRGB')} >>`, '/S sh');
    const gold = `[/Separation /Gold /DeviceCMYK << /FunctionType 2 /N 1 >>]`;
    expect(shaded).toBeGreaterThan(1_000_000);
    expect(drawing(`/Shading << /S ${axial(gold)} >>`, '/S sh') - shaded).toBeGreaterThan(8_000);
    const pattern = `<< /PatternType 2 /Shading ${axial('/DeviceRGB')} >>`;
    expect(drawing(`/Pattern << /P ${pattern} >>`, '/P scn 0 0 9 9 re f')).toBeGreaterThan(
      1_000_000,
    );
  });

  it('takes a pattern’s matrix as far as it is written', () => {
    const drawn = (matrix: string) =>
      drawing('/Pattern << /P 5 0 R >>', '/P scn 0 0 9 9 re f', [
        stream(`/PatternType 1 /XStep 9 /YStep 9 /Matrix ${matrix}`, '0 0 1 1 re f'),
      ]);
    expect(drawn('[]')).toBe(drawn('[1 0 0 1 0 0]'));
    expect(drawn('[0 0 0 0 0 0]')).toBeLessThan(drawn('[1 0 0 1 0 0]'));
  });

  it('counts a form drawn under a soft mask for everything it paints', () => {
    const drawn = (content: string) =>
      drawing(`${masks} /XObject << /X 6 0 R >>`, content, [
        group,
        stream('/Subtype /Form', boxes),
      ]);
    expect(drawn('/G gs /X Do')).toBeGreaterThan(most);
    expect(drawn('/G gs /N gs /X Do')).toBeLessThan(most);
  });

  it('hides nothing behind a mask without end under which nothing is painted', () => {
    const content = '/G gs /X Do /N gs /Y Do';
    const names = '/XObject << /X 6 0 R /Y 7 0 R /Z 8 0 R >>';
    const work = drawing(`${masks} ${names}`, content, [
      stream('/Subtype /Form', '/Z Do'),
      stream('/Subtype /Form', ''),
      stream('/Subtype /Image /Width 100000 /Height 100000', 'x'),
      stream(
        '/Subtype /Image /Width 9 /Height 9 /ColorSpace [/Separation /Gold /DeviceCMYK 9 0 R]',
        'x',
      ),
      '[9 0 R]',
    ]);
    expect(work).toBeGreaterThan(most);
  });

  it('gives no state back behind an inline picture, whose end only the engine knows', () => {
    const picture = 'BI /W 1 /H 1 /IM true ID x EI';
    const drawn = (content: string) => drawing(masks, content, [group]);
    expect(drawn(`q /G gs ${picture} Q ${boxes}`)).toBeGreaterThan(most);
    expect(drawn(`/G gs ${picture} /N gs ${boxes}`)).toBeGreaterThan(most);
    expect(drawn(`${picture} ( % ${boxes}`)).toBeGreaterThan(1_000 * 1_250);
  });

  it('gives back every state kept, however many', () => {
    const deep = 10_100;
    const drawn = (back: number) =>
      drawing(masks, `${'q '.repeat(deep)} /G gs ${'Q '.repeat(back)} ${boxes}`, [group]);
    expect(drawn(deep)).toBeLessThan(most);
    expect(drawn(1)).toBeGreaterThan(most);
    expect(drawing(masks, `Q Q /G gs ${boxes}`, [group])).toBeGreaterThan(most);
  });

  it('counts glyphs that draw from what their font names, or from the page', () => {
    const drawn = (fontHas: string, pageHas: string) =>
      drawing(`/Font << /T 5 0 R >> ${pageHas}`, 'BT /T 9 Tf (a) Tj ET', [
        `<< /Subtype /Type3 /CharProcs << /a 6 0 R /b (none) >> ${fontHas} >>`,
        stream('', '/P scn 0 0 5 5 re f'),
        heavyCell,
      ]);
    const pattern = '/Pattern << /P 7 0 R >>';
    expect(drawn(`/Resources << ${pattern} >>`, '')).toBeGreaterThan(most);
    expect(drawn('', pattern)).toBeGreaterThan(most);
    expect(drawn('/Resources << >>', pattern)).toBeLessThan(most);
  });

  it('asks nothing for a Type 3 font without glyphs', () => {
    const content = 'BT /T 9 Tf (a) Tj ET';
    expect(drawing('/Font << /T 5 0 R >>', content, ['<< /Subtype /Type3 >>'])).toBe(
      drawing('', content),
    );
  });

  it('hides nothing behind a glyph without end of which nothing is shown', () => {
    // The first run ends with the font set, so the second shows no character before its first word.
    const file = rawPdf([
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Kids [3 0 R] >>',
      '<< /Contents [4 0 R 5 0 R] /Resources << /Font << /T 6 0 R >> /XObject << /X 8 0 R /Y 9 0 R >> >> >>',
      stream('', '/T 9 Tf'),
      stream('', 'Tj /Y Do'),
      '<< /Subtype /Type3 /CharProcs << /a 7 0 R >> >>',
      stream('', '/X Do'),
      stream(
        '/Subtype /Image /Width 9 /Height 9 /ColorSpace [/Separation /Gold /DeviceCMYK 10 0 R]',
        'x',
      ),
      stream('/Subtype /Image /Width 100000 /Height 100000', 'x'),
      '[10 0 R]',
    ]);
    expect(asks(file).drawing(PAGE)).toBeGreaterThan(most);
  });

  it('unpacks a font’s file once for all that share it, those it descends to among them', () => {
    const file = drawingPdf('/Font << /A 5 0 R /B 6 0 R >>', '/A 9 Tf (a) Tj /B 9 Tf (b) Tj', [
      '<< /Subtype /Type0 /DescendantFonts [7 0 R (none)] /ToUnicode 9 0 R >>',
      '<< /Subtype /TrueType /FontDescriptor 8 0 R >>',
      '<< /Subtype /CIDFontType2 /FontDescriptor 8 0 R >>',
      '<< /FontFile2 9 0 R >>',
      packedSpaces(5_000),
    ]);
    expect(asks(file).unpacked).toBeGreaterThanOrEqual(5_000);
    expect(asks(file).unpacked).toBeLessThan(15_000);
  });

  it('counts the heaviest state of a mark’s look, wherever the mark is written', () => {
    const light = stream('/Subtype /Form', '0 0 9 9 re f');
    const heavy = stream('/Subtype /Form', boxes);
    const marked = (annotations: string) =>
      asks(
        drawingPdf('', '', [light, heavy, '[(none) << >> << /AP << /N (none) >> >>]'], annotations),
      ).pageContent;
    const none = marked('/Annots 7 0 R');
    expect(none).toBeLessThan(10);
    const states = '<< /AP << /N << /Off 5 0 R /On 6 0 R >> >> >>';
    expect(marked(`/Annots [${states}]`) - none).toBe(`${boxes}\n`.length);
    expect(marked('/Annots (none)')).toBe(none);
  });
});

describe('the pages of a file', () => {
  const pagesOf = (tree: string, more: readonly string[] = []) =>
    asks(
      rawPdf(['<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields (none) >> >>', tree, ...more]),
    );

  it('are those its tree reaches, written in it or elsewhere, empty branches among them', () => {
    expect(pagesOf('<< /Type /Pages >>').pages).toBe(0);
    expect(pagesOf('<< /Kids (none) >>').pages).toBe(0);
    expect(pagesOf('<< /Kids [<< /Type /Page >> << /Kids [<< >> << >>] >> null] >>').pages).toBe(4);
    expect(pagesOf('<< /Kids [3 0 R 3 0 R] >>', ['<< /Kids [] >>']).pages).toBe(2);
  });

  it('draw all the runs of content they name, one named twice as often', () => {
    const run = '0 0 9 9 re f';
    const page = (contents: string) =>
      pagesOf('<< /Kids [3 0 R] >>', [`<< /Contents ${contents} >>`, stream('', run)]).pageContent;
    expect(page('[4 0 R 4 0 R]')).toBe(2 * page('4 0 R'));
    expect(page('[4 0 R (none)]')).toBe(page('4 0 R'));
    expect(page('(none)')).toBe(0);
  });

  it('are nothing for an object that is no page', () => {
    const file = pagesOf('<< /Kids [3 0 R] >>', ['<< >>', '(words)']);
    expect([file.content(4), file.drawing(4), file.content(99)]).toEqual([0, 0, 0]);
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

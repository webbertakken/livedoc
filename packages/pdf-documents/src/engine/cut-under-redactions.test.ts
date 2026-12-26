// redaction-and-protection.md "What applying does to the content", "The test of a redaction": what is taken of a thing
// drawn more than once, and that the check after applying sees all the ways there are to draw.
import { PDF, PdfDict, PdfStream, type PdfRef } from '@libpdf/core';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Box } from '../mark';
import { rawPdf, readerWasm, stream } from '../testing/fixtures';
import { redactionWays, WAY_BOX } from '../testing/redaction-ways';
import { applyRedactions } from './apply-redactions';
import { leftUnderRedactions } from './cut-under-redactions';
import { contentStreamsOf, joinedContent } from './page-content';
import { startReader, type Pdfium } from './reader';

let pdfium: Pdfium;

beforeAll(async () => {
  pdfium = await startReader(readerWasm());
});

const latin = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes);
const PAGES = new Map([[0, { boxes: [WAY_BOX], marks: 1 }]]);

/** Ways the reader's own count of a page's text sees: they are no matter of this check's. */
const READ_AS_TEXT =
  /^(text(?! in a (pattern|soft)| painted)|invisible|actual text|form matrix|a layer)/;
/** Ways a file says again in words, or keeps beside, what is drawn: names, metadata, pictures of the whole. */
const SAID =
  /bookmark|title|named place|label|layer name|dests|metadata|alt|piece info|lent resources|not drawn|type3 word/;

describe('leftUnderRedactions', () => {
  const ways = redactionWays(WAY_BOX);
  it.each(Object.keys(ways).filter((way) => !READ_AS_TEXT.test(way) && !SAID.test(way)))(
    'finds what a file still draws under a redaction: %s',
    async (way) => {
      const pdf = await PDF.load(ways[way]!.pdf);
      const { found, asides } = leftUnderRedactions(pdf, PAGES);
      expect(found.size + asides.size).toBeGreaterThan(0);
    },
  );

  it('finds nothing where nothing lies under one', async () => {
    const pdf = await PDF.load(rawPdf(pageOf('0 0 20 20 re f 10 10 m 290 10 l S')));
    expect(leftUnderRedactions(pdf, PAGES)).toEqual({ found: new Map(), asides: new Map() });
  });

  it('finds what it cannot read: a form no filter opens, an operand that is no number', async () => {
    const shut =
      '<< /Type /XObject /Subtype /Form /BBox [0 0 300 300] /Filter /Unheard /Length 1 >>\nstream\nx\nendstream';
    const form = await PDF.load(rawPdf(pageOf('/X1 Do', '/XObject << /X1 5 0 R >>', [shut])));
    expect(leftUnderRedactions(form, PAGES).found).toEqual(new Map([['unread', 1]]));
    const odd = await PDF.load(rawPdf(pageOf('10 1.2.3 m 100 100 l S')));
    expect(leftUnderRedactions(odd, PAGES).found.get('unread')).toBeGreaterThan(0);
  });

  it('finds an annotation left under one', async () => {
    const note = '<< /Type /Annot /Subtype /Square /Rect [100 100 120 120] >>';
    const pdf = await PDF.load(rawPdf(pageOf('', '', [note], '/Annots [5 0 R]')));
    expect(leftUnderRedactions(pdf, PAGES).found).toEqual(new Map([['annotation', 1]]));
  });
});

/** One page drawing `content`; objects from 5 on are the test's own. */
function pageOf(content: string, resources = '', objects: string[] = [], keys = ''): string[] {
  return [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 4 0 R /Resources << ${resources} >> ${keys} >>`,
    stream('', content),
    ...objects,
  ];
}

const REDACT = (box: Box) => `<< /Type /Annot /Subtype /Redact /Rect [${box.join(' ')}] >>`;
const FORM = (content: string, keys = '') =>
  stream(`/Type /XObject /Subtype /Form /BBox [0 0 300 300] ${keys}`, content);
const LINE = '20 100 m 280 100 l S';

async function appliedTo(objects: string[]) {
  const applied = await applyRedactions(pdfium, rawPdf(objects, '', true), null);
  if (!applied.ok) throw new Error(applied.why);
  const pdf = await PDF.load(applied.bytes);
  const resolve = (ref: PdfRef) => pdf.getObject(ref);
  /** Each form or picture a page draws, by the order it draws them. */
  const drawnBy = (index: number): PdfStream[] => {
    const { dict } = pdf.getPages()[index]!;
    const content = latin(joinedContent(contentStreamsOf(pdf, dict))!);
    const named = dict.getDict('Resources', resolve)!.getDict('XObject', resolve);
    return [...content.matchAll(/\/(\S+) Do/g)].map(
      (match) => named!.get(match[1]!, resolve) as PdfStream,
    );
  };
  return { applied, pdf, drawnBy };
}

describe('something drawn more than once', () => {
  it('loses what lies under the box only in the drawing that does: a form', async () => {
    const { drawnBy } = await appliedTo(
      pageOf(
        '/X1 Do q 1 0 0 1 0 100 cm /X1 Do Q',
        '/XObject << /X1 5 0 R >>',
        [FORM(LINE), REDACT(WAY_BOX)],
        '/Annots [6 0 R]',
      ),
    );
    const [under, beside] = drawnBy(0).map((form) => latin(form.getDecodedData()));
    expect(under).toContain('210 100 m 280 100 l');
    expect(under).not.toContain('20 100 m 280 100 l');
    expect(beside).toContain(LINE);
  });

  it('loses it only there: a picture, on the same page and on another', async () => {
    const samples = Array.from({ length: 16 }, (_, at) => String.fromCharCode(65 + at)).join('');
    const picture = stream(
      '/Type /XObject /Subtype /Image /Width 4 /Height 4 /BitsPerComponent 8 /ColorSpace /DeviceGray',
      samples,
    );
    const objects = pageOf(
      'q 100 0 0 40 50 100 cm /I1 Do Q q 40 0 0 40 50 200 cm /I1 Do Q',
      '/XObject << /I1 5 0 R >>',
      [
        picture,
        REDACT(WAY_BOX),
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 8 0 R /Resources << /XObject << /I1 5 0 R >> >> >>',
        stream('', 'q 100 0 0 40 50 100 cm /I1 Do Q'),
      ],
      '/Annots [6 0 R]',
    );
    objects[1] = '<< /Type /Pages /Kids [3 0 R 7 0 R] /Count 2 >>';
    const { drawnBy } = await appliedTo(objects);
    const [under, beside] = drawnBy(0);
    expect(new Set(under!.getDecodedData())).toEqual(new Set([255]));
    expect(latin(beside!.getDecodedData())).toBe(samples);
    expect(latin(drawnBy(1)[0]!.getDecodedData())).toBe(samples);
  });

  it('is gone where nothing draws it any more, though another page and the structure tree name it', async () => {
    const objects = pageOf(
      '/X1 Do',
      '/XObject << /X1 5 0 R >>',
      [
        FORM('60.5 101.5 m 70.5 111.5 l 280 120 l S'),
        REDACT(WAY_BOX),
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 8 0 R /Resources << /XObject << /X1 5 0 R >> >> >>',
        stream('', '0 0 5 5 re f'),
        '<< /Type /StructTreeRoot /K [10 0 R] >>',
        '<< /S /Figure /P 9 0 R /K << /Type /MCR /MCID 0 /Stm 5 0 R /Pg 3 0 R >> >>',
      ],
      '/Annots [6 0 R]',
    );
    objects[0] = '<< /Type /Catalog /Pages 2 0 R /StructTreeRoot 9 0 R >>';
    objects[1] = '<< /Type /Pages /Kids [3 0 R 7 0 R] /Count 2 >>';
    const { pdf } = await appliedTo(objects);
    const named = pdf.getPages()[1]!.dict.getDict('Resources')!.getDict('XObject')!;
    const form = named.get('X1', (ref) => pdf.getObject(ref));
    expect(form instanceof PdfStream && form.getDecodedData()).toHaveLength(0);
  });
});

describe('what a form is drawn with', () => {
  it('stays with it where it is laid aside for the reader: colour, width and opacity of the page', async () => {
    const { drawnBy, pdf } = await appliedTo(
      pageOf(
        '1 0 0 rg 0 0 1 RG 3 w /G1 gs /X1 Do',
        '/XObject << /X1 5 0 R >> /ExtGState << /G1 << /ca 0.5 >> >> /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >>',
        [
          FORM(
            `${LINE} BT /F1 12 Tf 20 200 Td (Beside) Tj ET BT /F1 12 Tf 60 110 Td (Under) Tj ET`,
            '/Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >>',
          ),
          REDACT(WAY_BOX),
        ],
        '/Annots [6 0 R]',
      ),
    );
    const [form] = drawnBy(0);
    const content = latin(form!.getDecodedData());
    expect(content).toMatch(/0 0 1 RG 3 w/);
    expect(content).toMatch(/1 0 0 rg[\s\S]*Tj/);
    expect(content.match(/Tj/g)).toHaveLength(1);
    const states = form!.getDict('Resources', (ref) => pdf.getObject(ref))!.getDict('ExtGState')!;
    const opacities = [...states].map(([, state]) => {
      const read = state instanceof PdfDict ? state : (pdf.getObject(state as PdfRef) as PdfDict);
      return read.getNumber('ca')?.value;
    });
    expect(opacities).toContain(0.5);
  });
});

describe('content that is not to be read', () => {
  const shut = (keys: string) =>
    `<< ${keys} /BBox [0 0 300 300] /Filter /Unheard /Length 1 >>\nstream\nx\nendstream`;

  it('is taken whole, and its mark widened: a form', async () => {
    const { applied, drawnBy } = await appliedTo(
      pageOf(
        '/X1 Do',
        '/XObject << /X1 5 0 R >>',
        [shut('/Type /XObject /Subtype /Form'), REDACT(WAY_BOX)],
        '/Annots [6 0 R]',
      ),
    );
    expect(applied.widened).toBe(1);
    expect(drawnBy(0)).toEqual([]);
  });

  it('is taken whole: a pattern', async () => {
    const { pdf } = await appliedTo(
      pageOf(
        '/Pattern cs /P1 scn 0 0 300 300 re f',
        '/Pattern << /P1 5 0 R >>',
        [shut('/PatternType 1 /PaintType 1 /TilingType 1 /XStep 300 /YStep 300'), REDACT(WAY_BOX)],
        '/Annots [6 0 R]',
      ),
    );
    expect(latin(await pdf.save())).not.toContain('/Unheard');
  });

  it('refuses the file where it can neither be read nor taken off: a soft mask', async () => {
    const objects = pageOf(
      '/G1 gs 0 0 300 300 re f',
      '/ExtGState << /G1 << /SMask << /S /Alpha /G 5 0 R >> >> >>',
      [shut('/Type /XObject /Subtype /Form'), REDACT(WAY_BOX)],
      '/Annots [6 0 R]',
    );
    expect(await applyRedactions(pdfium, rawPdf(objects), null)).toEqual({
      ok: false,
      why: 'content-left',
    });
  });

  it('refuses a file that draws more under a mark than is taken on', async () => {
    const twice = (number: number) =>
      FORM('/X Do /X Do', `/Resources << /XObject << /X ${number} 0 R >> >>`);
    // Each form draws the next twice: 2^17 drawings from eighteen forms.
    const forms = Array.from({ length: 17 }, (_, at) => twice(7 + at));
    const objects = pageOf(
      '/X1 Do',
      '/XObject << /X1 6 0 R >>',
      [REDACT(WAY_BOX), ...forms, FORM(LINE)],
      '/Annots [5 0 R]',
    );
    expect(await applyRedactions(pdfium, rawPdf(objects), null)).toEqual({
      ok: false,
      why: 'too-much',
    });
  });
});

describe('an annotation’s look that draws what the page draws', () => {
  it('keeps it: beside the mark it is still seen', async () => {
    const look = FORM('/X1 Do', '/Resources << /XObject << /X1 5 0 R >> >>');
    const { pdf } = await appliedTo(
      pageOf(
        '/X1 Do',
        '/XObject << /X1 5 0 R >>',
        [
          FORM(LINE),
          REDACT(WAY_BOX),
          '<< /Type /Annot /Subtype /Stamp /Rect [220 220 290 290] /AP << /N 8 0 R /D << /On 8 0 R >> >> >>',
          look,
        ],
        '/Annots [6 0 R 7 0 R]',
      ),
    );
    const resolve = (ref: PdfRef) => pdf.getObject(ref);
    const stamp = pdf.getPages()[0]!.dict.getArray('Annots', resolve)!.at(0, resolve) as PdfDict;
    const drawn = stamp.getDict('AP', resolve)!.get('N', resolve) as PdfStream;
    const form = drawn
      .getDict('Resources', resolve)!
      .getDict('XObject', resolve)!
      .get('X1', resolve) as PdfStream;
    expect(latin(form.getDecodedData())).toContain(LINE);
  });
});

it('words said for marked content go from every element round it, by whichever way the tree is written', async () => {
  const objects = pageOf(
    '/Figure /MC0 BDC 20 100 m 280 100 l S EMC /P << /MCID 1 >> BDC 0 0 5 5 re f EMC',
    '/Properties << /MC0 << /MCID 0 >> >>',
    [
      REDACT(WAY_BOX),
      '<< /Type /StructTreeRoot /K [7 0 R] /ParentTree << /Kids [10 0 R] >> >>',
      '<< /S /Sect /P 6 0 R /K [8 0 R 9 0 R] /Alt (Both) >>',
      '<< /S /Figure /P 7 0 R /K 0 /Alt (The line) /E (line) >>',
      '<< /S /P /P 7 0 R /K 1 /Alt (The square) >>',
      '<< /Limits [0 0] /Nums [0 [8 0 R 9 0 R]] >>',
    ],
    '/Annots [5 0 R] /StructParents 0',
  );
  objects[0] = '<< /Type /Catalog /Pages 2 0 R /StructTreeRoot 6 0 R >>';
  const { pdf } = await appliedTo(objects);
  const resolve = (ref: PdfRef) => pdf.getObject(ref);
  const section = pdf
    .getCatalog()
    .getDict('StructTreeRoot', resolve)!
    .getArray('K', resolve)!
    .at(0, resolve) as PdfDict;
  const [figure, square] = [0, 1].map(
    (at) => section.getArray('K', resolve)!.at(at, resolve) as PdfDict,
  );
  expect(section.has('Alt')).toBe(false);
  expect([figure!.has('Alt'), figure!.has('E')]).toEqual([false, false]);
  expect(square!.getString('Alt')?.asString()).toBe('The square');
});

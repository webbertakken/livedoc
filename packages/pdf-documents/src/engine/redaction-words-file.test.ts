// redaction-and-protection.md "Names that repeat the words": every name a file keeps, through applying itself.
import { PDF, PdfArray, PdfDict, PdfName, PdfRef, PdfStream, PdfString } from '@libpdf/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { rawPdf, readerWasm, stream } from '../testing/fixtures';
import { allSaid } from '../testing/hidden-ways';
import { WAY_BOX } from '../testing/redaction-ways';
import { applyRedactions } from './apply-redactions';
import { startReader, type Pdfium } from './reader';

let pdfium: Pdfium;

beforeAll(async () => {
  pdfium = await startReader(readerWasm());
});

/** One page with "3. SECRETWORD" under its redaction; objects from 7 on are the test's own. */
async function appliedTo(
  objects: readonly string[],
  {
    catalog = '',
    annots = '',
    content = 'BT /F1 12 Tf 60 130 Td (3. SECRETWORD) Tj ET',
    trailer = '',
    redact = '',
  } = {},
) {
  const file = rawPdf(
    [
      `<< /Type /Catalog /Pages 2 0 R ${catalog} >>`,
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> /Annots [6 0 R ${annots}] >>`,
      stream('', content),
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      `<< /Type /Annot /Subtype /Redact /Rect [${WAY_BOX.join(' ')}] ${redact} >>`,
      ...objects,
    ],
    trailer,
    true,
  );
  const applied = await applyRedactions(pdfium, file, null);
  if (!applied.ok) throw new Error(applied.why);
  const pdf = await PDF.load(applied.bytes);
  return {
    bytes: applied.bytes,
    names: applied.names,
    pdf,
    resolve: (ref: PdfRef) => pdf.getObject(ref),
  };
}

/** Bookmarks one after another, from object 8, under the outline at 7. */
const outline = (...marks: readonly string[]): string[] => [
  `<< /Type /Outlines /First 8 0 R /Last ${7 + marks.length} 0 R /Count ${marks.length} >>`,
  ...marks.map(
    (mark, at) =>
      `<< /Parent 7 0 R ${mark} ${at + 1 < marks.length ? `/Next ${9 + at} 0 R` : ''} >>`,
  ),
];

async function titlesOf(marks: readonly string[], more: Parameters<typeof appliedTo>[1] = {}) {
  const { names, pdf, resolve } = await appliedTo(outline(...marks), {
    catalog: '/Outlines 7 0 R',
    ...more,
  });
  const titles: string[] = [];
  let at = pdf.getCatalog().getDict('Outlines', resolve)!.getDict('First', resolve);
  for (; at; at = at.getDict('Next', resolve)) titles.push(at.getString('Title')!.asString());
  return { names, titles };
}

describe('bookmarks', () => {
  it('lose the words marked, however written, and keep a neutral word where nothing is left', async () => {
    const { names, titles } = await titlesOf([
      '/Title (About Secretword today)',
      '/Title (SECRETWORD)',
      '/Title (3.  secret\\255word)',
      '/Title (Something else)',
    ]);
    expect(titles).toEqual(['About  today', 'Redacted', 'Redacted', 'Something else']);
    expect(names).toBe(3);
  });

  it('are read to the last, however many there are', async () => {
    const many = Array.from({ length: 600 }, () => '/Title (Secretword)');
    const { titles } = await titlesOf(many);
    expect(new Set(titles)).toEqual(new Set(['Redacted']));
  });

  it('that lead to a heading marked lose a title that shares a word with it', async () => {
    const content = 'BT /F1 12 Tf 60 130 Td (Dismissal of Jane Smithers) Tj ET';
    const { titles } = await titlesOf(
      [
        '/Title (Smithers case) /Dest [3 0 R /XYZ 60 145 0]',
        '/Title (Smithers case) /Dest [3 0 R /XYZ 60 280 0]',
        '/Title (Other matters) /Dest [3 0 R /XYZ 60 145 0]',
      ],
      { content },
    );
    expect(titles).toEqual(['Redacted', 'Smithers case', 'Other matters']);
  });

  it('that lead to a mark no text was read under lose their title', async () => {
    const content = '20 100 m 280 140 l S';
    const { titles, names } = await titlesOf(
      ['/Title (Jane) /A << /S /GoTo /D [3 0 R /FitH 140] >>', '/Title (June) /Dest [3 0 R /Fit]'],
      { content },
    );
    expect(titles).toEqual(['Redacted', 'June']);
    expect(names).toBe(1);
  });
});

describe('named places', () => {
  it('are named anew where their name says the words, with all that leads to them, the tree in order', async () => {
    const { names, pdf, resolve } = await appliedTo(
      [
        '<< /Dests 8 0 R >>',
        '<< /Kids [9 0 R 10 0 R] >>',
        '<< /Limits [(alpha) (secretword)] /Names [(alpha) [3 0 R /Fit] (secretword) [3 0 R /XYZ 1 2 3]] >>',
        '<< /Limits [(\\377zulu) (\\377zulu)] /Names [(\\377zulu) [3 0 R /Fit]] >>',
        '<< /Type /Annot /Subtype /Link /Rect [0 0 9 9] /Dest (secretword) >>',
        '<< /Type /Annot /Subtype /Link /Rect [0 0 9 9] /A << /S /GoTo /D (secretword) >> >>',
        '<< /Type /Annot /Subtype /Link /Rect [0 0 9 9] /Dest (\\377zulu) >>',
      ],
      { catalog: '/Names 7 0 R', annots: '11 0 R 12 0 R 13 0 R' },
    );
    expect(names).toBe(1);
    const tree = pdf.getCatalog().getDict('Names', resolve)!.getDict('Dests', resolve)!;
    const pairs = tree.getArray('Names', resolve)!.toArray();
    const written = pairs.filter((each): each is PdfString => each instanceof PdfString);
    expect(written.map((each) => Buffer.from(each.bytes).toString('latin1'))).toEqual([
      'alpha',
      'redacted-1',
      '\u00ffzulu',
    ]);
    const links = pdf
      .getPages()[0]!
      .dict.getArray('Annots', resolve)!
      .toArray()
      .map((each) => (each instanceof PdfRef ? resolve(each) : each) as PdfDict);
    expect(links[0]!.getString('Dest')!.asString()).toBe('redacted-1');
    expect(links[1]!.getDict('A', resolve)!.getString('D')!.asString()).toBe('redacted-1');
    expect(Buffer.from(links[2]!.getString('Dest')!.bytes).toString('latin1')).toBe('\u00ffzulu');
  });

  it('are named anew in the older list too', async () => {
    const { pdf, resolve } = await appliedTo([], {
      catalog: '/Dests << /SECRETWORD [3 0 R /Fit] >>',
    });
    const list = pdf.getCatalog().getDict('Dests', resolve)!;
    expect([...list.keys()]).toEqual([PdfName.of('redacted-1')]);
  });
});

describe('the rest of what a file calls things', () => {
  it('loses the words: elements, a table’s summary, labels, layers, a field’s tooltip and the document’s own', async () => {
    const xmp =
      '<x:xmpmeta xmlns:x="adobe:ns:meta/"><dc:title><rdf:li>Secretword &amp; more</rdf:li></dc:title><dc:format>application/pdf</dc:format></x:xmpmeta>';
    const { names, pdf, resolve } = await appliedTo(
      [
        '<< /Type /StructTreeRoot /K [8 0 R] >>',
        '<< /S /Table /P 7 0 R /T (SECRETWORD) /E (Secretword) /A << /O /Table /Summary (On Secretword) >> >>',
        '<< /Type /OCG /Name (Secretword) >>',
        '<< /FT /Tx /T (name) /TU (Name of Secretword) >>',
        stream('/Type /Metadata /Subtype /XML', xmp),
        '<< /Title (Secretword plan) /Author (Ada) >>',
      ],
      {
        catalog:
          '/StructTreeRoot 7 0 R /PageLabels << /Nums [0 << /P (Secretword-) /S /D >>] >> /OCProperties << /OCGs [9 0 R] /D << >> >> /AcroForm << /Fields [10 0 R] >> /Metadata 11 0 R',
        trailer: '/Info 12 0 R',
      },
    );
    const catalog = pdf.getCatalog();
    const element = resolve(
      catalog.getDict('StructTreeRoot', resolve)!.getArray('K', resolve)!.at(0) as PdfRef,
    ) as PdfDict;
    expect(element.getString('T')!.asString()).toBe('Redacted');
    expect(element.getString('E')!.asString()).toBe('');
    expect(element.getDict('A', resolve)!.getString('Summary')!.asString()).toBe('On ');
    const label = catalog
      .getDict('PageLabels', resolve)!
      .getArray('Nums', resolve)!
      .at(1, resolve) as PdfDict;
    expect(label.getString('P')!.asString()).toBe('Redacted');
    expect(pdf.getLayers().map(({ name }) => name)).toEqual(['Redacted']);
    const [field] = catalog.getDict('AcroForm', resolve)!.getArray('Fields', resolve)!.toArray();
    expect((resolve(field as PdfRef) as PdfDict).getString('TU')!.asString()).toBe('Name of ');
    expect(pdf.getTitle()).toBe(' plan');
    const metadata = new TextDecoder().decode(
      (catalog.get('Metadata', resolve) as PdfStream).getDecodedData(),
    );
    expect(metadata).toContain('<rdf:li> &amp; more</rdf:li>');
    expect(metadata).toContain('application/pdf');
    expect(names).toBe(5);
  });
});

it('a link taken off leaves the structure tree with the tag that held it alone', async () => {
  const { pdf, resolve } = await appliedTo(
    [
      '<< /Type /Annot /Subtype /Link /Rect [60 100 90 120] /A << /S /URI /URI (https://example.com/withheld) >> >>',
      '<< /Type /StructTreeRoot /K [9 0 R] >>',
      '<< /S /Link /P 8 0 R /K << /Type /OBJR /Obj 7 0 R /Pg 3 0 R >> >>',
    ],
    { catalog: '/StructTreeRoot 8 0 R', annots: '7 0 R' },
  );
  const tree = pdf.getCatalog().getDict('StructTreeRoot', resolve)!;
  expect(tree.getArray('K', resolve)).toHaveLength(0);
  expect(pdf.getPages()[0]!.dict.getArray('Annots', resolve) ?? new PdfArray([])).toHaveLength(0);
});

it('a redaction applied leaves nothing its tag still says of why it was made', async () => {
  const { bytes } = await appliedTo(
    [
      '<< /Type /StructTreeRoot /K [8 0 R] >>',
      '<< /S /Annot /P 7 0 R /Alt (Withheld for Ann) /K << /Type /OBJR /Obj 6 0 R /Pg 3 0 R >> >>',
    ],
    { catalog: '/StructTreeRoot 7 0 R', redact: '/Contents (Withheld for Ann) /T (Ben)' },
  );
  expect(allSaid(bytes)).not.toMatch(/Withheld for Ann|Ben/u);
});

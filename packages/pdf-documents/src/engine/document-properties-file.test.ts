// document-tools.md "Description": a file's properties read from its information dictionary, else its XMP metadata,
// with its claims and whether it is linearised; properties set written to both homes in step, as an addition.
import { beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine } from '../engine-contract';
import { DocumentProperties } from '../document-properties';
import { PdfLiveChanges } from '../live-changes';
import { PdfChange, PdfChangeset } from '../pdf-change';
import { rawPdf, readerWasm, textPdf, xmpPdf } from '../testing/fixtures';
import { Xmp } from '../xmp-metadata';
import { isLinearised, readDocumentProperties, readXmpTree } from './document-properties-file';
import { createPdfEngine } from './index';
import { openWriter } from './writer';

let engine: PdfEngine;

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm() });
});

// The packet header holds no byte order mark: the fixture counts its offsets in characters.
const XMP = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/" pdfaid:part="2" pdfaid:conformance="U"><dc:title><rdf:Alt><rdf:li xml:lang="x-default">Old title</rdf:li></rdf:Alt></dc:title><dc:description><rdf:Alt><rdf:li xml:lang="x-default">From XMP</rdf:li></rdf:Alt></dc:description><dc:format>application/pdf</dc:format></rdf:Description><rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:CreatorTool="Maker" xmp:CreateDate="2026-01-02T03:04:05Z"/></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;

/** One page, an information dictionary with a title, a custom property and one not text, and XMP metadata. */
function describedPdf(xmp: string | null = XMP): Uint8Array<ArrayBuffer> {
  const length = xmp === null ? 0 : new TextEncoder().encode(xmp).length;
  return rawPdf(
    [
      `<< /Type /Catalog /Pages 2 0 R ${xmp === null ? '' : '/Metadata 5 0 R'} >>`,
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
      '<< /Title (Old title) /Author (Ada) /Client (Acme) /Count 3 /Producer (Writer) >>',
      xmp === null
        ? '<< >>'
        : `<< /Type /Metadata /Subtype /XML /Length ${length} >>\nstream\n${xmp}\nendstream`,
    ],
    '/Info 4 0 R',
  );
}

const startsWith = (bytes: Uint8Array, prefix: Uint8Array) =>
  bytes.length >= prefix.length && prefix.every((byte, at) => bytes[at] === byte);

async function readBack(bytes: Uint8Array<ArrayBuffer>) {
  const pdf = (await openWriter(bytes, null))!;
  return readDocumentProperties(pdf, bytes);
}

describe('reading a file’s properties', () => {
  it('takes the information dictionary’s, else the XMP’s, and the text custom ones', async () => {
    const read = await readBack(describedPdf());
    expect(read.standard).toEqual({
      title: 'Old title',
      author: 'Ada',
      subject: 'From XMP',
      keywords: '',
    });
    expect(read.custom).toEqual([{ name: 'Client', value: 'Acme' }]);
    expect(read.conformance).toEqual(['PDF/A-2u']);
    expect(read.producer).toBe('Writer');
    expect(read.creator).toBe('Maker');
    expect(read.created).toBe('2026-01-02T03:04:05Z');
    expect(read.tagged).toBe(false);
    expect(read.xmp).toBe('read');
    expect(read.linearised).toBe(false);
  });

  it('tells a tagged file by its marking and structure tree', async () => {
    const tagged = rawPdf([
      '<< /Type /Catalog /Pages 2 0 R /MarkInfo << /Marked true >> /StructTreeRoot 4 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
      '<< /Type /StructTreeRoot >>',
    ]);
    expect((await readBack(tagged)).tagged).toBe(true);
  });

  it('says a file without XMP has none, and one whose XMP is no text unreadable', async () => {
    expect((await readBack(describedPdf(null))).xmp).toBe('none');
    expect((await readBack(describedPdf('<not xmp'))).xmp).toBe('unreadable');
  });

  it('reads the XMP as Additional metadata’s tree, or says it has none or cannot be read', async () => {
    expect(readXmpTree((await openWriter(describedPdf(null), null))!)).toEqual({ state: 'none' });
    expect(readXmpTree((await openWriter(describedPdf('<not xmp'), null))!)).toEqual({
      state: 'unreadable',
    });
    const opened = await engine.open(describedPdf());
    expect(opened.ok).toBe(true);
    const read = await engine.documentXmp();
    expect(read?.state).toBe('read');
    const schemas = read?.state === 'read' ? read.tree.schemas : [];
    expect(schemas.map(({ prefix }) => prefix)).toEqual(['pdfaid', 'dc', 'xmp']);
    expect(schemas[1]?.properties[0]).toEqual({
      name: 'dc:title',
      children: [{ name: '[x-default]', value: 'Old title' }],
    });
    expect(readXmpTree((await openWriter(xmpPdf(), null))!)).toMatchObject({
      state: 'read',
      tree: { schemas: [{ prefix: 'dc' }, { prefix: 'pdfaid' }, { prefix: 'xmpMM' }], cut: false },
    });
  });

  it('tells a linearised file by its first object', () => {
    const head = (text: string) => new TextEncoder().encode(text);
    expect(isLinearised(head('%PDF-1.7\n1 0 obj\n<< /Linearized 1 /L 300 >>'))).toBe(true);
    expect(isLinearised(head(`%PDF-1.7\n${' '.repeat(1_100)}/Linearized 1`))).toBe(false);
  });
});

describe('properties in the bake', () => {
  async function bakeWith(
    bytes: Uint8Array<ArrayBuffer>,
    after: (
      shown: ReturnType<typeof DocumentProperties.shown>,
    ) => ReturnType<typeof DocumentProperties.shown>,
  ) {
    const opened = await engine.open(bytes);
    if (!opened.ok) throw new Error('did not open');
    const read = (await engine.documentProperties())!;
    const doc = PdfLiveChanges.load();
    const before = DocumentProperties.shown(read, DocumentProperties.none());
    const result = PdfChangeset.apply(
      doc,
      PdfChange.setProperties(false, DocumentProperties.delta(read, before, after(before))),
    );
    expect(result.ok).toBe(true);
    const baked = await engine.bake(PdfLiveChanges.encode(doc));
    if (!baked.ok) throw new Error(baked.refusal);
    return baked;
  }

  it('writes both homes in step as an addition, keeping the rest of each', async () => {
    const stored = describedPdf();
    const baked = await bakeWith(stored, (shown) => ({
      standard: { ...shown.standard, title: 'Lease', subject: '', keywords: 'rent, law' },
      custom: [{ name: 'Matter', value: '42' }],
    }));
    expect(baked.kind).toBe('addition');
    expect(startsWith(baked.bytes, stored)).toBe(true);
    const read = await readBack(baked.bytes);
    expect(read.standard).toEqual({
      title: 'Lease',
      author: 'Ada',
      subject: '',
      keywords: 'rent, law',
    });
    expect(read.custom).toEqual([{ name: 'Matter', value: '42' }]);
    // saving.md "Conformance claims": a changed file claims nothing.
    expect(read.conformance).toEqual([]);
    const pdf = (await openWriter(baked.bytes, null))!;
    const xmp = new TextDecoder().decode(
      (
        pdf.getObject(pdf.getCatalog().getRef('Metadata')!) as { getDecodedData(): Uint8Array }
      ).getDecodedData(),
    );
    expect(Xmp.read(xmp)?.standard).toEqual({ title: 'Lease', keywords: 'rent, law' });
    expect(xmp).toContain('<dc:format>application/pdf</dc:format>');
    expect(xmp).toContain('<pdfx:Matter>42</pdfx:Matter>');
    const info = pdf.getObject(pdf.context.info.trailer.getRef('Info')!) as {
      get(key: string): { asString?(): string } | undefined;
    };
    expect(info.get('Producer')?.asString?.()).toBe('Writer');
    expect(info.get('Client')).toBeUndefined();
  });

  it('gives a file with no XMP one, and a file with no information dictionary one', async () => {
    const baked = await bakeWith(await textPdf(1), (shown) => ({
      ...shown,
      standard: { ...shown.standard, title: 'Fresh' },
    }));
    const pdf = (await openWriter(baked.bytes, null))!;
    expect(pdf.getCatalog().getRef('Metadata')).toBeDefined();
    expect((await readBack(baked.bytes)).standard.title).toBe('Fresh');
  });

  it('keeps an XMP it cannot read as it is, writing the information dictionary', async () => {
    const stored = describedPdf('<not xmp');
    const baked = await bakeWith(stored, (shown) => ({
      ...shown,
      standard: { ...shown.standard, author: 'Grace' },
    }));
    const read = await readBack(baked.bytes);
    expect(read.standard.author).toBe('Grace');
    expect(read.xmp).toBe('unreadable');
  });
});

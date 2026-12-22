// document-tools.md "Description": the XMP metadata's standard properties and conformance claims read, and properties
// written in step with the information dictionary, every other part kept as the file wrote it.
import { describe, expect, it } from 'vitest';
import { Xmp } from './xmp-metadata';

const packet = (descriptions: string) =>
  `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
${descriptions}
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;

const FILE = packet(`  <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">
   <dc:title><rdf:Alt><rdf:li xml:lang="fr">Bail</rdf:li><rdf:li xml:lang="x-default">Lease</rdf:li></rdf:Alt></dc:title>
   <dc:creator><rdf:Seq><rdf:li>Ada</rdf:li><rdf:li>Grace</rdf:li></rdf:Seq></dc:creator>
   <dc:format>application/pdf</dc:format>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" pdf:Producer="Writer" pdf:Keywords="rent, law"/>
  <rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/" pdfaid:part="2" pdfaid:conformance="B"/>
  <rdf:Description rdf:about="" xmlns:pdfuaid="http://www.aiim.org/pdfua/ns/id/"><pdfuaid:part>1</pdfuaid:part></rdf:Description>`);

describe('reading XMP metadata', () => {
  it('reads the title’s default, the creators joined, keywords as an attribute', () => {
    expect(Xmp.read(FILE)?.standard).toEqual({
      title: 'Lease',
      author: 'Ada; Grace',
      keywords: 'rent, law',
    });
  });

  it('reads the program, producer and dates', () => {
    const facts = Xmp.read(
      packet(
        '<rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmp:CreatorTool="Maker" pdf:Producer="Writer"><xmp:ModifyDate>2026-02-03T00:00:00Z</xmp:ModifyDate></rdf:Description>',
      ),
    )?.facts;
    expect(facts).toEqual({
      creator: 'Maker',
      producer: 'Writer',
      modified: '2026-02-03T00:00:00Z',
    });
  });

  it('reads the conformance claims as elements or attributes', () => {
    expect(Xmp.read(FILE)?.conformance).toEqual(['PDF/A-2b', 'PDF/UA-1']);
  });

  it('reads none of what is no XMP, nor what declares a document type', () => {
    expect(Xmp.read('not xml')).toBeNull();
    expect(Xmp.read('<a/>')).toBeNull();
    expect(Xmp.read('<!DOCTYPE x [<!ENTITY e "x">]><x/>')).toBeNull();
  });
});

describe('taking the conformance claims out of XMP metadata (saving.md "Conformance claims")', () => {
  it('cuts each claim, written as attributes or elements, and keeps the rest as written', () => {
    const { text, claims } = Xmp.withoutClaims(FILE)!;
    expect(claims).toEqual(['pdfa', 'pdfua']);
    expect(Xmp.read(text)).toEqual({ ...Xmp.read(FILE), conformance: [] });
    expect(text).toBe(
      FILE.replace(' pdfaid:part="2" pdfaid:conformance="B"', '').replace(
        '<pdfuaid:part>1</pdfuaid:part>',
        '',
      ),
    );
  });

  it('cuts all a claim says: its amendment, revision and level', () => {
    const { text, claims } = Xmp.withoutClaims(
      packet(
        '<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/" pdfaid:part="4"><pdfaid:rev>2020</pdfaid:rev><pdfaid:conformance>E</pdfaid:conformance></rdf:Description>',
      ),
    )!;
    expect(claims).toEqual(['pdfa']);
    expect(text).not.toContain('pdfaid:');
  });

  it('cuts PDF/X, as its own metadata and as the older extension properties', () => {
    const { text, claims } = Xmp.withoutClaims(
      packet(
        '<rdf:Description rdf:about="" xmlns:pdfxid="http://www.npes.org/pdfx/ns/id/" xmlns:pdfx="http://ns.adobe.com/pdfx/1.3/" pdfxid:GTS_PDFXVersion="PDF/X-4" pdfx:GTS_PDFXVersion="PDF/X-1:2001" pdfx:GTS_PDFXConformance="PDF/X-1a:2001" pdfx:Client="Ada"/>',
      ),
    )!;
    expect(claims).toEqual(['pdfx']);
    expect(text).not.toContain('GTS_PDFX');
    expect(text).toContain('pdfx:Client="Ada"');
  });

  it('answers null for metadata that claims nothing, and for what is no XMP', () => {
    expect(Xmp.withoutClaims(packet('<rdf:Description rdf:about=""/>'))).toBeNull();
    expect(Xmp.withoutClaims('not xml')).toBeNull();
  });
});

describe('writing XMP metadata', () => {
  it('cuts out the old values, puts the new in one description, keeps the rest', () => {
    const written = Xmp.write(FILE, {
      standard: { title: 'Rent & lease', keywords: 'rent; deposit' },
      custom: new Map(),
    })!;
    const read = Xmp.read(written)!;
    expect(read.standard).toEqual({
      title: 'Rent & lease',
      author: 'Ada; Grace',
      keywords: 'rent; deposit',
    });
    expect(read.conformance).toEqual(['PDF/A-2b', 'PDF/UA-1']);
    expect(written).toContain('<dc:format>application/pdf</dc:format>');
    expect(written).toContain('pdf:Producer="Writer"');
    expect(written).not.toContain('pdf:Keywords="rent, law"');
    expect(written).not.toContain('Bail');
    expect(written).toContain('<rdf:li>rent</rdf:li><rdf:li>deposit</rdf:li>');
    expect(written.startsWith('<?xpacket begin="\uFEFF"')).toBe(true);
    expect(written.endsWith('<?xpacket end="w"?>')).toBe(true);
  });

  it('puts the description inside the RDF where nothing stands between its end and the next', () => {
    const tight = FILE.replace(/>\s+</g, '><');
    const written = Xmp.write(tight, { standard: { title: 'T' }, custom: new Map() })!;
    expect(written).toMatch(/<\/rdf:Description><\/rdf:RDF><\/x:xmpmeta>/);
    expect(Xmp.read(written)!.standard.title).toBe('T');
  });

  it('takes a property away where its value is empty', () => {
    const written = Xmp.write(FILE, { standard: { author: '' }, custom: new Map() })!;
    expect(Xmp.read(written)!.standard.author).toBeUndefined();
    expect(written).not.toContain('dc:creator');
  });

  it('writes custom properties under pdfx, and takes one away by null', () => {
    const one = Xmp.write(FILE, { standard: {}, custom: new Map([['Client', 'Acme']]) })!;
    expect(one).toContain('<pdfx:Client>Acme</pdfx:Client>');
    const two = Xmp.write(one, { standard: {}, custom: new Map([['Client', null]]) })!;
    expect(two).not.toContain('Client');
  });

  it('opens an empty RDF written as one tag', () => {
    const written = Xmp.write(
      '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"/></x:xmpmeta>',
      { standard: { title: 'T' }, custom: new Map() },
    )!;
    expect(Xmp.read(written)!.standard.title).toBe('T');
  });

  it('makes a packet of its own for a file with none', () => {
    const made = Xmp.write(null, { standard: { title: 'T', subject: 'S' }, custom: new Map() })!;
    expect(Xmp.read(made)!.standard).toEqual({ title: 'T', subject: 'S' });
  });

  it('writes nothing into what is no XMP', () => {
    expect(Xmp.write('<a/>', { standard: { title: 'T' }, custom: new Map() })).toBeNull();
    expect(Xmp.write('<<', { standard: { title: 'T' }, custom: new Map() })).toBeNull();
  });
});

// document-tools.md "Additional metadata": the XMP metadata as a read-only tree, a branch a schema in the order first
// used, properties as written, arrays' items numbered (an Alt's by language), structures by field, at most
// `PDF_XMP_TREE_NODES_MAX` entries.
import { describe, expect, it } from 'vitest';
import { PDF_XMP_TREE_NODES_MAX } from './limits';
import { XmpTree } from './xmp-tree';

const packet = (descriptions: string) =>
  `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
${descriptions}
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;

const DC = 'http://purl.org/dc/elements/1.1/';
const PDF = 'http://ns.adobe.com/pdf/1.3/';

describe('the XMP tree', () => {
  it('makes a branch a schema, in the order first used, attributes and elements alike', () => {
    const tree = XmpTree.read(
      packet(`<rdf:Description rdf:about="" xmlns:pdf="${PDF}" pdf:Producer=" Writer "/>
        <rdf:Description rdf:about="" xmlns:dc="${DC}" xmlns:pdf="${PDF}">
          <dc:format>application/pdf</dc:format><pdf:Keywords>rent</pdf:Keywords>
        </rdf:Description>`),
    );
    expect(tree?.schemas).toEqual([
      {
        prefix: 'pdf',
        uri: PDF,
        properties: [
          { name: 'pdf:Producer', value: 'Writer' },
          { name: 'pdf:Keywords', value: 'rent' },
        ],
      },
      { prefix: 'dc', uri: DC, properties: [{ name: 'dc:format', value: 'application/pdf' }] },
    ]);
    expect(tree).toMatchObject({ nodes: 5, cut: false });
  });

  it('numbers an array’s items, and names an Alt’s by language', () => {
    const tree = XmpTree.read(
      packet(`<rdf:Description rdf:about="" xmlns:dc="${DC}">
        <dc:creator><rdf:Seq><rdf:li>Ada</rdf:li><rdf:li>Grace</rdf:li></rdf:Seq></dc:creator>
        <dc:title><rdf:Alt><rdf:li xml:lang="x-default">Lease</rdf:li><rdf:li>Bail</rdf:li></rdf:Alt></dc:title>
        <dc:subject><rdf:Bag/></dc:subject>
      </rdf:Description>`),
    );
    expect(tree?.schemas[0]?.properties).toEqual([
      {
        name: 'dc:creator',
        children: [
          { name: '[1]', value: 'Ada' },
          { name: '[2]', value: 'Grace' },
        ],
      },
      {
        name: 'dc:title',
        children: [
          { name: '[x-default]', value: 'Lease' },
          { name: '[2]', value: 'Bail' },
        ],
      },
      { name: 'dc:subject', children: [] },
    ]);
  });

  it('reads structures by field: parseType Resource, nested descriptions, and items of them', () => {
    const MM = 'http://ns.adobe.com/xap/1.0/mm/';
    const EVT = 'http://ns.adobe.com/xap/1.0/sType/ResourceEvent#';
    const tree = XmpTree.read(
      packet(`<rdf:Description rdf:about="" xmlns:xmpMM="${MM}" xmlns:stEvt="${EVT}">
        <xmpMM:DerivedFrom rdf:parseType="Resource"><stEvt:action>saved</stEvt:action></xmpMM:DerivedFrom>
        <xmpMM:History><rdf:Seq>
          <rdf:li><rdf:Description stEvt:action="created" stEvt:when="2026"/></rdf:li>
          <rdf:li rdf:parseType="Resource"><stEvt:action>saved</stEvt:action></rdf:li>
        </rdf:Seq></xmpMM:History>
        <xmpMM:Manifest rdf:resource=" https://example.org/m "/>
      </rdf:Description>`),
    );
    expect(tree?.schemas[0]?.properties).toEqual([
      { name: 'xmpMM:DerivedFrom', children: [{ name: 'stEvt:action', value: 'saved' }] },
      {
        name: 'xmpMM:History',
        children: [
          {
            name: '[1]',
            children: [
              { name: 'stEvt:action', value: 'created' },
              { name: 'stEvt:when', value: '2026' },
            ],
          },
          { name: '[2]', children: [{ name: 'stEvt:action', value: 'saved' }] },
        ],
      },
      { name: 'xmpMM:Manifest', value: 'https://example.org/m' },
    ]);
  });

  it('cuts the tree past the limit, and says so', () => {
    const items = '<rdf:li>a</rdf:li>'.repeat(PDF_XMP_TREE_NODES_MAX + 10);
    const tree = XmpTree.read(
      packet(
        `<rdf:Description rdf:about="" xmlns:dc="${DC}"><dc:subject><rdf:Bag>${items}</rdf:Bag></dc:subject><dc:format>x</dc:format></rdf:Description>`,
      ),
    );
    expect(tree?.cut).toBe(true);
    expect(tree?.nodes).toBe(PDF_XMP_TREE_NODES_MAX);
    expect(tree?.schemas[0]?.properties).toHaveLength(1);
  });

  it('reads none from what is no XMP: no XML, or no RDF', () => {
    expect(XmpTree.read('not xml <')).toBeNull();
    expect(XmpTree.read('<x:xmpmeta xmlns:x="adobe:ns:meta/"/>')).toBeNull();
  });

  it('reads an empty RDF as no schemas', () => {
    expect(XmpTree.read(packet(''))).toEqual({ schemas: [], nodes: 0, cut: false });
  });
});

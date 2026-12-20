// A PDF with XMP metadata written by hand (docs/specs/035-pdf-documents/document-tools.md "Additional metadata"): a
// title in two languages, two creators, a conformance claim as attributes, and an editing history of structures.
import { rawPdf } from './fixtures';

// ASCII only, and no byte order mark: `rawPdf` counts its offsets in characters.
const XMP = [
  '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>',
  '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
  '<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">',
  '<dc:title><rdf:Alt><rdf:li xml:lang="x-default">Lease</rdf:li><rdf:li xml:lang="fr">Bail</rdf:li></rdf:Alt></dc:title>',
  '<dc:creator><rdf:Seq><rdf:li>Ada</rdf:li><rdf:li>Grace</rdf:li></rdf:Seq></dc:creator>',
  '<dc:format>application/pdf</dc:format></rdf:Description>',
  '<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/" pdfaid:part="2" pdfaid:conformance="B"/>',
  '<rdf:Description rdf:about="" xmlns:xmpMM="http://ns.adobe.com/xap/1.0/mm/"',
  ' xmlns:stEvt="http://ns.adobe.com/xap/1.0/sType/ResourceEvent#"><xmpMM:History><rdf:Seq>',
  '<rdf:li rdf:parseType="Resource"><stEvt:action>created</stEvt:action><stEvt:when>2026-01-02</stEvt:when></rdf:li>',
  '<rdf:li rdf:parseType="Resource"><stEvt:action>saved</stEvt:action><stEvt:when>2026-02-03</stEvt:when></rdf:li>',
  '</rdf:Seq></xmpMM:History></rdf:Description>',
  '</rdf:RDF></x:xmpmeta><?xpacket end="w"?>',
].join('\n');

/** One page, and XMP metadata worth a tree. */
export const xmpPdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /Metadata 4 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
    `<< /Type /Metadata /Subtype /XML /Length ${XMP.length} >>\nstream\n${XMP}\nendstream`,
  ]);

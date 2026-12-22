// A PDF that claims conformance (docs/specs/035-pdf-documents/saving.md "Conformance claims"): PDF/A as attributes of
// its metadata, PDF/UA as an element, and PDF/X as an older file writes it, in its information dictionary.
import { rawPdf } from './fixtures';

const xmpOf = (claims: string) =>
  `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:format>application/pdf</dc:format></rdf:Description>${claims}</rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;

const PDFA =
  '<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/" pdfaid:part="2" pdfaid:conformance="A"/>';
const PDFUA =
  '<rdf:Description rdf:about="" xmlns:pdfuaid="http://www.aiim.org/pdfua/ns/id/"><pdfuaid:part>1</pdfuaid:part></rdf:Description>';

const CONTENT = 'BT /F1 24 Tf 72 700 Td (Lease agreement) Tj 0 -36 Td (Kept for the archive) Tj ET';

/** One page claiming PDF/A-2a and PDF/UA-1 in its metadata; `pdfx`: PDF/X-1a in its information dictionary too. */
export function claimingPdf({ pdfx = false } = {}): Uint8Array<ArrayBuffer> {
  const xmp = xmpOf(PDFA + PDFUA);
  return rawPdf(
    [
      '<< /Type /Catalog /Pages 2 0 R /Metadata 5 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 6 0 R /Resources << /Font << /F1 7 0 R >> >> >>',
      `<< /Title (Lease) ${pdfx ? '/GTS_PDFXVersion (PDF/X-1:2001) /GTS_PDFXConformance (PDF/X-1a:2001)' : ''} >>`,
      `<< /Type /Metadata /Subtype /XML /Length ${xmp.length} >>\nstream\n${xmp}\nendstream`,
      `<< /Length ${CONTENT.length} >>\nstream\n${CONTENT}\nendstream`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ],
    '/Info 4 0 R',
  );
}

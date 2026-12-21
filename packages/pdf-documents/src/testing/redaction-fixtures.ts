// A file to apply redactions to (docs/specs/035-pdf-documents/redaction-and-protection.md "What applying does to the
// content"): words on a line, words in a form the page draws, a picture, a link, fields and a mark with a reply, each
// where a test marks it or beside it; a second page with none.
import { rawPdf, stream } from './fixtures';

/** The words and places `redactablePdf` holds. */
export const REDACTABLE = {
  line: 'Alpha SECRET Omega',
  secret: 'SECRET',
  /** SECRET's glyphs on the line at 20, 200 in 12 point Helvetica, their middles within. */
  secretBox: [55, 197, 102, 209] as const,
  form: 'FORMWORD kept',
  /** FORMWORD drawn by the form at 20, 170: its first word's glyphs. */
  formBox: [18, 166, 90, 180] as const,
  /** Half the picture, 40 points square at 20, 100, two by two grey pixels of 0x7a. */
  pictureBox: [18, 98, 40, 142] as const,
  /** The link, the merged field, one widget of the field `two`, and the square with its reply. */
  areaBox: [140, 28, 260, 130] as const,
  link: 'https://example.com/withheld',
  keptLink: 'https://example.com/kept',
  fieldValue: 'FIELDVALUE',
  twoValue: 'TWOVALUE',
  pageTwo: 'Page two words',
  /** A bookmark's title and a figure's alternative text that name SECRET too. */
  bookmark: 'About SECRET plans',
  alt: 'A chart of SECRET numbers',
  /** Invisible text at 20, 280, as a scan's recognised text is, and a box over it. */
  recognised: 'SCANNEDWORD',
  recognisedBox: [18, 276, 99, 292] as const,
  /** A green line across the page at 240 up, stroked 2 wide, a red square filled from 200 to 280 across, and a blue
   *  curve at the foot no mark meets. */
  shapeBox: [100, 225, 160, 290] as const,
} as const;

const FONT = '/Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >>';

/** Two pages; the first's objects as `REDACTABLE` places them. */
export function redactablePdf(): Uint8Array<ArrayBuffer> {
  const r = REDACTABLE;
  const content = [
    `q BT /F1 12 Tf 20 200 Td (${r.line}) Tj ET Q`,
    'q /Fm1 Do Q',
    'q 40 0 0 40 20 100 cm /Im1 Do Q',
    'q 0 1 0 RG 2 w [6 3] 1 d 10 240 m 290 240 l S Q',
    'q 1 0 0 rg 200 230 80 50 re f Q',
    'q 0 0 1 RG 200 10 m 220 30 260 30 280 10 c S Q',
    `q BT /F1 12 Tf 3 Tr 20 280 Td (${r.recognised}) Tj ET Q`,
  ].join('\n');
  return rawPdf(
    [
      '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [8 0 R 9 0 R] >> /Outlines 18 0 R /StructTreeRoot 20 0 R >>',
      '<< /Type /Pages /Kids [3 0 R 14 0 R] /Count 2 >>',
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 4 0 R /Annots [6 0 R 7 0 R 8 0 R 10 0 R 11 0 R 12 0 R 13 0 R] ` +
        `/Resources << ${FONT} /XObject << /Fm1 5 0 R /Im1 16 0 R >> >> >>`,
      stream('', content),
      stream(
        `/Type /XObject /Subtype /Form /BBox [0 0 300 300] /Resources << ${FONT} >>`,
        `BT /F1 12 Tf 20 170 Td (${r.form}) Tj ET`,
      ),
      `<< /Type /Annot /Subtype /Link /Rect [150 100 200 120] /A << /S /URI /URI (${r.link}) >> >>`,
      `<< /Type /Annot /Subtype /Link /Rect [20 20 60 40] /A << /S /URI /URI (${r.keptLink}) >> >>`,
      `<< /Type /Annot /Subtype /Widget /FT /Tx /T (name) /V (${r.fieldValue}) /Rect [150 50 250 70] /P 3 0 R >>`,
      `<< /FT /Tx /T (two) /V (${r.twoValue}) /Kids [10 0 R 11 0 R] >>`,
      '<< /Type /Annot /Subtype /Widget /Parent 9 0 R /Rect [150 30 250 44] /P 3 0 R >>',
      `<< /Type /Annot /Subtype /Widget /Parent 9 0 R /Rect [20 250 100 265] /P 3 0 R /AP << /N 17 0 R >> >>`,
      '<< /Type /Annot /Subtype /Square /Rect [150 75 170 85] /NM (under) >>',
      '<< /Type /Annot /Subtype /Text /Rect [270 270 280 280] /IRT 12 0 R /Contents (A reply) >>',
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 15 0 R /Resources << ${FONT} >> >>`,
      stream('', `BT /F1 12 Tf 20 200 Td (${r.pageTwo}) Tj ET`),
      stream(
        '/Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceGray /BitsPerComponent 8',
        'zzzz',
      ),
      stream(
        `/Type /XObject /Subtype /Form /BBox [0 0 80 15] /Resources << ${FONT} >>`,
        `BT /F1 10 Tf 2 3 Td (${r.twoValue}) Tj ET`,
      ),
      '<< /Type /Outlines /First 19 0 R /Last 19 0 R /Count 1 >>',
      `<< /Title (${r.bookmark}) /Parent 18 0 R /Dest [3 0 R /Fit] >>`,
      '<< /Type /StructTreeRoot /K [21 0 R] >>',
      `<< /S /Figure /P 20 0 R /Alt (${r.alt}) /ActualText (${r.secret}) >>`,
    ],
    '',
    true,
  );
}

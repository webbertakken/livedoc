// A page holding what a scaled page must carry with it (docs/specs/035-pdf-documents/organising-pages.md "Scaling a
// page's content"), written by hand, since no writer makes all of it: patterns and gradients of the page's own, a form
// with its own, and one drawing from the page's; a soft mask; a graphics state closed though never opened and one left
// open; every kind of mark that holds points; fields sized by themselves, by their parent and by the form; and all that
// leads to a spot on the page, measures it or says where something on it stands.
import { rawPdf, stream } from './fixtures';

/** The page's objects by name, so a test asks for one as the fixture calls it. */
export const SCALING_PAGE = [0, 0, 600, 800] as const;

const CONTENT = [
  // Closed though never opened: every reader passes over it, and the red set before it stands.
  '1 0 0 rg Q',
  '40 700 120 60 re f',
  // The page's own pattern and gradient, filled.
  '/Pattern cs /Cells scn 200 640 160 120 re f',
  '/Fade scn 400 640 160 120 re f',
  // A gradient painted in place, by the matrix.
  'q 40 520 120 80 re W n /Across sh Q',
  // A form with a pattern of its own, and one drawing from the page's.
  'q 1 0 0 1 200 480 cm /Own Do Q',
  'q 1 0 0 1 400 480 cm /Borrows Do Q',
  // Words, and a rectangle seen through a soft mask.
  'BT 0 g /F1 24 Tf 40 440 Td (Scaled with its page) Tj ET',
  'q /Masked gs 0 0 1 rg 40 320 200 80 re f Q',
  '4 w [12 6] 0 d 0 0.5 0 RG 300 330 m 560 390 l S',
  // Left open.
  'q 0.5 g 40 40 60 60 re f',
].join('\n');

const gradient = (coords: string) =>
  `<< /ShadingType 2 /ColorSpace /DeviceRGB /Coords [${coords}] /Extend [true true]
  /Function << /FunctionType 2 /Domain [0 1] /C0 [1 0 0] /C1 [0 0 1] /N 1 >> >>`;

const cells = (matrix = '') =>
  stream(
    `/Type /Pattern /PatternType 1 /PaintType 1 /TilingType 1 /BBox [0 0 20 20] /XStep 20 /YStep 20
  /Resources << >> ${matrix}`,
    '0 0.6 0 rg 2 2 10 10 re f',
  );

const mark = (subtype: string, rect: string, rest: string) =>
  `<< /Type /Annot /Subtype /${subtype} /Rect [${rect}] ${rest} >>`;

/** The fixture: page one as above, its note shown or hidden; page two, whose link, and whose field's other place, lead
 *  to it. */
export const scalingPdf = (note = true): Uint8Array<ArrayBuffer> =>
  rawPdf([
    // 1 the catalogue
    `<< /Type /Catalog /Pages 2 0 R /Outlines 20 0 R /OpenAction [3 0 R /FitR 100 200 300 400]
  /Dests << /Old [3 0 R /FitH 700] >> /Names << /Dests << /Names [(spot) << /D [3 0 R /XYZ 40 null 2] >>] >> >>
  /AcroForm << /Fields [24 0 R 26 0 R] /DA (/Helv 10 Tf 0 g) /DR << /Font << /Helv 5 0 R >> >> >>
  /StructTreeRoot 30 0 R /MarkInfo << /Marked true >> >>`,
    // 2 the pages: what page one draws with is named by them, as is page two's
    `<< /Type /Pages /Count 2 /Kids [3 0 R 4 0 R] /MediaBox [0 0 600 800] /Resources << /Font << /F1 5 0 R >>
  /Pattern << /Cells 6 0 R /Fade << /Type /Pattern /PatternType 2 /Shading ${gradient('400 0 560 0')} >> >>
  /Shading << /Across ${gradient('40 0 160 0')} >> /XObject << /Own 7 0 R /Borrows 8 0 R >>
  /ExtGState << /Masked << /SMask << /Type /Mask /S /Luminosity /G 9 0 R >> >> >> >> >>`,
    // 3 page one
    `<< /Type /Page /Parent 2 0 R /Contents [10 0 R] /TrimBox [20 20 580 780] /BleedBox [-10 -10 610 810] /Thumb 11 0 R
  /B [28 0 R] /Annots [12 0 R 13 0 R 14 0 R 15 0 R 16 0 R 17 0 R 18 0 R 19 0 R 24 0 R 25 0 R 27 0 R]
  /VP [<< /Type /Viewport /BBox [40 320 240 400] /Measure << /Type /Measure /Subtype /RL /R (1:100)
  /X [<< /U (m) /C 0.05 >>] /D [<< /U (m) /C 1 >>] /A [<< /U (sq m) /C 1 >>] >> >>] >>`,
    // 4 page two
    `<< /Type /Page /Parent 2 0 R /Annots [22 0 R 29 0 R] >>`,
    // 5 the font
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    // 6 the page's pattern
    cells('/Matrix [1 0 0 1 200 640]'),
    // 7 a form with a pattern of its own
    stream(
      '/Type /XObject /Subtype /Form /BBox [0 0 160 120] /Resources << /Pattern << /Mine 21 0 R >> >>',
      '/Pattern cs /Mine scn 0 0 160 120 re f',
    ),
    // 8 a form that names no resources: it draws from the page's
    stream(
      '/Type /XObject /Subtype /Form /BBox [0 0 160 120]',
      '/Pattern cs /Cells scn 0 0 160 120 re f',
    ),
    // 9 the mask: seen through its left half
    stream(
      '/Type /XObject /Subtype /Form /BBox [0 0 600 800] /Group << /S /Transparency /CS /DeviceGray >>',
      '1 g 40 320 100 80 re f',
    ),
    // 10 the content, 11 the thumbnail
    stream('', CONTENT),
    stream('/Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8', 'a'),
    // 12 to 19 the marks
    mark(
      'Highlight',
      '40 430 280 470',
      '/NM (highlight) /C [1 1 0] /QuadPoints [40 470 280 470 40 430 280 430]',
    ),
    mark(
      'Ink',
      '300 200 400 260',
      '/NM (ink) /C [1 0 0] /BS << /W 4 >> /InkList [[300 200 350 260 400 200]]',
    ),
    mark(
      'Line',
      '300 140 420 180',
      '/NM (line) /C [0 0 1] /L [300 160 420 160] /Border [0 0 2 [6 3]] /LL 10 /LLE 4',
    ),
    mark(
      'Polygon',
      '440 140 560 260',
      '/NM (polygon) /C [0 0 0] /Vertices [440 140 560 140 500 260]',
    ),
    mark(
      'FreeText',
      '40 200 260 280',
      `/NM (words) /DA (/Helv 12 Tf 0 g) /Contents (Twelve points) /DS (font: Helvetica 12pt; -livedoc-comb: 24pt)
  /RC (<p style="font-size:12pt">Twelve 12pt points</p>) /RD [10 5 10 5] /CL [260 240 300 240] /BS << /W 1 /D [3 2] >>`,
    ),
    mark('Text', '520 700 540 720', `/NM (note) /F ${note ? 4 : 2} /Contents (Read this)`),
    mark('FileAttachment', '520 660 540 680', '/NM (pinned) /F 20'),
    mark('Link', '40 440 280 470', '/NM (link) /A << /S /GoTo /D [3 0 R /XYZ 40 760 0] >>'),
    // 20 the bookmarks, 21 the form's own pattern
    '<< /Type /Outlines /First 23 0 R /Last 23 0 R /Count 1 >>',
    cells(),
    // 22 page two's link to page one
    mark('Link', '40 40 80 80', '/Border [0 0 0] /Dest [3 0 R /FitV 300]'),
    // 23 a bookmark, whose action's next leads to page one too
    `<< /Title (Drawing) /Parent 20 0 R
  /A << /S /GoTo /D [3 0 R /FitBH 640] /Next << /S /GoTo /D [4 0 R /XYZ 10 20 0] >> >> >>`,
    // 24 a field sized by the form, 25 and 29 two places of a field sized by their parent, 26, 27 one sizing itself
    `<< /Type /Annot /Subtype /Widget /FT /Tx /T (form) /Rect [40 120 200 140] /P 3 0 R /F 4 /MK << /BC [0 0 0] >> >>`,
    `<< /Type /Annot /Subtype /Widget /Parent 26 0 R /Rect [40 160 200 180] /P 3 0 R /F 4 >>`,
    `<< /FT /Tx /T (parent) /DA (/Helv 14 Tf 0 g) /Kids [25 0 R 29 0 R] >>`,
    `<< /Type /Annot /Subtype /Widget /FT /Tx /T (itself) /DA (/Helv 0 Tf 0 g) /BS << /W 1 >> /MK << /BC [1 0 0] >> /Rect [220 120 280 140] /P 3 0 R /F 4 >>`,
    // 28 an article's bead
    '<< /Type /Bead /P 3 0 R /R [40 320 240 480] >>',
    // 29 the field's other place, on page two
    `<< /Type /Annot /Subtype /Widget /Parent 26 0 R /Rect [40 160 200 180] /P 4 0 R /F 4 >>`,
    // 30 the structure: a figure on page one, one on page two
    '<< /Type /StructTreeRoot /K [31 0 R 32 0 R] >>',
    `<< /Type /StructElem /S /Figure /P 30 0 R /K << /Type /MCR /Pg 3 0 R /MCID 0 >>
  /A [<< /O /Layout /BBox [200 640 360 760] /Width 160 /Placement /Block >> 0 << /O /Table /RowSpan 2 >>] >>`,
    '<< /Type /StructElem /S /Figure /P 30 0 R /Pg 4 0 R /K 0 /A << /O /Layout /BBox [0 0 10 10] >> >>',
  ]);

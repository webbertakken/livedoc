// Every way a page may draw something, and every place a file may say it again, each hidden by one redaction
// (docs/specs/035-pdf-documents/redaction-and-protection.md "What applying does to the content", "Names that repeat the
// words"): PDFs written by hand, each holding made-up words, points or pixels under the box, and what to search the
// redacted file for. `redactionWays` with a box elsewhere is the same files with nothing hidden, where all is found.
import type { Box } from '../mark';
import { rawPdf, stream } from './fixtures';

/** A file, and what of it lies under its redaction. */
export type RedactionWay = {
  readonly pdf: Uint8Array<ArrayBuffer>;
  readonly secret: readonly (string | RegExp)[];
};

/** The box each way hides its secret under, on a page of 300 by 300, and one that hides nothing of any. */
export const WAY_BOX = [40, 90, 210, 150] as const satisfies Box;
export const ELSEWHERE_BOX = [240, 240, 262, 262] as const satisfies Box;

const S = 'SECRETWORD';
const T = 'BT /F1 12 Tf 20 250 Td (Kept words) Tj ET\n';
const secretText = `BT /F1 12 Tf 60 110 Td (${S}) Tj ET\n`;
const W = 34;
const H = 12;
const bytes = (length: number, values: readonly number[]) =>
  Array.from({ length }, (_, at) => String.fromCharCode(values[at % values.length]!)).join('');
/** Grey samples in an order no other picture has. */
const pixels = bytes(W * H, [0x5e, 0xc7, 0x31, 0x9d, 0x14]);
const pixelSecret = pixels.slice(0, 15);
const bits = bytes(Math.ceil(W / 8) * H, [0xa5, 0x3c, 0x96, 0xe1, 0x40]);
const bitSecret = bits.slice(0, 15);
const flat = bytes(W * H, [0x80]);
const gray = '/ColorSpace /DeviceGray /BitsPerComponent 8';
const draw = (name: string) => `q 170 0 0 60 40 90 cm /${name} Do Q\n`;
const image = (keys: string, data: string) =>
  stream(`/Type /XObject /Subtype /Image /Width ${W} /Height ${H} ${keys}`, data);
const form = (content: string, keys = '') =>
  stream(
    `/Type /XObject /Subtype /Form /BBox [0 0 300 300] /Resources << /Font << /F1 5 0 R >> ${keys} >>`,
    content,
  );
const shape = '61.337 111.773 m 131.337 141.773 l 171.337 101.773 l h f\n';
/** Plain samples but for the middle, which lies under the box though the picture reaches out of it. */
const mid = (data: string, plain: number) =>
  Array.from({ length: W * H }, (_, at) => {
    const x = at % W;
    const y = Math.floor(at / W);
    return x > 5 && x < 22 && y > 3 && y < 8 ? data[at]! : String.fromCharCode(plain);
  }).join('');
const midSecret = pixels.slice(5 * W + 8, 5 * W + 20);
/** A line across the page, under the box and out of it either side. */
const out = '20.5 100.5 m 61.337 111.773 l 131.337 141.773 l 171.337 101.773 l 280.5 120.5 l S\n';
/** Points of `out` under the box. */
const lines = [/61\.33|111\.77|131\.33/];
const tree = (el: string) => ({
  s: [
    `<< /Type /StructTreeRoot /K [12 0 R] /ParentTree << /Nums [0 [12 0 R]] >> >>`,
    `<< /Type /StructElem /S /Figure /P 11 0 R /Pg 3 0 R /K 0 ${el} >>`,
  ],
  o: {
    catalog: '/StructTreeRoot 11 0 R /MarkInfo << /Marked true >>',
    pageKeys: '/StructParents 0',
  },
});
const pat = (c: string, r = '/Font << /F1 5 0 R >>', more = '') =>
  stream(
    `/Type /Pattern /PatternType 1 /PaintType 1 /TilingType 1 /BBox [0 0 300 300] /XStep 300 /YStep 300 ${more} /Resources << ${r} >>`,
    c,
  );
const t3 = (g: string, w = 10) => [
  `<< /Type /Font /Subtype /Type3 /FontBBox [0 0 300 300] /FontMatrix [1 0 0 1 0 0] /Encoding << /Type /Encoding /Differences [97 /a /b] >> /FirstChar 97 /LastChar 98 /Widths [${w} ${w}] /CharProcs << /a 11 0 R /b 12 0 R >> /Resources << /Font << /F1 5 0 R >> >> >>`,
  stream('', g),
  stream('', '10 0 d0 0 0 5 5 re f'),
];

type Extra = { readonly catalog?: string; readonly annots?: string; readonly pageKeys?: string };

/** One page, its redaction over `box`; objects from 10 on are the way's own. */
const pageOver =
  (box: Box) =>
  (
    content: string,
    resources: string,
    objects: readonly string[] = [],
    { catalog = '', annots = '', pageKeys = '' }: Extra = {},
  ) =>
    rawPdf(
      [
        `<< /Type /Catalog /Pages 2 0 R ${catalog} >>`,
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> ${resources} >> /Annots [6 0 R ${annots}] ${pageKeys} >>`,
        stream('', content),
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
        `<< /Type /Annot /Subtype /Redact /Rect [${box.join(' ')}] /IC [0 0 0] /NM (r1) /P 3 0 R >>`,
        '<< >>',
        '<< >>',
        '<< >>',
        ...objects,
      ],
      '',
      true,
    );

/** Every way, its redaction over `box`. */
export function redactionWays(box: Box): Readonly<Record<string, RedactionWay>> {
  const page = pageOver(box);
  return {
    'text on the page': { pdf: page(T + secretText, ''), secret: [S] },
    'text in a form': {
      pdf: page(T + '/X1 Do\n', '/XObject << /X1 10 0 R >>', [form(secretText)]),
      secret: [S],
    },
    'text in a form in a form': {
      pdf: page(T + '/X1 Do\n', '/XObject << /X1 10 0 R >>', [
        form('/X2 Do\n', '/XObject << /X2 11 0 R >>'),
        form(secretText),
      ]),
      secret: [S],
    },
    'shape on the page': { pdf: page(T + shape, ''), secret: [/61\.337|111\.773/] },
    'shape in a form': {
      pdf: page(T + '/X1 Do\n', '/XObject << /X1 10 0 R >>', [form(shape)]),
      secret: [/61\.33|111\.77/],
    },
    'picture on the page': {
      pdf: page(T + draw('I1'), '/XObject << /I1 10 0 R >>', [
        image('/ColorSpace /DeviceGray /BitsPerComponent 8', pixels),
      ]),
      secret: [pixelSecret],
    },
    'picture in a form': {
      pdf: page(T + '/X1 Do\n', '/XObject << /X1 10 0 R >>', [
        form(draw('I1'), '/XObject << /I1 11 0 R >>'),
        image('/ColorSpace /DeviceGray /BitsPerComponent 8', pixels),
      ]),
      secret: [pixelSecret],
    },
    'picture whose soft mask holds it': {
      pdf: page(T + draw('I1'), '/XObject << /I1 10 0 R >>', [
        image('/ColorSpace /DeviceGray /BitsPerComponent 8 /SMask 11 0 R', flat),
        image('/ColorSpace /DeviceGray /BitsPerComponent 8', pixels),
      ]),
      secret: [pixelSecret],
    },
    'picture whose stencil mask holds it': {
      pdf: page(T + draw('I1'), '/XObject << /I1 10 0 R >>', [
        image('/ColorSpace /DeviceGray /BitsPerComponent 8 /Mask 11 0 R', flat),
        image('/ImageMask true /BitsPerComponent 1', bits),
      ]),
      secret: [bitSecret],
    },
    'stencil drawn as a picture': {
      pdf: page(T + '0 g\n' + draw('I1'), '/XObject << /I1 10 0 R >>', [
        image('/ImageMask true /BitsPerComponent 1', bits),
      ]),
      secret: [bitSecret],
    },
    'one-bit picture': {
      pdf: page(T + draw('I1'), '/XObject << /I1 10 0 R >>', [
        image('/ColorSpace /DeviceGray /BitsPerComponent 1', bits),
      ]),
      secret: [bitSecret],
    },
    'indexed picture': {
      pdf: page(T + draw('I1'), '/XObject << /I1 10 0 R >>', [
        image('/ColorSpace [/Indexed /DeviceRGB 255 12 0 R] /BitsPerComponent 8', pixels),
        '<< >>',
        stream('', Array.from({ length: 768 }, (_, i) => String.fromCharCode(i % 251)).join('')),
      ]),
      secret: [pixelSecret],
    },
    'inline picture': {
      pdf: page(
        T + `q 170 0 0 60 40 90 cm BI /W ${W} /H ${H} /CS /G /BPC 8 ID ${pixels}\nEI Q\n`,
        '',
      ),
      secret: [pixelSecret],
    },
    'text in a pattern': {
      pdf: page(T + '/Pattern cs /P1 scn 40 90 170 60 re f\n', '/Pattern << /P1 10 0 R >>', [
        stream(
          '/Type /Pattern /PatternType 1 /PaintType 1 /TilingType 1 /BBox [0 0 300 300] /XStep 300 /YStep 300 /Resources << /Font << /F1 5 0 R >> >>',
          secretText,
        ),
      ]),
      secret: [S],
    },
    'actual text beside the glyphs': {
      pdf: page(
        T +
          `/Span << /ActualText (${S}) >> BDC BT /F1 12 Tf 60 110 Td (SEC) Tj (RETWORD) Tj ET EMC\n`,
        '',
      ),
      secret: [S],
    },
    'actual text under a name': {
      pdf: page(
        T + `/Span /MC0 BDC BT /F1 12 Tf 60 110 Td (drawn) Tj ET EMC\n`,
        '/Properties << /MC0 10 0 R >>',
        [`<< /ActualText (${S}) >>`],
      ),
      secret: [S],
    },
    'alternative text of the picture under the box': {
      pdf: page(
        T + '/Figure << /MCID 0 >> BDC ' + draw('I1') + 'EMC\n',
        '/XObject << /I1 10 0 R >>',
        [
          image('/ColorSpace /DeviceGray /BitsPerComponent 8', pixels),
          `<< /Type /StructTreeRoot /K [12 0 R] /ParentTree << /Nums [0 [12 0 R]] >> >>`,
          `<< /Type /StructElem /S /Figure /P 11 0 R /Pg 3 0 R /K 0 /Alt (Photo of ${S}) >>`,
        ],
        {
          catalog: '/StructTreeRoot 11 0 R /MarkInfo << /Marked true >>',
          pageKeys: '/StructParents 0',
        },
      ),
      secret: [S],
    },
    'text of a hidden layer': {
      pdf: page(
        T + `/OC /MC0 BDC ${secretText}EMC\n`,
        '/Properties << /MC0 10 0 R >>',
        [`<< /Type /OCG /Name (Notes) >>`],
        { catalog: '/OCProperties << /OCGs [10 0 R] /D << /OFF [10 0 R] /Order [10 0 R] >> >>' },
      ),
      secret: [S],
    },
    "words of a picture's own metadata": {
      pdf: page(T + draw('I1'), '/XObject << /I1 10 0 R >>', [
        image('/ColorSpace /DeviceGray /BitsPerComponent 8 /Metadata 11 0 R', pixels),
        stream('/Type /Metadata /Subtype /XML', `<x:xmpmeta><rdf:li>${S}</rdf:li></x:xmpmeta>`),
      ]),
      secret: [S],
    },
    "a form's own metadata": {
      pdf: page(T + '/X1 Do\n', '/XObject << /X1 10 0 R >>', [
        form(secretText).replace(
          '/Type /XObject',
          '/Type /XObject /PieceInfo << /App << /Private (' +
            S +
            ') /LastModified (D:2026) >> >> /LastModified (D:2026)',
        ),
      ]),
      secret: [S],
    },
    'a bookmark in other letters': {
      pdf: page(
        T + secretText,
        '',
        [
          `<< /Type /Outlines /First 11 0 R /Last 11 0 R /Count 1 >>`,
          `<< /Title (About Secretword) /Parent 10 0 R /Dest [3 0 R /Fit] >>`,
        ],
        { catalog: '/Outlines 10 0 R' },
      ),
      secret: [/Secretword/i],
    },
    "a structure element's title": {
      pdf: page(
        T + '/H1 << /MCID 0 >> BDC ' + secretText + 'EMC\n',
        '',
        [
          `<< /Type /StructTreeRoot /K [11 0 R] /ParentTree << /Nums [0 [11 0 R]] >> >>`,
          `<< /Type /StructElem /S /H1 /T (${S}) /P 10 0 R /Pg 3 0 R /K 0 >>`,
        ],
        {
          catalog: '/StructTreeRoot 10 0 R /MarkInfo << /Marked true >>',
          pageKeys: '/StructParents 0',
        },
      ),
      secret: [S],
    },
    'shape in a form, reaching out of the box': {
      pdf: page(T + '/X1 Do\n', '/XObject << /X1 10 0 R >>', [
        form('20.5 100.5 m 61.337 111.773 l 131.337 141.773 l 171.337 101.773 l 280.5 120.5 l S\n'),
      ]),
      secret: [/61\.33|111\.77|131\.33/],
    },
    'shape in a form in a form, reaching out': {
      pdf: page(T + '/X1 Do\n', '/XObject << /X1 10 0 R >>', [
        form('/X2 Do\n', '/XObject << /X2 11 0 R >>'),
        form('20.5 100.5 m 61.337 111.773 l 131.337 141.773 l 171.337 101.773 l 280.5 120.5 l S\n'),
      ]),
      secret: [/61\.33|111\.77|131\.33/],
    },
    'a signature of many strokes in a form': {
      pdf: page(T + '/X1 Do\n', '/XObject << /X1 10 0 R >>', [
        form(
          Array.from(
            { length: 12 },
            (_, i) =>
              `${(45.123 + i * 12).toFixed(3)} 95.5 m ${(48.777 + i * 12).toFixed(3)} 144.5 l S`,
          ).join('\n') + '\n20 95 m 280 95 l S\n',
        ),
      ]),
      secret: [/48\.777|60\.777/],
    },
    'picture reaching out of the box': {
      pdf: page(T + 'q 260 0 0 120 20 60 cm /I1 Do Q\n', '/XObject << /I1 10 0 R >>', [
        image('/ColorSpace /DeviceGray /BitsPerComponent 8', mid(pixels, 0x80)),
      ]),
      secret: [midSecret],
    },
    'picture in a form, reaching out': {
      pdf: page(T + '/X1 Do\n', '/XObject << /X1 10 0 R >>', [
        form('q 260 0 0 120 20 60 cm /I1 Do Q\n', '/XObject << /I1 11 0 R >>'),
        image('/ColorSpace /DeviceGray /BitsPerComponent 8', mid(pixels, 0x80)),
      ]),
      secret: [midSecret],
    },
    'soft mask of a picture reaching out': {
      pdf: page(T + 'q 260 0 0 120 20 60 cm /I1 Do Q\n', '/XObject << /I1 10 0 R >>', [
        image('/ColorSpace /DeviceGray /BitsPerComponent 8 /SMask 11 0 R', flat),
        image('/ColorSpace /DeviceGray /BitsPerComponent 8', mid(pixels, 0xff)),
      ]),
      secret: [midSecret],
    },
    'text in a pattern whose area reaches out': {
      pdf: page(T + '/Pattern cs /P1 scn 20 60 260 120 re f\n', '/Pattern << /P1 10 0 R >>', [
        stream(
          '/Type /Pattern /PatternType 1 /PaintType 1 /TilingType 1 /BBox [0 0 300 300] /XStep 300 /YStep 300 /Resources << /Font << /F1 5 0 R >> >>',
          secretText,
        ),
      ]),
      secret: [S],
    },
    'picture in a pattern whose area reaches out': {
      pdf: page(T + '/Pattern cs /P1 scn 20 60 260 120 re f\n', '/Pattern << /P1 10 0 R >>', [
        stream(
          '/Type /Pattern /PatternType 1 /PaintType 1 /TilingType 1 /BBox [0 0 300 300] /XStep 300 /YStep 300 /Resources << /XObject << /I1 11 0 R >> >>',
          draw('I1'),
        ),
        image('/ColorSpace /DeviceGray /BitsPerComponent 8', pixels),
      ]),
      secret: [pixelSecret],
    },
    'text stroked with a pattern': {
      pdf: page(
        T + '/Pattern CS /P1 SCN 40 w 20 120 m 280 120 l S\n',
        '/Pattern << /P1 10 0 R >>',
        [
          stream(
            '/Type /Pattern /PatternType 1 /PaintType 1 /TilingType 1 /BBox [0 0 300 300] /XStep 300 /YStep 300 /Resources << /Font << /F1 5 0 R >> >>',
            secretText,
          ),
        ],
      ),
      secret: [S],
    },
    'text in a soft mask of the graphics state': {
      pdf: page(
        T + 'q /G1 gs 0 g 20 60 260 120 re f Q\n',
        '/ExtGState << /G1 << /Type /ExtGState /SMask << /Type /Mask /S /Luminosity /G 10 0 R >> >> >>',
        [
          form('1 g ' + secretText).replace(
            '/BBox',
            '/Group << /S /Transparency /CS /DeviceGray >> /BBox',
          ),
        ],
      ),
      secret: [S],
    },
    'text cut out as a clip': {
      pdf: page(T + `q BT /F1 40 Tf 7 Tr 50 105 Td (${S}) Tj ET 0 0 1 rg 0 0 300 300 re f Q\n`, ''),
      secret: [S],
    },
    'invisible text over a scan': {
      pdf: page(
        T + 'q 260 0 0 120 20 60 cm /I1 Do Q\n' + `BT 3 Tr /F1 12 Tf 60 110 Td (${S}) Tj ET\n`,
        '/XObject << /I1 10 0 R >>',
        [image('/ColorSpace /DeviceGray /BitsPerComponent 8', flat)],
      ),
      secret: [S],
    },
    'a named place that carries the heading': {
      pdf: page(T + secretText, '', [`<< /Dests << /Names [(${S}) [3 0 R /XYZ 60 120 0]] >> >>`], {
        catalog: '/Names 10 0 R',
      }),
      secret: [S],
    },
    'a bookmark cut by a line end': {
      pdf: page(
        T + `BT /F1 12 Tf 60 130 Td (SECRETWORD plan) Tj 0 -15 Td (for Ann) Tj ET\n`,
        '',
        [
          `<< /Type /Outlines /First 11 0 R /Last 11 0 R /Count 1 >>`,
          `<< /Title (SECRETWORD plan for Ann) /Parent 10 0 R /Dest [3 0 R /Fit] >>`,
        ],
        { catalog: '/Outlines 10 0 R' },
      ),
      secret: [S],
    },
    'a bookmark shorter than the marked line': {
      pdf: page(
        T + `BT /F1 12 Tf 60 130 Td (3. SECRETWORD) Tj ET\n`,
        '',
        [
          `<< /Type /Outlines /First 11 0 R /Last 11 0 R /Count 1 >>`,
          `<< /Title (SECRETWORD) /Parent 10 0 R /Dest [3 0 R /Fit] >>`,
        ],
        { catalog: '/Outlines 10 0 R' },
      ),
      secret: [S],
    },
    'a bookmark with two spaces': {
      pdf: page(
        T + `BT /F1 12 Tf 60 130 Td (SECRETWORD plan) Tj ET\n`,
        '',
        [
          `<< /Type /Outlines /First 11 0 R /Last 11 0 R /Count 1 >>`,
          `<< /Title (3  SECRETWORD  plan) /Parent 10 0 R /Dest [3 0 R /Fit] >>`,
        ],
        { catalog: '/Outlines 10 0 R' },
      ),
      secret: [S],
    },
    'form matrix': {
      pdf: page(T + 'q 1 0 0 1 10 10 cm /X1 Do Q\n', '/XObject << /X1 10 0 R >>', [
        form('BT /F1 12 Tf 20 40 Td (' + S + ') Tj 0 -40 Td (Stay here) Tj ET\n').replace(
          '/BBox',
          '/Matrix [1.5 0 0 1.5 10 40] /BBox',
        ),
      ]),
      secret: [S],
    },
    'inline image in form': {
      pdf: page(T + '/X1 Do\n', '/XObject << /X1 10 0 R >>', [
        form(`q 170 0 0 60 40 90 cm BI /W ${W} /H ${H} /CS /G /BPC 8 ID ${pixels}\nEI Q\n`),
      ]),
      secret: [pixelSecret],
    },
    'actual text in form': {
      pdf: page(T + '/X1 Do\n', '/XObject << /X1 10 0 R >>', [
        form(
          `/Span << /ActualText (${S}) >> BDC BT /F1 12 Tf 60 110 Td (SEC) Tj (RETWORD) Tj ET EMC\n`,
        ),
      ]),
      secret: [S],
    },
    'actual text on a shape': {
      pdf: page(T + `/Span << /ActualText (${S}) >> BDC 60 100 20 20 re f EMC\n`, ''),
      secret: [S],
    },
    'actual text on a shape in form': {
      pdf: page(T + '/X1 Do\n', '/XObject << /X1 10 0 R >>', [
        form(`/Span << /ActualText (${S}) >> BDC 60 100 20 20 re f EMC\n`),
      ]),
      secret: [S],
    },
    'type3 word glyph': {
      pdf: page(T + 'BT /T3 1 Tf 60 110 Td (a) Tj ET\n', '/Font << /T3 10 0 R /F1 5 0 R >>', [
        `<< /Type /Font /Subtype /Type3 /FontBBox [0 0 100 20] /FontMatrix [1 0 0 1 0 0] /Encoding << /Type /Encoding /Differences [97 /a] >> /FirstChar 97 /LastChar 97 /Widths [100] /CharProcs << /a 11 0 R >> /Resources << /Font << /F1 5 0 R >> >> >>`,
        stream('', `100 0 d0 BT /F1 12 Tf (${S}) Tj ET`),
      ]),
      secret: [S],
    },
    'picture under a stencil mask': {
      pdf: page(T + 'q 260 0 0 120 20 60 cm /I1 Do Q\n', '/XObject << /I1 10 0 R >>', [
        image(gray + ' /Mask 11 0 R', pixels),
        image('/ImageMask true /BitsPerComponent 1', bits),
      ]),
      secret: [pixelSecret],
    },
    'clip outline': {
      pdf: page(
        T +
          'q 20.5 100.5 m 61.337 111.773 l 131.337 141.773 l 171.337 101.773 l 280.5 120.5 l h W n 0 0 1 rg 0 0 300 300 re f Q\n',
        '',
      ),
      secret: [/61\.33/],
    },
    'unpainted path': {
      pdf: page(T + '20.5 100.5 m 61.337 111.773 l 280.5 120.5 l n\n', ''),
      secret: [/61\.33/],
    },
    mesh: {
      pdf: page(T + '/S1 sh\n', '/Shading << /S1 10 0 R >>', [
        stream(
          '/ShadingType 4 /ColorSpace /DeviceGray /BitsPerCoordinate 8 /BitsPerComponent 8 /BitsPerFlag 8 /Decode [0 300 0 300 0 1]',
          '\0MESHY\0MESHYMESHY\0MESHY',
        ),
      ]),
      secret: ['MESHY'],
    },
    'form named but not drawn': {
      pdf: page(T + secretText, '/XObject << /X9 10 0 R >>', [form(secretText)]),
      secret: [S],
    },
    'alternate picture': {
      pdf: page(T + draw('I1'), '/XObject << /I1 10 0 R >>', [
        image(gray + ' /Alternates [<< /Image 11 0 R >>]', pixels),
        image(gray, pixels),
      ]),
      secret: [pixelSecret],
    },
    'page piece info': {
      pdf: page(T + secretText, '', [], {
        pageKeys: `/PieceInfo << /App << /Private (${S}) >> >> /Thumb 7 0 R`,
      }),
      secret: [S],
    },
    'layer name': {
      pdf: page(T + secretText, '', [`<< /Type /OCG /Name (${S}) >>`], {
        catalog: '/OCProperties << /OCGs [10 0 R] /D << /Order [10 0 R] >> >>',
      }),
      secret: [S],
    },
    'page label': {
      pdf: page(T + secretText, '', [], { catalog: `/PageLabels << /Nums [0 << /P (${S}) >>] >>` }),
      secret: [S],
    },
    'dests dict': {
      pdf: page(T + secretText, '', [], { catalog: `/Dests << /${S} [3 0 R /Fit] >>` }),
      secret: [S],
    },
    'form with matrix and clip': {
      pdf: page(T + 'q 0 1 -1 0 300 0 cm /X1 Do Q\n', '/XObject << /X1 10 0 R >>', [
        form(
          '0 0 300 300 re W n\n100.5 280.5 m 111.773 238.663 l 141.773 168.663 l 101.773 128.663 l 120.5 20.5 l S\n',
        ),
      ]),
      secret: [/238\.66|168\.66/],
    },
    'box over the edge of a bbox': {
      pdf: page(T + '/X1 Do\n', '/XObject << /X1 10 0 R >>', [
        form(out + secretText).replace('[0 0 300 300]', '[0 100 120 125]'),
      ]),
      secret: [...lines, S],
    },
    'rotated page': {
      pdf: page(T + '/X1 Do\n', '/XObject << /X1 10 0 R >>', [form(out + secretText)], {
        pageKeys: '/Rotate 90',
      }),
      secret: [...lines, S],
    },
    'cropped page': {
      pdf: page(T + '/X1 Do\n', '/XObject << /X1 10 0 R >>', [form(out + secretText)], {
        pageKeys: '/CropBox [30 80 250 200]',
      }),
      secret: [...lines, S],
    },
    'user unit': {
      pdf: page(T + '/X1 Do\n', '/XObject << /X1 10 0 R >>', [form(out + secretText)], {
        pageKeys: '/UserUnit 2',
      }),
      secret: [...lines, S],
    },
    'words in outlines': {
      pdf: page(T + '/X1 Do\n', '/XObject << /X1 10 0 R >>', [
        form(
          '20 110 m 25.5 130.5 l 30 110 l h 61.337 110 m 65.337 130 l 70 110 l h 230 110 m 235 130 l 240 110 l h f*\n',
        ),
      ]),
      secret: [/61\.337|65\.337/],
    },
    'curves in a form': {
      pdf: page(T + '/X1 Do\n', '/XObject << /X1 10 0 R >>', [
        form(
          '20.5 100.5 m 61.337 111.773 131.337 141.773 280.5 120.5 c 61.337 111.773 20.5 100.5 v 61.337 111.773 280 120 y S\n',
        ),
      ]),
      secret: lines,
    },
    'actual text round a form': {
      pdf: page(
        T + `/Span << /ActualText (${S}) >> BDC /X1 Do EMC\n`,
        '/XObject << /X1 10 0 R >>',
        [form('BT /F1 12 Tf 60 110 Td (SEC) Tj (RETWORD) Tj ET\n')],
      ),
      secret: [S],
    },
    'alt of a shape': (() => {
      const t = tree(`/Alt (Chart of ${S})`);
      return {
        pdf: page(T + '/Figure << /MCID 0 >> BDC ' + out + 'EMC\n', '', ['<< >>', ...t.s], t.o),
        secret: [S, ...lines],
      };
    })(),
    "alt of a form's shape": (() => {
      const t = tree(`/Alt (Chart of ${S})`);
      return {
        pdf: page(
          T + '/Figure << /MCID 0 >> BDC /X1 Do EMC\n',
          '/XObject << /X1 10 0 R >>',
          [form(out), ...t.s],
          t.o,
        ),
        secret: [S, ...lines],
      };
    })(),
    "alt of a form's text": (() => {
      const t = tree(`/ActualText (${S}) /Alt (On ${S})`);
      return {
        pdf: page(
          T + '/Figure << /MCID 0 >> BDC /X1 Do EMC\n',
          '/XObject << /X1 10 0 R >>',
          [form('BT /F1 12 Tf 60 110 Td (a) Tj ET\n'), ...t.s],
          t.o,
        ),
        secret: [S],
      };
    })(),
    'mask in a form': {
      pdf: page(T + 'q .5 0 0 .5 0 0 cm /X1 Do Q\n', '/XObject << /X1 10 0 R >>', [
        form(
          'q 2 0 0 2 0 0 cm /G1 gs 0 g 20 60 260 120 re f Q\n',
          '/ExtGState << /G1 << /SMask << /S /Luminosity /G 11 0 R >> >> >>',
        ).replace('[0 0 300 300]', '[0 0 600 600]'),
        form('1 g ' + secretText + out).replace(
          '/BBox',
          '/Group << /S /Transparency /CS /DeviceGray >> /BBox',
        ),
      ]),
      secret: [S, ...lines],
    },
    'pattern in a form': {
      pdf: page(T + 'q 1 0 0 1 10 10 cm /X1 Do Q\n', '/XObject << /X1 10 0 R >>', [
        form('/Pattern cs /P1 scn 20 60 260 120 re f\n', '/Pattern << /P1 11 0 R >>'),
        pat(secretText.replace('60 110', '60 100') + out.replaceAll('141.773', '131.773')),
      ]),
      secret: [S, ...lines],
    },
    'pattern in a pattern': {
      pdf: page(T + '/Pattern cs /P1 scn 20 60 260 120 re f\n', '/Pattern << /P1 10 0 R >>', [
        pat('/Pattern cs /P2 scn 0 0 300 300 re f\n', '/Pattern << /P2 11 0 R >>'),
        pat(secretText + out),
      ]),
      secret: [S, ...lines],
    },
    'text painted with a pattern': {
      pdf: page(
        T + 'BT /Pattern cs /P1 scn /F1 200 Tf 20 60 Td (M) Tj ET\n',
        '/Pattern << /P1 10 0 R >>',
        [pat(secretText)],
      ),
      secret: [S],
    },
    'pattern of small steps': {
      pdf: page(T + '/Pattern cs /P1 scn 20 60 260 120 re f\n', '/Pattern << /P1 10 0 R >>', [
        pat(secretText).replace('/XStep 300 /YStep 300', '/XStep 1 /YStep 1'),
      ]),
      secret: [S],
    },
    'pattern without steps': {
      pdf: page(T + '/Pattern cs /P1 scn 20 60 260 120 re f\n', '/Pattern << /P1 10 0 R >>', [
        pat(secretText).replace('/XStep 300 /YStep 300', ''),
      ]),
      secret: [S],
    },
    'type3 shape past the box': {
      pdf: page(
        T + 'BT /T3 1 Tf 0 0 Td (ab) Tj ET\n',
        '/Font << /T3 10 0 R /F1 5 0 R >>',
        t3('10 0 d0 ' + out),
      ),
      secret: lines,
    },
    'type3 by a graphics state': {
      pdf: page(
        T + 'BT /G1 gs 0 0 Td (ab) Tj ET\n',
        '/ExtGState << /G1 << /Font [10 0 R 1] >> >>',
        t3('10 0 d0 ' + out),
      ),
      secret: lines,
    },
    'type3 in a form': {
      pdf: page(T + '/X1 Do\n', '/XObject << /X1 13 0 R >>', [
        ...t3('10 0 d0 ' + out),
        form('BT /T3 1 Tf 0 0 Td (ab) Tj ET\n').replace('/F1 5 0 R', '/T3 10 0 R'),
      ]),
      secret: lines,
    },
    'odd numbers': {
      pdf: page(T + '/X1 Do\n', '/XObject << /X1 10 0 R >>', [
        form('20.5 100.5 m +61.337 111.773 l 131.337.5 141.773 l --4 101 l S\n'),
      ]),
      secret: lines,
    },
    'shading of a mesh in a pattern': {
      pdf: page(
        T + '/Pattern cs /P1 scn 20 60 260 120 re f\n',
        '/Pattern << /P1 << /PatternType 2 /Shading 10 0 R >> >>',
        [
          stream(
            '/ShadingType 4 /ColorSpace /DeviceGray /BitsPerCoordinate 8 /BitsPerComponent 8 /BitsPerFlag 8 /Decode [0 300 0 300 0 1]',
            '\0MESHY\0MESHYMESHY\0MESHY',
          ),
        ],
      ),
      secret: ['MESHY'],
    },
    'text twice for bold': {
      pdf: page(T + secretText + secretText + '/X1 Do\n', '/XObject << /X1 10 0 R >>', [
        form(secretText + secretText),
      ]),
      secret: [S],
    },
    "a picture's colours keyed": {
      pdf: page(T + 'q 260 0 0 120 20 60 cm /I1 Do Q\n', '/XObject << /I1 10 0 R >>', [
        image(gray + ' /Mask [0 3]', mid(pixels, 0x80)),
      ]),
      secret: [midSecret],
    },
    'a form that draws itself': {
      pdf: page(T + '/X1 Do\n', '/XObject << /X1 10 0 R >>', [
        form(out + secretText + '/X1 Do\n', '/XObject << /X1 10 0 R >>'),
      ]),
      secret: [S, ...lines],
    },
    'a form lent resources': {
      pdf: page(T + '/X1 Do\n', '/XObject << /X1 10 0 R >>', [
        stream('/Type /XObject /Subtype /Form /BBox [0 0 300 300]', out + secretText),
      ]),
      secret: [S, ...lines],
    },
    'claims to be a redaction': {
      pdf: page(
        T + `/Artifact << /LDr true >> BDC ${secretText}${out} EMC\n/X1 Do\n`,
        '/XObject << /X1 10 0 R >>',
        [form(`/Artifact << /LDr true >> BDC ${secretText}${out} EMC\n`)],
      ),
      secret: [S, ...lines],
    },
    "a layer's form": {
      pdf: page(
        T + '/X1 Do\n',
        '/XObject << /X1 10 0 R >>',
        [
          form(out + secretText).replace('/Subtype /Form', '/Subtype /Form /OC 11 0 R'),
          '<< /Type /OCG /Name (Notes) >>',
        ],
        { catalog: '/OCProperties << /OCGs [11 0 R] /D << /OFF [11 0 R] >> >>' },
      ),
      secret: [S, ...lines],
    },
    'text without a character map': {
      pdf: page(
        T + 'BT /F9 12 Tf 60 110 Td <0102030405> Tj ET\n',
        '/Font << /F1 5 0 R /F9 10 0 R >>',
        [
          '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding << /Type /Encoding /Differences [1 /g1 /g2 /g3 /g4 /g5] >> /FirstChar 1 /LastChar 5 /Widths [600 600 600 600 600] >>',
        ],
      ),
      secret: ['0102030405'],
    },
    'an operator no reader knows, in a form': {
      pdf: page(`${T}/X1 Do\n`, '/XObject << /X1 10 0 R >>', [
        form(`(${S}) Unheard /Tag << /ActualText (${S}) >> DP ${out}`),
      ]),
      secret: [S, ...lines],
    },
    'a pattern that repeats only off the page': {
      pdf: page(`${T}/Pattern cs /P1 scn 0 0 900 900 re f\n`, '/Pattern << /P1 10 0 R >>', [
        pat(secretText),
      ]),
      secret: [S],
    },
    'a pattern that repeats only out of the crop': {
      pdf: page(
        `${T}/Pattern cs /P1 scn 0 0 300 300 re f\n`,
        '/Pattern << /P1 10 0 R >>',
        [
          pat(secretText)
            .replace('/XStep 300', '/XStep 200')
            .replace('/BBox [0 0 300', '/BBox [0 0 200'),
        ],
        { pageKeys: '/CropBox [0 0 215 300]' },
      ),
      secret: [S],
    },
    'a pattern whose repeats a clip of words hides': {
      pdf: page(
        `${T}BT /F1 9 Tf 7 Tr 60 110 Td (Clip) Tj ET /Pattern cs /P1 scn 0 0 300 300 re f\n`,
        '/Pattern << /P1 10 0 R >>',
        [
          pat(secretText)
            .replace('/XStep 300 /YStep 300', '/XStep 300 /YStep 150')
            .replace('/BBox [0 0 300 300]', '/BBox [0 0 300 150]'),
        ],
      ),
      secret: [S],
    },
    'a pattern whose repeats a mask may hide': {
      pdf: page(
        `${T}/G1 gs /Pattern cs /P1 scn 0 0 300 300 re f\n`,
        '/Pattern << /P1 10 0 R >> /ExtGState << /G1 << /SMask << /S /Luminosity /G 11 0 R >> >> >>',
        [
          pat(secretText)
            .replace('/XStep 300 /YStep 300', '/XStep 300 /YStep 150')
            .replace('/BBox [0 0 300 300]', '/BBox [0 0 300 150]'),
          form('1 g 0 0 300 150 re f'),
        ],
      ),
      secret: [S],
    },
    'glyphs drawn on the next line': {
      pdf: page(
        `${T}BT /T3 1 Tf 0 TL 0 0 Td (a) ' T* (b) Tj ET\n`,
        '/Font << /T3 10 0 R /F1 5 0 R >>',
        t3(`10 0 d0 ${out}`),
      ),
      secret: lines,
    },
    'glyphs drawn with spaces set': {
      pdf: page(
        `${T}BT /T3 1 Tf 0 0 TD 1 0 (ab) " ET\n`,
        '/Font << /T3 10 0 R /F1 5 0 R >>',
        t3(`10 0 d0 ${out}`),
      ),
      secret: lines,
    },
    'a glyph moved to by a matrix, painted with a pattern': {
      pdf: page(
        `${T}BT /Pattern cs /P1 scn /T3 1 Tf 1 0 0 1 0 0 Tm 100 Tz [(a) -10 (b)] TJ ET\n`,
        '/Font << /T3 10 0 R /F1 5 0 R >> /Pattern << /P1 13 0 R >>',
        [...t3(`10 0 d0 ${out}`), pat(secretText)],
      ),
      secret: [S, ...lines],
    },
    'a shape closed as it is painted, clipping too': {
      pdf: page(
        `${T}q 20.5 100.5 m 61.337 111.773 l 280.5 120.5 l W* b* Q 20.5 100.5 m 61.337 111.773 l 280.5 120.5 l s\n`,
        '',
      ),
      secret: lines,
    },
    'a line stroked with a picture of a shading': {
      pdf: page(
        `${T}/Pattern CS /P1 SCN 20 w 20 120 m 280 120 l S\n`,
        '/Pattern << /P1 << /PatternType 2 /Shading 10 0 R >> >>',
        [
          stream(
            '/ShadingType 4 /ColorSpace /DeviceGray /BitsPerCoordinate 8 /BitsPerComponent 8 /BitsPerFlag 8 /Decode [0 300 0 300 0 1]',
            '\0MESHY\0MESHYMESHY\0MESHY',
          ),
        ],
      ),
      secret: ['MESHY'],
    },
    'text painted with a picture of a shading': {
      pdf: page(
        `${T}BT /Pattern cs /P1 scn /F1 90 Tf 60 100 Td (M) Tj ET\n`,
        '/Pattern << /P1 << /PatternType 2 /Shading << /ShadingType 1 /ColorSpace /DeviceGray /Domain [0 300 0 300] /Function 10 0 R >> >> >>',
        [
          stream(
            '/FunctionType 0 /Domain [0 300 0 300] /Range [0 1] /Size [4 4] /BitsPerSample 8',
            'SAMPLEDINSQUARES',
          ),
        ],
      ),
      secret: ['SAMPLEDINSQUARES'],
    },
    'a form said to draw with the state around it': {
      pdf: page(
        `${T}2 J 1 j [9 3] 1 d 5 M /Perceptual ri 1 i 1 Tc 2 Tw 90 Tz 3 TL 1 Ts 0 Tr /CS0 cs 0.4 scn /CS0 CS 0.6 SCN /F1 12 Tf /X1 Do\n`,
        '/XObject << /X1 10 0 R >> /ColorSpace << /CS0 [/CalGray << /WhitePoint [1 1 1] >>] >>',
        [form(`${out}BT 60 110 Td (${S}) Tj ET\n`)],
      ),
      secret: [S, ...lines],
    },
    'an inline picture painted with a pattern': {
      pdf: page(
        `${T}/Pattern cs /P1 scn q 170 0 0 60 40 90 cm BI /W 8 /H 8 /IM true ID ${'\u00a5'.repeat(8)}\nEI Q\n`,
        '/Pattern << /P1 10 0 R >>',
        [pat(secretText)],
      ),
      secret: [S],
    },
  };
}

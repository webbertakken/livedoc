// Test fixtures: small PDFs made here, so no file of anyone else's is committed, and the reader's binary as tests
// load it (a browser's worker fetches the same file as an asset).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as zlib from 'node:zlib';
import {
  CryptoKeySigner,
  PDF,
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfStream,
  PdfString,
  type PdfObject,
  PdfRef,
} from '@libpdf/core';
import { COMMENT_TEXT_MAX } from '@livedoc/live-updates';
import * as asn1js from 'asn1js';
import * as pkijs from 'pkijs';
import type { PdfDocumentInfo, PdfPropertiesRead } from '../engine-contract';
import { readDocumentProperties } from '../engine/document-properties-file';
import { heldBookmarks } from '../engine/bookmarks-file';
import type { BookmarkLook } from '../bookmarks';
import { readPageLabels } from '../engine/page-labels-file';
import { PageLabels } from '../page-labels';
import { loadTypesetter } from '../engine/typesetter';
import { readCertificateFile, signWithCertificate } from '../engine/certificate-signing';
import { Sfnt } from '../engine/sfnt';
import { subsetFace } from '../engine/subset-face';
import { woff2Tables } from '../engine/woff2';
import { PageName } from '../page-name';
import { PdfPermissions } from '../permissions';
import { CHANGED_WORDS, drawing, numberOf, objectIn, revised } from './signed-and-changed';

const require = createRequire(import.meta.url);

/** The reader's WebAssembly binary. */
export const readerWasm = (): Uint8Array =>
  readFileSync(require.resolve('@embedpdf/pdfium/pdfium.wasm'));

export const FIXTURE_LINE = 'The quick brown fox jumps over the lazy dog.';

/** A PDF of US Letter pages, each with one line of text 72 points in and 720 up, and its page number below it. */
export async function textPdf(pages = 2): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = PDF.create();
  for (let n = 1; n <= pages; n += 1) {
    const page = pdf.addPage({ width: 612, height: 792 });
    page.drawText(FIXTURE_LINE, { x: 72, y: 720, size: 12 });
    page.drawText(`Page ${n}`, { x: 72, y: 690, size: 12 });
  }
  return (await pdf.save()) as Uint8Array<ArrayBuffer>;
}

/** The words another program's header, footer and watermark draw on each page of `otherHeadersPdf`. */
export const OTHER_HEADER = 'Acme header';
export const OTHER_FOOTER = 'Acme footer';
export const OTHER_WATERMARK = 'DRAFT';

/**
 * `textPdf`'s pages, each with a header, a footer and a watermark another program added (document-tools.md "Another
 * program's headers and footers"): pagination artifacts without LiveDoc's set, the footer's properties named from the
 * page's `/Properties`, in a content stream of their own after the page's.
 */
export async function otherHeadersPdf(pages = 2): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = await PDF.load(await textPdf(pages));
  for (const page of pdf.getPages()) {
    const resources = page.dict.get('Resources');
    const own =
      resources instanceof PdfDict ? resources : (pdf.getObject(resources as PdfRef) as PdfDict);
    const fonts = own.get('Font');
    const fontDict = fonts instanceof PdfDict ? fonts : (pdf.getObject(fonts as PdfRef) as PdfDict);
    const [font] = [...fontDict.keys()];
    own.set(
      'Properties',
      PdfDict.of({
        Acme0: PdfDict.of({ Type: PdfName.of('Pagination'), Subtype: PdfName.of('Footer') }),
      }),
    );
    const text = (words: string, x: number, y: number) =>
      `BT /${font!.value} 10 Tf ${x} ${y} Td (${words}) Tj ET`;
    const content = [
      `/Artifact <</Subtype /Watermark /Type /Pagination>> BDC ${text(OTHER_WATERMARK, 250, 400)} EMC`,
      `/Artifact <</Subtype /Header /Type /Pagination>> BDC ${text(OTHER_HEADER, 72, 760)} EMC`,
      `/Artifact /Acme0 BDC ${text(OTHER_FOOTER, 72, 30)} EMC`,
    ].join('\n');
    const stream = pdf.register(PdfStream.fromDict({}, new TextEncoder().encode(content)));
    const contents = page.dict.get('Contents');
    page.dict.set(
      'Contents',
      contents instanceof PdfArray
        ? PdfArray.of(...contents, stream)
        : PdfArray.of(contents!, stream),
    );
  }
  return (await pdf.save()) as Uint8Array<ArrayBuffer>;
}

/** The grey another program's background fills each page of `otherBackgroundPdf` with: 0.8 of white, a byte 204. */
export const OTHER_BACKGROUND_GREY = 204;

/**
 * `textPdf`'s pages, each with a background another program added (document-tools.md "A background in the file"): a
 * pagination artifact of `/Subtype /Background` filling the page grey, in a content stream of its own before the page's.
 */
export async function otherBackgroundPdf(pages = 2): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = await PDF.load(await textPdf(pages));
  for (const page of pdf.getPages()) {
    const content =
      '/Artifact <</Subtype /Background /Type /Pagination>> BDC 0.8 g 0 0 612 792 re f EMC';
    const stream = pdf.register(PdfStream.fromDict({}, new TextEncoder().encode(content)));
    const contents = page.dict.get('Contents');
    page.dict.set(
      'Contents',
      contents instanceof PdfArray
        ? PdfArray.of(stream, ...contents)
        : PdfArray.of(stream, contents!),
    );
  }
  return (await pdf.save()) as Uint8Array<ArrayBuffer>;
}

/** The lines `addressesPdf` writes on its first page (objects.md "Links": Create links from addresses). */
export const ADDRESS_LINES = [
  'Visit www.livedoc.example or write to ada@example.com.',
  'The guide (https://example.org/guide) has more.',
] as const;

/** A PDF of two US Letter pages: `ADDRESS_LINES` on the first, 72 points in from 720 down, and `Page 2` on the second. */
export async function addressesPdf(): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = PDF.create();
  const first = pdf.addPage({ width: 612, height: 792 });
  ADDRESS_LINES.forEach((line, at) => first.drawText(line, { x: 72, y: 720 - 30 * at, size: 12 }));
  pdf.addPage({ width: 612, height: 792 }).drawText('Page 2', { x: 72, y: 720, size: 12 });
  return (await pdf.save()) as Uint8Array<ArrayBuffer>;
}

/** A face of the Fontsource packages cut to the characters of `text`, glyph ids kept, with a character map of them. */
/** A face's subset holding `text`'s glyphs; its OS/2 licence flags set to `fsType` where given. */
async function subsetOf(file: string, text: string, fsType?: number): Promise<Uint8Array> {
  const read = await woff2Tables(await markFaceFiles(file));
  const tables = new Map(read);
  if (fsType !== undefined) {
    const os2 = read.get('OS/2')!.slice();
    new DataView(os2.buffer).setUint16(8, fsType);
    tables.set('OS/2', os2);
  }
  const characters = Sfnt.characters(tables);
  const kept = new Map(
    [...new Set(text)].flatMap((character) => {
      const code = character.codePointAt(0)!;
      const glyph = characters.get(code);
      return glyph === undefined ? [] : [[code, glyph] as const];
    }),
  );
  return subsetFace(tables, kept.values(), kept);
}

/**
 * One US Letter page with a heading in Helvetica, which the file does not embed, then a line in Lora and a line in
 * Lora Bold, each embedded as a subset (editing-text.md "Formatting": Font, the page's own fonts).
 */
export async function pageFontsPdf(): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = PDF.create();
  const page = pdf.addPage({ width: 612, height: 792 });
  const line = 'A heading in Helvetica, set in Lora';
  const boldLine = 'Lora Bold sets this one';
  const lora = pdf.embedFont(await subsetOf('lora/files/lora-latin-400-normal.woff2', line));
  const bold = pdf.embedFont(await subsetOf('lora/files/lora-latin-700-normal.woff2', boldLine));
  page.drawText('A heading in Helvetica', { x: 72, y: 730, size: 14 });
  page.drawText(line, { x: 72, y: 690, size: 12, font: lora });
  page.drawText(boldLine, { x: 72, y: 600, size: 12, font: bold });
  return (await pdf.save()) as Uint8Array<ArrayBuffer>;
}

/** OS/2's fsType of a face its licence restricts: no embedding, so no editing (editing-text.md "Missing glyphs"). */
export const FS_TYPE_RESTRICTED = 0x0002;

/**
 * One US Letter page with a line in a Lora subset whose licence flags forbid editing, and a line in a Lora Bold one
 * whose flags allow it (editing-text.md "Missing glyphs": a font whose licence flags forbid editing).
 */
export async function lockedFontPdf(): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = PDF.create();
  const page = pdf.addPage({ width: 612, height: 792 });
  const line = 'A line its licence locks';
  const boldLine = 'Lora Bold sets this one';
  const locked = pdf.embedFont(
    await subsetOf('lora/files/lora-latin-400-normal.woff2', line, FS_TYPE_RESTRICTED),
  );
  const bold = pdf.embedFont(await subsetOf('lora/files/lora-latin-700-normal.woff2', boldLine));
  page.drawText(line, { x: 72, y: 690, size: 12, font: locked });
  page.drawText(boldLine, { x: 72, y: 600, size: 12, font: bold });
  return (await pdf.save()) as Uint8Array<ArrayBuffer>;
}

/** The left of the right column of `columnsPdf`, in points. */
export const COLUMNS_RIGHT_LEFT = 330;

/**
 * One US Letter page set in two columns under a heading across both, twelve lines a column 14 points apart, the left
 * column 72 points in and the right `COLUMNS_RIGHT_LEFT` (reading-surface.md "Phone and tablet": a double tap).
 */
export async function columnsPdf(): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = PDF.create();
  const page = pdf.addPage({ width: 612, height: 792 });
  page.drawText('Two columns under one heading across them both', {
    x: 72,
    y: 730,
    size: 14,
  });
  for (let row = 0; row < 12; row += 1) {
    const y = 690 - row * 14;
    page.drawText(`Left column line ${row + 1} reads on and on`, { x: 72, y, size: 11 });
    page.drawText(`Right column line ${row + 1} reads on too`, {
      x: COLUMNS_RIGHT_LEFT,
      y,
      size: 11,
    });
  }
  return (await pdf.save()) as Uint8Array<ArrayBuffer>;
}

/**
 * A PDF written by hand from its objects (object 1 is the catalogue), for the files no writer makes: one with no
 * pages, one locked by a handler the reader does not know. `latin1` writes each character as one byte, so a stream
 * may hold any bytes.
 */
export function rawPdf(
  objects: readonly string[],
  trailer = '',
  latin1 = false,
): Uint8Array<ArrayBuffer> {
  let body = '%PDF-1.7\n';
  const offsets: number[] = [];
  objects.forEach((object, at) => {
    offsets.push(body.length);
    body += `${at + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R ${trailer} >>\nstartxref\n${xref}\n%%EOF\n`;
  return latin1
    ? Uint8Array.from(body, (c) => c.charCodeAt(0) & 0xff)
    : new Uint8Array(new TextEncoder().encode(body));
}

/** The text of `type3Pdf`'s line set in its Type 3 font, and of its line in Helvetica. */
export const TYPE3_TEXT = 'abba';
export const TYPE3_PLAIN_TEXT = 'Plain words in Helvetica';

/**
 * One US Letter page with a line in a Type 3 font, its glyphs drawn as squares and mapped to the letters a and b, and a
 * line in Helvetica (editing-text.md "Missing glyphs": a Type 3 font has no characters to type with).
 */
export function type3Pdf(): Uint8Array<ArrayBuffer> {
  const square = '800 0 0 0 750 750 d1 0 0 750 750 re f';
  const cmap = [
    '/CIDInit /ProcSet findresource begin 12 dict begin begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def /CMapType 2 def',
    '1 begincodespacerange <00> <FF> endcodespacerange',
    '2 beginbfchar <61> <0061> <62> <0062> endbfchar',
    'endcmap CMapName currentdict /CMapResource defineresource pop end end',
  ].join('\n');
  const content = [
    `BT /T3 24 Tf 72 700 Td (${TYPE3_TEXT}) Tj ET`,
    `BT /F1 12 Tf 72 600 Td (${TYPE3_PLAIN_TEXT}) Tj ET`,
  ].join('\n');
  const stream = (body: string, dict = '') =>
    `<< ${dict} /Length ${body.length} >>\nstream\n${body}\nendstream`;
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /T3 5 0 R /F1 6 0 R >> >> /Contents 4 0 R >>',
    stream(content),
    '<< /Type /Font /Subtype /Type3 /FontBBox [0 0 750 750] /FontMatrix [0.001 0 0 0.001 0 0] /CharProcs << /a 7 0 R /b 7 0 R >> /Encoding << /Type /Encoding /Differences [97 /a /b] >> /FirstChar 97 /LastChar 98 /Widths [800 800] /ToUnicode 8 0 R /Resources << >> >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    stream(square),
    stream(cmap),
  ]);
}

/** One blank page with no text, held in object 3: its name is `p:3`. */
export const blankPagePdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
  ]);

/** A well-formed PDF whose page tree holds no page. */
export const noPagesPdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf(['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [] /Count 0 >>']);

/** A PDF locked by the security handler named: one the reader does not open. */
export const lockedPdf = (handler: string): Uint8Array<ArrayBuffer> =>
  rawPdf(
    [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
      `<< /Filter /${handler} /V 1 /R 2 /Length 40 >>`,
    ],
    '/Encrypt 4 0 R /ID [<00112233445566778899aabbccddeeff> <00112233445566778899aabbccddeeff>]',
  );

/** The same PDF with its cross-reference pointer spoiled: readers rebuild it, and no writer can append to it. */
export function spoiled(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const text = Buffer.from(bytes)
    .toString('latin1')
    .replace(/startxref/g, 'startxxxx');
  return new Uint8Array(Buffer.from(text, 'latin1'));
}

const PAGE = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> >>';

/** Three pages labelled "i", "ii" and "A-1": lower-case roman numerals, then a prefix with decimals. */
export const labelledPdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /PageLabels << /Nums [0 << /S /r >> 2 << /S /D /P (A-) >>] >> >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R] /Count 3 >>',
    PAGE,
    PAGE,
    PAGE,
  ]);

/** Five pages turned as the file says: by a quarter, a half, three quarters, not at all, and by no quarter turn. */
export const rotatedPdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R 6 0 R 7 0 R] /Count 5 >>',
    ...[90, 180, 270, 0, 45].map(
      (turn) => `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Rotate ${turn} >>`,
    ),
  ]);

/** One page, and in its catalogue an entry of other software's, with its own words: nothing LiveDoc reads. */
export const privateDataPdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /OtherSoftware << /Words (kept as it came) /Deep 4 0 R >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    PAGE,
    '<< /Unknown /Thing /Numbers [1 2 3] >>',
  ]);

/** One page with one text field named "name", valued "Ada": an interactive form. */
export const fieldsPdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [4 0 R] >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots [4 0 R] >>',
    '<< /Type /Annot /Subtype /Widget /FT /Tx /T (name) /V (Ada) /Rect [72 700 272 720] /P 3 0 R >>',
  ]);

/**
 * One page with a comb field "postcode" of six boxes, empty, and a text field "town" of at most 12 characters; both
 * written in Helvetica at 12 points.
 */
export const combPdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [4 0 R 5 0 R] /DA (/Helv 12 Tf 0 g) /DR << /Font << /Helv 6 0 R >> >> >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Annots [4 0 R 5 0 R] >>',
    '<< /Type /Annot /Subtype /Widget /FT /Tx /T (postcode) /Ff 16777216 /MaxLen 6 /Rect [72 700 252 720] /P 3 0 R /F 4 >>',
    '<< /Type /Annot /Subtype /Widget /FT /Tx /T (town) /MaxLen 12 /V (Delft) /Rect [72 660 272 680] /P 3 0 R /F 4 >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ]);

/**
 * One page of a form to fill, each field labelled on the page and written in Helvetica: "name" (a text field), "notes"
 * (multi-line), "postcode" (a comb of six), "agree" (a tick box), "size" (a radio group, Small and Large), "country"
 * (a dropdown of three) and "languages" (a list that takes several, of three). Every field starts empty.
 */
export function fillablePdf(): Uint8Array<ArrayBuffer> {
  const widget = (rect: string, rest: string): string =>
    `<< /Type /Annot /Subtype /Widget /Rect [${rect}] /P 3 0 R /F 4 ${rest.includes('/MK') ? '' : '/MK << /BC [0.5 0.5 0.5] >> '}${rest} >>`;
  const labels = [
    [700, 'Name'],
    [640, 'Notes'],
    [560, 'Postcode'],
    [520, 'I agree'],
    [480, 'Size: Small, Large'],
    [440, 'Country'],
    [360, 'Languages'],
  ] as const;
  const words = labels.map(([y, text]) => `BT /F1 11 Tf 72 ${y + 5} Td (${text}) Tj ET`).join('\n');
  const tick = (on: string) =>
    `/AP << /N << /${on} 13 0 R /Off 14 0 R >> >> /MK << /BC [0.5 0.5 0.5] /CA (4) >> /DA (/ZaDb 0 Tf 0 g)`;
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [4 0 R 5 0 R 6 0 R 7 0 R 8 0 R 11 0 R 12 0 R] /DA (/Helv 11 Tf 0 g) /DR << /Font << /Helv 15 0 R /ZaDb 16 0 R >> >> >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 15 0 R >> >> /Contents 17 0 R /Annots [4 0 R 5 0 R 6 0 R 7 0 R 9 0 R 10 0 R 11 0 R 12 0 R] >>',
    widget('180 695 420 715', '/FT /Tx /T (name) /TU (Your name)'),
    widget('180 600 420 655', '/FT /Tx /T (notes) /Ff 4096'),
    widget('180 555 330 575', '/FT /Tx /T (postcode) /Ff 16777216 /MaxLen 6'),
    widget('180 515 196 531', `/FT /Btn /T (agree) /V /Off /AS /Off ${tick('Yes')}`),
    '<< /FT /Btn /Ff 49152 /T (size) /V /Off /Kids [9 0 R 10 0 R] >>',
    widget('180 475 196 491', `/Parent 8 0 R /AS /Off ${tick('Small')}`),
    widget('260 475 276 491', `/Parent 8 0 R /AS /Off ${tick('Large')}`),
    widget(
      '180 435 330 455',
      '/FT /Ch /Ff 131072 /T (country) /Opt [(Netherlands) (Norway) (Portugal)] /V ()',
    ),
    widget(
      '180 340 330 395',
      '/FT /Ch /Ff 2097152 /T (languages) /Opt [(Dutch) (English) (Portuguese)]',
    ),
    stream('/Type /XObject /Subtype /Form /BBox [0 0 16 16]', '0 g 3 3 10 10 re f'),
    stream('/Type /XObject /Subtype /Form /BBox [0 0 16 16]', ''),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /ZapfDingbats >>',
    stream('', words),
  ]);
}

/**
 * One page of an order form whose behaviour is Acrobat's own scripts, written in Helvetica: "qty" (a number, no
 * decimals), "price" (dollars, a range of 0 to 1000), "total" (read-only, qty times price, in dollars), "double"
 * (total times 2 in the simplified field notation), "due" (a date, dd/mm/yyyy), "shout" (a script of its own) and
 * "broken" (the sum of a field the form lacks).
 * The calculation order is double, then total, as the file says.
 */
export function scriptedPdf(): Uint8Array<ArrayBuffer> {
  const js = (code: string) => `<< /S /JavaScript /JS (${code.replace(/[()\\]/g, '\\$&')}) >>`;
  const widget = (bottom: number, rest: string): string =>
    `<< /Type /Annot /Subtype /Widget /FT /Tx /Rect [180 ${bottom} 380 ${bottom + 20}] /P 3 0 R /F 4 /MK << /BC [0.5 0.5 0.5] >> ${rest} >>`;
  const dollars = 'AFNumber_Format(2, 0, 0, 0, "$", true);';
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [4 0 R 5 0 R 6 0 R 7 0 R 8 0 R 9 0 R 11 0 R] /CO [7 0 R 6 0 R 11 0 R] /DA (/Helv 11 Tf 0 g) /DR << /Font << /Helv 10 0 R >> >> >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Annots [4 0 R 5 0 R 6 0 R 7 0 R 8 0 R 9 0 R 11 0 R] >>',
    widget(
      700,
      `/T (qty) /V (2) /AA << /K ${js('AFNumber_Keystroke(0, 1, 0, 0, "", true);')} /F ${js('AFNumber_Format(0, 1, 0, 0, "", true);')} >>`,
    ),
    widget(
      660,
      `/T (price) /V (12.5) /AA << /K ${js('AFNumber_Keystroke(2, 0, 0, 0, "$", true);')} /F ${js(dollars)} /V ${js('AFRange_Validate(true, 0, true, 1000);')} >>`,
    ),
    widget(
      620,
      `/T (total) /Ff 1 /V (25) /AA << /C ${js('AFSimple_Calculate("PRD", new Array ("qty", "price"));')} /F ${js(dollars)} >>`,
    ),
    widget(
      580,
      `/T (double) /Ff 1 /V (50) /AA << /C ${js('/** BVCALC total * 2 EVCALC **/ event.value = AFMakeNumber(getField("total").value) * 2;')} >>`,
    ),
    widget(
      540,
      `/T (due) /AA << /K ${js('AFDate_KeystrokeEx("dd/mm/yyyy");')} /F ${js('AFDate_FormatEx("dd/mm/yyyy");')} >>`,
    ),
    widget(500, `/T (shout) /AA << /F ${js('event.value = event.value.toUpperCase();')} >>`),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    widget(460, `/T (broken) /AA << /C ${js('AFSimple_Calculate("SUM", "nowhere");')} >>`),
  ]);
}

/**
 * Two pages of a form to move through, written in Helvetica. The first says `Tabs /R` and declares its fields out of
 * reading order: "town" (low left), "surname" (top right, a point above "given"), "given" (top left, required) and
 * "ref" (read-only, valued "A-17"), so its rows read given, surname, town. The second says no order: "email" then
 * "phone", as declared.
 */
export function tabbedPdf(): Uint8Array<ArrayBuffer> {
  const widget = (page: number, rect: string, rest: string): string =>
    `<< /Type /Annot /Subtype /Widget /FT /Tx /Rect [${rect}] /P ${page} 0 R /F 4 /MK << /BC [0.5 0.5 0.5] >> ${rest} >>`;
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [5 0 R 6 0 R 7 0 R 8 0 R 9 0 R 10 0 R] /DA (/Helv 11 Tf 0 g) /DR << /Font << /Helv 11 0 R >> >> >> >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Tabs /R /Annots [5 0 R 6 0 R 7 0 R 8 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Annots [9 0 R 10 0 R] >>',
    widget(3, '72 600 272 620', '/T (town)'),
    widget(3, '320 701 520 721', '/T (surname)'),
    widget(3, '72 700 272 720', '/T (given) /Ff 2'),
    widget(3, '72 500 272 520', '/T (ref) /Ff 1 /V (A-17)'),
    widget(4, '72 700 272 720', '/T (email)'),
    widget(4, '72 650 272 670', '/T (phone)'),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ]);
}

/**
 * A form with picture fields (fields.md "Picture fields"), as Acrobat's Image field is made: `photo` (72, 560 to
 * 272, 700) asks for its icon by its action and shows a grey face; `badge` shows in two places (320, 600 to 420, 700
 * and 320, 450 to 420, 550), each asking by its mouse-up action. `logo` shows an icon and asks for none, and `print`
 * asks but its layout shows no icon: both are Buttons.
 */
export function picturePdf(): Uint8Array<ArrayBuffer> {
  const asks = '<< /S /JavaScript /JS (event.target.buttonImportIcon\\(\\);) >>';
  const button = (rest: string): string =>
    `<< /Type /Annot /Subtype /Widget /FT /Btn /Ff 65536 /P 3 0 R /F 4 ${rest} >>`;
  const face = '0.6 g 0 0 200 140 re f';
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [4 0 R 5 0 R 8 0 R 9 0 R] >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Annots [4 0 R 6 0 R 7 0 R 8 0 R 9 0 R] >>',
    button(`/T (photo) /Rect [72 560 272 700] /MK << /TP 1 >> /A ${asks} /AP << /N 10 0 R >>`),
    '<< /FT /Btn /Ff 65536 /T (badge) /Kids [6 0 R 7 0 R] >>',
    `<< /Type /Annot /Subtype /Widget /Parent 5 0 R /P 3 0 R /F 4 /Rect [320 600 420 700] /MK << /TP 1 >> /AA << /U ${asks} >> >>`,
    `<< /Type /Annot /Subtype /Widget /Parent 5 0 R /P 3 0 R /F 4 /Rect [320 450 420 550] /MK << /TP 1 >> /AA << /U ${asks} >> >>`,
    button('/T (logo) /Rect [72 400 172 450] /MK << /TP 1 >>'),
    button(`/T (print) /Rect [72 300 172 330] /MK << /TP 0 /CA (Print) >> /A ${asks}`),
    `<< /Type /XObject /Subtype /Form /BBox [0 0 200 140] /Length ${face.length} >>\nstream\n${face}\nendstream`,
  ]);
}

/** What a file that says nothing of itself answers: no protection, no properties, no form. */
export const plainDocument: PdfDocumentInfo = {
  version: '1.7',
  encrypted: false,
  permissions: PdfPermissions.all(),
  properties: {
    title: '',
    author: '',
    subject: '',
    keywords: '',
    creator: '',
    producer: '',
    created: '',
    modified: '',
  },
  tagged: false,
  form: 'none',
  scripts: 0,
};

/** The text fixture, or `file`, with protection set as given: an open password, a permissions password, what is asked. */
export async function protectedPdf(
  protection: Parameters<PDF['setProtection']>[0],
  file?: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = await PDF.load(file ?? (await textPdf(2)));
  pdf.setProtection(protection);
  return (await pdf.save()) as Uint8Array<ArrayBuffer>;
}

/**
 * Two pages and an outline: "Chapter 1" (to a point on page one) holding "Section 1.1" (to page two), then
 * "Website" (an address), "Run it" (a launch) and "Elsewhere" (another file). Section 1.1 is bold and red; Website is
 * italic, with a flag the standard does not name.
 */
export const outlinePdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /Outlines 5 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    PAGE,
    PAGE,
    '<< /Type /Outlines /First 6 0 R /Last 10 0 R /Count 5 >>',
    '<< /Title (Chapter 1) /Parent 5 0 R /Next 8 0 R /First 7 0 R /Last 7 0 R /Count 1 /Dest [3 0 R /XYZ 72 720 0] >>',
    '<< /Title (Section 1.1) /Parent 6 0 R /F 2 /C [0.8 0 0] /Dest [4 0 R /Fit] >>',
    '<< /Title (Website) /Parent 5 0 R /Prev 6 0 R /Next 9 0 R /F 5 /A << /S /URI /URI (https://example.com/a) >> >>',
    '<< /Title (Run it) /Parent 5 0 R /Prev 8 0 R /Next 10 0 R /A << /S /Launch /F (calc.exe) >> >>',
    '<< /Title (Elsewhere) /Parent 5 0 R /Prev 9 0 R /A << /S /GoToR /F (other.pdf) /D [0 /Fit] >> >>',
  ]);

/** An outline whose second bookmark names itself as the one after it, and whose third holds its own parent. */
export const circularOutlinePdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /Outlines 4 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    PAGE,
    '<< /Type /Outlines /First 5 0 R /Last 6 0 R /Count 2 >>',
    '<< /Title (One) /Parent 4 0 R /Next 6 0 R /First 5 0 R /Dest [3 0 R /Fit] >>',
    '<< /Title (Two) /Parent 4 0 R /Prev 5 0 R /Next 6 0 R /Dest [3 0 R /Fit] >>',
  ]);

/** An outline of `count` bookmarks in a row, each to the one page. */
export function longOutlinePdf(count: number): Uint8Array<ArrayBuffer> {
  const first = 5;
  const items = Array.from({ length: count }, (_, at) => {
    const next = at + 1 < count ? `/Next ${first + at + 1} 0 R` : '';
    return `<< /Title (Bookmark ${at + 1}) /Parent 4 0 R ${next} /Dest [3 0 R /Fit] >>`;
  });
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /Outlines 4 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    PAGE,
    `<< /Type /Outlines /First ${first} 0 R /Last ${first + count - 1} 0 R /Count ${count} >>`,
    ...items,
  ]);
}

const link = (bottom: number, rest: string): string =>
  `<< /Type /Annot /Subtype /Link /Rect [72 ${bottom} 172 ${bottom + 20}] ${rest} >>`;

/**
 * Two pages; on the first, five links one under the other: to a point on page two, to an address, to a script, to
 * another file, and a launch.
 */
export const linksPdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots [5 0 R 6 0 R 7 0 R 8 0 R 9 0 R] >>',
    PAGE,
    link(700, '/Dest [4 0 R /XYZ 10 20 0]'),
    link(660, '/A << /S /URI /URI (https://example.com/a) >>'),
    link(620, '/A << /S /URI /URI (javascript:alert\\(1\\)) >>'),
    link(580, '/A << /S /GoToR /F (other.pdf) /D [0 /Fit] >>'),
    link(540, '/A << /S /Launch /F (calc.exe) >>'),
  ]);

/**
 * Two pages and named places (objects.md "Named places"): in a tree of two leaves "appendix" (page two, its top),
 * "bad" (no destination), "intro" (a point on page one, an object of its own), "gone" (a page not in the file) and
 * "shared" (page one, a dictionary's `D`); in the older `Dests` "old" (a point on page two) and "shared" again (page
 * two, which the tree's wins over). On page one four links: by `Dest` to "intro", by a name to "old", by a go-to
 * action to "appendix", and to "missing", which no place is; a bookmark to "intro".
 */
export const placesPdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /Names << /Dests 5 0 R >> /Dests 8 0 R /Outlines 9 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots [11 0 R 12 0 R 13 0 R 14 0 R] >>',
    PAGE,
    '<< /Kids [6 0 R 7 0 R] >>',
    '<< /Limits [(appendix) (intro)] /Names [(appendix) [4 0 R /Fit] (bad) 42 (intro) 10 0 R] >>',
    '<< /Limits [(gone) (shared)] /Names [(gone) [99 0 R /Fit] (shared) << /D [3 0 R /XYZ 0 500 0] >>] >>',
    '<< /old [4 0 R /XYZ 10 300 0] /shared [4 0 R /Fit] >>',
    '<< /Type /Outlines /First 15 0 R /Last 15 0 R /Count 1 >>',
    '[3 0 R /XYZ 72 720 0]',
    link(700, '/Dest (intro)'),
    link(660, '/Dest /old'),
    link(620, '/A << /S /GoTo /D (appendix) >>'),
    link(580, '/Dest (missing)'),
    '<< /Title (Intro) /Parent 9 0 R /Dest (intro) >>',
  ]);

/**
 * An outline of every other way a bookmark leads: a go-to action with a place, one with none, a script, a go-to into
 * an embedded file, nothing at all, a page that is not in the file, and an address that is empty. And one page with
 * a link that leads nowhere, and a highlight the file gives no name.
 */
export const actionsPdf = (): Uint8Array<ArrayBuffer> => {
  const item = (n: number, title: string, rest: string, last = false): string =>
    `<< /Title (${title}) /Parent 4 0 R ${last ? '' : `/Next ${n + 1} 0 R`} ${rest} >>`;
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /Outlines 4 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots [12 0 R 13 0 R] >>',
    '<< /Type /Outlines /First 5 0 R /Last 11 0 R /Count 7 >>',
    item(5, 'Go to', '/A << /S /GoTo /D [3 0 R /XYZ 5 6 0] >>'),
    item(6, 'Go nowhere', '/A << /S /GoTo >>'),
    item(7, 'Script', '/A << /S /JavaScript /JS (app.alert\\(1\\)) >>'),
    item(8, 'Embedded', '/A << /S /GoToE /F (inner.pdf) /D [0 /Fit] >>'),
    item(9, 'Nothing', ''),
    item(10, 'Missing page', '/Dest [99 /Fit]'),
    item(11, 'Empty address', '/A << /S /URI /URI () >>', true),
    link(700, ''),
    '<< /Type /Annot /Subtype /Highlight /Rect [72 700 172 720] /QuadPoints [72 720 172 720 72 700 172 700] >>',
  ]);
};

/** An outline `depth` bookmarks deep, each the only child of the one before. */
export function deepOutlinePdf(depth: number): Uint8Array<ArrayBuffer> {
  const first = 5;
  const items = Array.from({ length: depth }, (_, at) => {
    const child = at + 1 < depth ? `/First ${first + at + 1} 0 R /Last ${first + at + 1} 0 R` : '';
    return `<< /Title (Level ${at + 1}) /Parent ${at === 0 ? 4 : first + at - 1} 0 R ${child} >>`;
  });
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /Outlines 4 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    PAGE,
    `<< /Type /Outlines /First ${first} 0 R /Last ${first} 0 R /Count 1 >>`,
    ...items,
  ]);
}

/**
 * A form that is only XFA (fields.md 'XFA'): no field of its own, its one page saying in Helvetica to open it
 * elsewhere, as such files do; its XFA data an empty stream.
 */
export const xfaPdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /NeedsRendering true /AcroForm << /Fields [] /XFA 4 0 R >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /H 6 0 R >> >> /Contents 5 0 R >>',
    '<< /Length 0 >>\nstream\n\nendstream',
    stream(
      '',
      'BT /H 14 Tf 72 700 Td (Please wait... this form opens in software that reads XFA.) Tj ET',
    ),
    HELVETICA_FONT,
  ]);

const HELVETICA_FONT = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';

/**
 * One page with one text field named "name", valued "Ada", under a Helvetica "Name", beside an XFA form whose data
 * holds the same value. `apart`: the AcroForm is an object of its own, as most software writes it, rather than held
 * in the catalogue.
 */
export function xfaFieldsPdf(apart = false): Uint8Array<ArrayBuffer> {
  const data =
    '<xfa:datasets xmlns:xfa="http://www.xfa.org/schema/xfa-data/1.0/"><xfa:data><form><name>Ada</name></form></xfa:data></xfa:datasets>';
  const acroForm =
    '<< /Fields [4 0 R] /XFA [(datasets) 5 0 R] /DA (/Helv 12 Tf 0 g) /DR << /Font << /Helv 7 0 R >> >> >>';
  return rawPdf([
    `<< /Type /Catalog /Pages 2 0 R /AcroForm ${apart ? '8 0 R' : acroForm} >>`,
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /H 7 0 R >> >> /Contents 6 0 R /Annots [4 0 R] >>',
    '<< /Type /Annot /Subtype /Widget /FT /Tx /T (name) /TU (Your name) /V (Ada) /DA (/Helv 12 Tf 0 g) /Rect [72 680 272 700] /P 3 0 R >>',
    stream('', data),
    stream('', 'BT /H 12 Tf 72 706 Td (Name) Tj ET'),
    HELVETICA_FONT,
    ...(apart ? [acroForm] : []),
  ]);
}

export const stream = (dictionary: string, body: string): string =>
  `<< ${dictionary} /Length ${body.length} >>\nstream\n${body}\nendstream`;

/**
 * One page of marks as files hold them: a highlight with its colour, opacity, author, words and dates under its own
 * name; a reply to it, a state reply and a grouped caret; a pop-up, which is no mark; a note the file gives neither
 * name nor colour, and a reply to that; and a note whose words run past any limit. `listApart`: the page names its
 * list of marks as an object of its own, as most software writes it, rather than holding the list itself.
 */
export function marksPdf(longWords = 0, listApart = false): Uint8Array<ArrayBuffer> {
  const at = '/Rect [72 700 172 720]';
  const list = '[4 0 R 5 0 R 6 0 R 7 0 R 8 0 R 9 0 R 10 0 R 11 0 R]';
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Annots ${listApart ? '12 0 R' : list} >>`,
    `<< /Type /Annot /Subtype /Highlight ${at} /QuadPoints [72 720 172 720 72 700 172 700] /NM (hl-1) /C [1 0.5 0] /CA 0.5 /T (Grace) /Contents (Check this) /Subj (Fact) /M (D:20261121140203Z) /CreationDate (D:20261120090000Z) /Popup 8 0 R >>`,
    `<< /Type /Annot /Subtype /Text ${at} /NM (re-1) /IRT 4 0 R /T (Ada) /Contents (Agreed) /M (D:20261121150000Z) >>`,
    `<< /Type /Annot /Subtype /Text ${at} /NM (st-1) /IRT 4 0 R /T (Ada) /State (Accepted) /StateModel (Review) >>`,
    `<< /Type /Annot /Subtype /Caret ${at} /NM (ca-1) /IRT 4 0 R /RT /Group >>`,
    `<< /Type /Annot /Subtype /Popup ${at} /Parent 4 0 R >>`,
    '<< /Type /Annot /Subtype /Text /Rect [-99999 5 99999 20] /C [] /CA 7 >>',
    `<< /Type /Annot /Subtype /Text ${at} /IRT 9 0 R >>`,
    `<< /Type /Annot /Subtype /Text ${at} /NM (long) /Contents (${'w'.repeat(longWords)}) >>`,
    ...(listApart ? [list] : []),
  ]);
}

/**
 * One page with two marks another program made, each drawn by the file (marks.md "Changing a mark": marks the file
 * arrived with): a blue Rectangle by Grace named `their-box`, 150 by 100 points at 100 in and 600 up; and a red
 * Drawing of one stroke from 100 to 300 at 550 up, which the file names by its object only.
 */
/**
 * One page with a comment as a file holds it (files-print-and-sync.md "PDF without comments"): a square whose words are
 * a comment, a reply to it, and a note of its own.
 */
export function commentedPdf(): Uint8Array<ArrayBuffer> {
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Annots [4 0 R 5 0 R 6 0 R] >>',
    '<< /Type /Annot /Subtype /Square /NM (box) /Rect [100 600 250 700] /C [0 0 1] /T (Grace) /F 4 /Contents (Check the totals) >>',
    '<< /Type /Annot /Subtype /Text /NM (reply) /Rect [100 600 250 700] /IRT 4 0 R /RT /R /T (Ada) /F 28 /Contents (Done) >>',
    '<< /Type /Annot /Subtype /Text /NM (note) /Rect [300 300 320 320] /T (Ada) /F 4 /Contents (A note) >>',
  ]);
}

export function fileMarksPdf(): Uint8Array<ArrayBuffer> {
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Annots [4 0 R 5 0 R] >>',
    '<< /Type /Annot /Subtype /Square /NM (their-box) /Rect [100 600 250 700] /C [0 0 1] /BS << /W 4 >> /T (Grace) /F 4 /AP << /N 6 0 R >> >>',
    '<< /Type /Annot /Subtype /Ink /Rect [96 546 304 564] /InkList [[100 550 200 560 300 550]] /C [1 0 0] /BS << /W 4 >> /T (Grace) /F 4 >>',
    stream('/Type /XObject /Subtype /Form /BBox [0 0 150 100]', '0 0 1 RG 4 w 2 2 146 96 re S'),
  ]);
}

/**
 * One page with a form as files hold them: a text field "applicant.city" (inside "applicant") valued "Delft" and
 * labelled; a multi-line read-only required one; a password field holding a value; a tick box that is on; a radio
 * group "colour" of two buttons, the second on; a dropdown that takes a value of one's own and a list that takes several, of three options each; a push button; an empty
 * signature field; and a field hidden from view.
 */
export function formPdf(options = 3): Uint8Array<ArrayBuffer> {
  const widget = (bottom: number, rest: string): string =>
    `<< /Type /Annot /Subtype /Widget /Rect [72 ${bottom} 272 ${bottom + 20}] /P 3 0 R ${rest} >>`;
  const opt = Array.from({ length: options }, (_, n) => `(Option ${n + 1})`).join(' ');
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [4 0 R 6 0 R 7 0 R 8 0 R 9 0 R 12 0 R 13 0 R 14 0 R 15 0 R 16 0 R] >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Annots [5 0 R 6 0 R 7 0 R 8 0 R 10 0 R 11 0 R 12 0 R 13 0 R 14 0 R 15 0 R 16 0 R] >>',
    '<< /T (applicant) /Kids [5 0 R] >>',
    widget(700, '/Parent 4 0 R /FT /Tx /T (city) /V (Delft) /TU (The city you live in)'),
    widget(660, '/FT /Tx /T (notes) /Ff 4099 /V (Line one)'),
    widget(620, '/FT /Tx /T (secret) /Ff 8192 /V (hunter2)'),
    widget(580, '/FT /Btn /T (agree) /V /Yes /AS /Yes /AP << /N << /Yes 17 0 R /Off 17 0 R >> >>'),
    '<< /FT /Btn /Ff 32768 /T (colour) /V /blue /Kids [10 0 R 11 0 R] >>',
    widget(540, '/Parent 9 0 R /AS /Off /AP << /N << /red 17 0 R /Off 17 0 R >> >>'),
    widget(500, '/Parent 9 0 R /AS /blue /AP << /N << /blue 17 0 R /Off 17 0 R >> >>'),
    widget(460, `/FT /Ch /Ff 393216 /T (country) /Opt [${opt}] /V (Option 2)`),
    widget(420, `/FT /Ch /Ff 2097152 /T (languages) /Opt [${opt}] /V [(Option 1) (Option 3)]`),
    widget(
      380,
      '/FT /Btn /Ff 65536 /T (send) /A << /S /SubmitForm /F (https://example.com/submit) >>',
    ),
    widget(340, '/FT /Sig /T (signature)'),
    widget(300, '/FT /Tx /T (unseen) /F 2 /V (kept)'),
    stream('/Type /XObject /Subtype /Form /BBox [0 0 200 20]', ''),
  ]);
}

/**
 * One page with one text field the file has drawn: its appearance fills its box, 200 by 20 points at 72 in and 700
 * up, with black.
 */
export const drawnFieldPdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [4 0 R] >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Annots [4 0 R] >>',
    '<< /Type /Annot /Subtype /Widget /Rect [72 700 272 720] /P 3 0 R /F 4 /FT /Tx /T (city) /V (Delft) /AP << /N 5 0 R >> >>',
    stream('/Type /XObject /Subtype /Form /BBox [0 0 200 20]', '0 0 0 rg 0 0 200 20 re f'),
  ]);

/** One page and two embedded files: "notes.txt" with its size, type and description said, and "run.exe" with none. */
export const embeddedFilesPdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /Names << /EmbeddedFiles << /Names [(notes.txt) 4 0 R (run.exe) 6 0 R] >> >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    PAGE,
    '<< /Type /Filespec /F (notes.txt) /UF (notes.txt) /Desc (Meeting notes) /EF << /F 5 0 R >> >>',
    stream('/Type /EmbeddedFile /Subtype /text#2Fplain /Params << /Size 5 >>', 'hello'),
    '<< /Type /Filespec /F (../run.exe) /EF << /F 7 0 R >> >>',
    stream('/Type /EmbeddedFile', 'MZ'),
  ]);

/** One page carrying a one-page PDF, "inner.pdf", and a file that only says it is one, "fake.pdf". */
export const embeddedPdfPdf = (): Uint8Array<ArrayBuffer> => {
  const inner = new TextDecoder().decode(
    rawPdf([
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      PAGE,
    ]),
  );
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /Names << /EmbeddedFiles << /Names [(inner.pdf) 4 0 R (fake.pdf) 6 0 R] >> >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    PAGE,
    '<< /Type /Filespec /F (inner.pdf) /UF (inner.pdf) /EF << /F 5 0 R >> >>',
    stream('/Type /EmbeddedFile /Subtype /application#2Fpdf', inner),
    '<< /Type /Filespec /F (fake.pdf) /EF << /F 7 0 R >> >>',
    stream('/Type /EmbeddedFile', 'not a pdf'),
  ]);
};

/**
 * One page and three PDF layers: "Plan" shown, "Notes" hidden, "Border" shown and locked; then as many more, each
 * shown, as `more` says.
 */
export function layersPdf(more = 0): Uint8Array<ArrayBuffer> {
  const extra = Array.from({ length: more }, (_, n) => n + 7);
  const all = [4, 5, 6, ...extra].map((n) => `${n} 0 R`).join(' ');
  return rawPdf([
    `<< /Type /Catalog /Pages 2 0 R /OCProperties << /OCGs [${all}] /D << /Order [${all}] /OFF [5 0 R] /Locked [6 0 R] >> >> >>`,
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    PAGE,
    '<< /Type /OCG /Name (Plan) >>',
    '<< /Type /OCG /Name (Notes) >>',
    '<< /Type /OCG /Name (Border) >>',
    ...extra.map((n) => `<< /Type /OCG /Name (Layer ${n}) >>`),
  ]);
}

/**
 * One page drawing two squares, each in a PDF layer: "Plan" a black one at 72 to 172 points, shown; "Notes" a red one
 * at 300 to 400 points, hidden by the file.
 */
export const layeredDrawingPdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /OCProperties << /OCGs [5 0 R 6 0 R] /D << /Order [5 0 R 6 0 R] /OFF [6 0 R] >> >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Properties << /Plan 5 0 R /Notes 6 0 R >> >> >>',
    stream(
      '',
      '/OC /Plan BDC 0 0 0 rg 72 72 100 100 re f EMC /OC /Notes BDC 1 0 0 rg 300 300 100 100 re f EMC',
    ),
    '<< /Type /OCG /Name (Plan) >>',
    '<< /Type /OCG /Name (Notes) >>',
  ]);

/**
 * One page and two signature fields signed by hand, neither with bytes that are a signature: the first certifies
 * the file, allowing fields to be filled, and says a byte range of two runs; the second says no byte range.
 */
export const signaturesPdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [4 0 R 5 0 R] /SigFlags 3 >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Annots [4 0 R 5 0 R] >>',
    '<< /Type /Annot /Subtype /Widget /FT /Sig /T (first) /Rect [0 0 0 0] /P 3 0 R /V 6 0 R >>',
    '<< /Type /Annot /Subtype /Widget /FT /Sig /T (second) /Rect [0 0 0 0] /P 3 0 R /V 7 0 R >>',
    '<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /adbe.pkcs7.detached /ByteRange [0 10 20 30] /Contents <0011223344> /Reason (Certified) /M (D:20261121140203Z) /Reference [<< /Type /SigRef /TransformMethod /DocMDP /TransformParams << /Type /TransformParams /P 2 /V /1.2 >> >>] >>',
    '<< /Type /Sig /Filter /Adobe.PPKLite /Contents <00> >>',
  ]);

const SIGNER_NAME = [
  ['2.5.4.3', 'Ada Lovelace'],
  ['2.5.4.10', 'Analytical Engines'],
] as const;

/** A certificate made here for a key made here, naming "Ada Lovelace" of "Analytical Engines", issued by itself. */
async function selfSigned(): Promise<{ key: CryptoKey; certificate: Uint8Array }> {
  const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  // A key pair, as asked: the check is for runtimes whose types answer either (a Worker's).
  if (!('privateKey' in keys)) throw new Error('no key pair was made');
  const certificate = new pkijs.Certificate();
  certificate.version = 2;
  certificate.serialNumber = new asn1js.Integer({ value: 0x1234 });
  for (const name of [certificate.issuer, certificate.subject])
    for (const [type, value] of SIGNER_NAME)
      name.typesAndValues.push(
        new pkijs.AttributeTypeAndValue({ type, value: new asn1js.Utf8String({ value }) }),
      );
  certificate.notBefore.value = new Date(Date.UTC(2026, 0, 1));
  certificate.notAfter.value = new Date(Date.UTC(2036, 0, 1));
  await certificate.subjectPublicKeyInfo.importKey(keys.publicKey);
  await certificate.sign(keys.privateKey, 'SHA-256');
  return { key: keys.privateKey, certificate: new Uint8Array(certificate.toSchema().toBER(false)) };
}

/**
 * The text fixture signed with a certificate made here (Ada Lovelace, Analytical Engines), for the reason given,
 * at 14:02:03 UTC on 21 November 2026 by the signer's clock.
 */
export async function signedPdf(reason = 'I approve'): Promise<Uint8Array<ArrayBuffer>> {
  const { key, certificate } = await selfSigned();
  return signedWith(await textPdf(1), key, certificate, reason, 0);
}

/** `bytes` signed with a certificate made here, as the signed fixture is. */
export async function signedCopy(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const { key, certificate } = await selfSigned();
  return signedWith(bytes, key, certificate, 'I approve', 0);
}

/** The bytes signed by the key and certificate given, for the reason given, `hours` after 14:02:03 UTC on 21 Nov 2026. */
async function signedWith(
  bytes: Uint8Array<ArrayBuffer>,
  key: CryptoKey,
  certificate: Uint8Array,
  reason: string,
  hours: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = await PDF.load(bytes);
  const signed = await pdf.sign({
    signer: new CryptoKeySigner(key, certificate, 'EC', 'ECDSA'),
    reason,
    signingTime: new Date(Date.UTC(2026, 10, 21, 14 + hours, 2, 3)),
  });
  return signed.bytes as Uint8Array<ArrayBuffer>;
}

/**
 * The signed fixture signed once more by the same signer, an hour later, "I approve too", as an addition: the first
 * signature then covers the file before later changes (signing.md "The signatures panel").
 */
export async function twiceSignedPdf(): Promise<Uint8Array<ArrayBuffer>> {
  const { key, certificate } = await selfSigned();
  const once = await signedWith(await textPdf(1), key, certificate, 'I approve', 0);
  return signedWith(once, key, certificate, 'I approve too', 1);
}
/** The signed fixture with a square mark added on its page afterwards, as an addition another reader writes. */
export async function signedThenMarkedPdf(): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = await PDF.load(await signedPdf());
  pdf.getPages()[0]!.addSquareAnnotation({ rect: { x: 72, y: 600, width: 120, height: 60 } });
  return (await pdf.save({ incremental: true })) as Uint8Array<ArrayBuffer>;
}
/** The signed fixture as another program saved it: other words on its page, and a harmless mark beside them. */
export async function signedThenRewordedPdf(): Promise<Uint8Array<ArrayBuffer>> {
  const signed = await signedPdf();
  const page = numberOf(signed, /\/Type \/Page\s/);
  const mark = 40;
  return revised(signed, {
    objects: [
      [numberOf(signed, /54686520/), drawing(CHANGED_WORDS)],
      [page, objectIn(signed, page).replace(/>>\s*$/, `/Annots [${mark} 0 R] >>`)],
      [
        mark,
        '<< /Type /Annot /Subtype /Square /Rect [500 740 520 760] /NM (m1) /C [1 0 0] /F 4 >>',
      ],
    ],
  });
}
/**
 * The signed page written again whole with a long note added (signing.md "Changes after a signature": a rewrite): its
 * signature's range still ends inside the file, but the bytes there are no longer the file it signed, which opens as
 * no PDF.
 */
export async function signedThenRewrittenPdf(): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = await PDF.load(await signedPdf());
  pdf.getPages()[0]!.addSquareAnnotation({
    rect: { x: 72, y: 600, width: 120, height: 60 },
    contents: 'Rewritten. '.repeat(2000),
  });
  return (await pdf.save({ incremental: false })) as Uint8Array<ArrayBuffer>;
}
/**
 * One page signed visibly by the test signer's certificate file (Ada Lovelace, password `livedoc`) in a box at
 * 72, 600 to 252, 654, its field `Signature_1`, at 17:20 UTC on 4 December 2026.
 */
export async function visiblySignedPdf(): Promise<Uint8Array<ArrayBuffer>> {
  const now = new Date(Date.UTC(2026, 11, 4, 17, 20));
  const file = new Uint8Array(
    readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'certificates', 'signer.p12')),
  );
  const read = await readCertificateFile(file, 'livedoc', now);
  if (!read.ok) throw new Error(read.reason);
  const made = await signWithCertificate(await textPdf(1), read.signer, {
    reason: 'I approve',
    now,
    visible: {
      place: { kind: 'box', page: 0, rect: [72, 600, 252, 654] },
      lines: ['Signed by Ada Lovelace', 'Reason: I approve'],
    },
  });
  if (!made.ok) throw new Error(made.reason);
  return made.bytes;
}
export { scalingPdf } from './scaling';
export { taggedPdf } from './tagged';
export { xmpPdf } from './metadata';
export { claimingPdf } from './claims';
export { croppedPicturesPdf, pictureStreamsOf, RED_BLUE_JPEG } from './cropped-pictures';
export {
  testPki,
  TEST_PKI_CRL,
  TEST_PKI_OCSP,
  TEST_PKI_SIGNER,
  TEST_PKI_TIME_STAMPS,
  type TestPki,
} from './test-pki';
export {
  testTimeStampAuthority,
  testTimeStampQuery,
  TEST_TIME_STAMP_AUTHORITY,
  type TestTimeStampAuthority,
} from './time-stamps';

const reviewedAt = (seconds: number) => `D:202611211400${String(seconds).padStart(2, '0')}Z`;
const reviewedString = (text: string) => PdfString.fromString(text);
const reviewedBox = () => PdfArray.of(...[72, 700, 180, 730].map((n) => PdfNumber.of(n)));

/** A file as another reader writes comments (comments.md "In the file"): a highlight with words and replies out of date order, a state, a Text
 *  box's own words, one answered, a Note with no name, a grouped member, an empty shape, and a page two thread. */
export async function reviewedPdf(): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = await PDF.load(await textPdf(2));
  const [one, two] = pdf.getPages();
  const add = (page: typeof one, entries: Record<string, unknown>): PdfRef => {
    const ref = pdf.register(
      PdfDict.of({
        Type: PdfName.of('Annot'),
        Rect: reviewedBox(),
        ...(entries as Record<string, never>),
      }),
    );
    const list = page!.dict.getArray('Annots');
    if (list) list.push(ref);
    else page!.dict.set('Annots', PdfArray.of(ref));
    return ref;
  };
  const highlight = add(one, {
    Subtype: PdfName.of('Highlight'),
    NM: reviewedString('h1'),
    Contents: reviewedString('Check this figure'),
    T: reviewedString('Kim'),
    CreationDate: reviewedString(reviewedAt(1)),
  });
  add(one, {
    Subtype: PdfName.of('Text'),
    IRT: highlight,
    RT: PdfName.of('R'),
    NM: reviewedString('r-late'),
    Contents: reviewedString('Fixed now'),
    T: reviewedString('Lee'),
    CreationDate: reviewedString(reviewedAt(9)),
  });
  add(one, {
    Subtype: PdfName.of('Text'),
    IRT: highlight,
    NM: reviewedString('r-early'),
    Contents: reviewedString('x'.repeat(COMMENT_TEXT_MAX + 10)),
    T: reviewedString('Kim'),
    M: reviewedString(reviewedAt(5)),
  });
  add(one, {
    Subtype: PdfName.of('Text'),
    IRT: highlight,
    NM: reviewedString('h1-state'),
    StateModel: reviewedString('Review'),
    State: reviewedString('Accepted'),
    M: reviewedString(reviewedAt(10)),
  });
  add(one, {
    Subtype: PdfName.of('FreeText'),
    NM: reviewedString('box'),
    Contents: reviewedString('Words of a box'),
  });
  const answered = add(one, {
    Subtype: PdfName.of('FreeText'),
    NM: reviewedString('box2'),
    Contents: reviewedString('Another box'),
  });
  add(one, {
    Subtype: PdfName.of('Text'),
    IRT: answered,
    NM: reviewedString('box2-reply'),
    Contents: reviewedString('About the box'),
    T: reviewedString('Kim'),
    CreationDate: reviewedString(reviewedAt(3)),
  });
  add(one, {
    Subtype: PdfName.of('Text'),
    Contents: reviewedString('A loose note'),
    CreationDate: reviewedString(reviewedAt(2)),
  });
  add(one, {
    Subtype: PdfName.of('Square'),
    IRT: highlight,
    RT: PdfName.of('Group'),
    NM: reviewedString('member'),
    Contents: reviewedString('Grouped words'),
  });
  add(one, { Subtype: PdfName.of('Square'), NM: reviewedString('empty') });
  add(two, {
    Subtype: PdfName.of('Square'),
    NM: reviewedString('sq2'),
    Contents: reviewedString('On page two'),
    T: reviewedString('Lee'),
  });
  return (await pdf.save()) as Uint8Array<ArrayBuffer>;
}

/** The reviewed file with two more states given its highlight (comments.md "In the file"): Lee's Rejected before its
 *  Accepted, and a state no reader names after it. */
export async function reviewedWithStatesPdf(): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = await PDF.load(await reviewedPdf());
  const [one] = pdf.getPages();
  const list = one!.dict.getArray('Annots')!;
  const highlight = list
    .toArray()
    .find(
      (entry) => (pdf.getObject(entry as PdfRef) as PdfDict).getString('NM')?.asString() === 'h1',
    ) as PdfRef;
  const state = (entries: Record<string, PdfObject>) =>
    list.push(
      pdf.register(
        PdfDict.of({
          Type: PdfName.of('Annot'),
          Subtype: PdfName.of('Text'),
          Rect: reviewedBox(),
          IRT: highlight,
          StateModel: reviewedString('Review'),
          ...entries,
        }),
      ),
    );
  state({
    NM: reviewedString('h1-rejected'),
    State: PdfName.of('Rejected'),
    T: reviewedString('Lee'),
    CreationDate: reviewedString(reviewedAt(7)),
  });
  state({
    NM: reviewedString('h1-unnamed'),
    State: reviewedString('Weighed'),
    M: reviewedString(reviewedAt(11)),
  });
  return (await pdf.save()) as Uint8Array<ArrayBuffer>;
}

/** An annotation of a file as a test reads it: its name, kind, words, the name of the annotation it answers, and the
 *  review state a state reply gives. */
export type FileAnnotation = {
  readonly name: string | null;
  readonly kind: string | undefined;
  readonly contents: string | undefined;
  readonly answers: string | null;
  readonly state?: string;
};

/** Every annotation of the file's pages, page by page: what a test checks a baked file holds (comments.md "In the
 *  file"). */
/** Each page's turn as a file says it, in its order: what a reader turns it by. */
export async function pageTurnsOf(bytes: Uint8Array): Promise<number[]> {
  const pdf = await PDF.load(bytes.slice());
  return pdf.getPages().map((page) => page.rotation);
}

export async function fileAnnotationsOf(bytes: Uint8Array): Promise<FileAnnotation[]> {
  const pdf = await PDF.load(bytes.slice());
  return pdf.getPages().flatMap((page) => {
    const annotations = page.getAnnotations();
    return annotations.map((annotation) => {
      const irt = annotation.dict.getRef('IRT');
      const answered = irt && annotations.find((a) => a.ref?.objectNumber === irt.objectNumber);
      const state = annotation.dict.getString('State')?.asString();
      return {
        name: annotation.name,
        kind: annotation.dict.getName('Subtype')?.value,
        contents: annotation.dict.getString('Contents')?.asString(),
        answers: answered ? answered.name : null,
        ...(state === undefined ? {} : { state }),
      };
    });
  });
}

/** A link of a file as a test reads it: its border's width and style, its colour and whether it is locked. */
export type FileLinkLook = {
  readonly width: number | undefined;
  readonly style: string | undefined;
  readonly colour: readonly number[] | undefined;
  readonly locked: boolean;
};

/** Every link of the file's pages, page by page: what a test checks a baked file holds (objects.md "In the file"). */
export async function fileLinksOf(bytes: Uint8Array): Promise<FileLinkLook[]> {
  const pdf = await PDF.load(bytes.slice());
  return pdf.getPages().flatMap((page) =>
    page
      .getAnnotations()
      .filter((annotation) => annotation.dict.getName('Subtype')?.value === 'Link')
      .map(({ dict }) => {
        const border = dict.getDict('BS');
        const colour = dict.getArray('C');
        return {
          width: border?.getNumber('W')?.value,
          style: border?.getName('S')?.value,
          colour: colour
            ?.toArray()
            .flatMap((n) => (n instanceof PdfNumber ? [Math.floor(n.value * 255)] : [])),
          locked: ((dict.getNumber('F')?.value ?? 0) & 128) !== 0,
        };
      }),
  );
}

/**
 * Two pages of fields and marks to flatten (document-tools.md "Flattening"), each drawn by the file: on page one a
 * text field "one" reading "Field one", a field "quiet" reading "Field quiet" that does not print, a printing
 * rectangle "box-one" and one that does not print, "box-quiet", each answered by a reply ("re-one", "re-quiet"); on
 * page two a field "two" reading "Field two" and a rectangle "box-two"; and a field "both" shown on both pages.
 */
export function flattenablePdf(): Uint8Array<ArrayBuffer> {
  const widget = (name: string, page: number, flags: number, look: number, bottom: number) =>
    `<< /Type /Annot /Subtype /Widget /FT /Tx /T (${name}) /V (${name}) /F ${flags} /P ${page} 0 R /Rect [72 ${bottom} 272 ${bottom + 20}] /DA (/Helv 12 Tf 0 g) /AP << /N ${look} 0 R >> >>`;
  const box = (name: string, page: number, flags: number, bottom: number) =>
    `<< /Type /Annot /Subtype /Square /NM (${name}) /F ${flags} /P ${page} 0 R /Rect [300 ${bottom} 400 ${bottom + 50}] /C [0 0 1] /AP << /N 17 0 R >> >>`;
  const reply = (name: string, to: number) =>
    `<< /Type /Annot /Subtype /Text /NM (${name}) /IRT ${to} 0 R /Rect [300 700 320 720] /Contents (Agreed) /F 4 >>`;
  const words = (text: string) =>
    stream(
      '/Type /XObject /Subtype /Form /BBox [0 0 200 20] /Resources << /Font << /Helv 5 0 R >> >>',
      `BT /Helv 12 Tf 2 5 Td (${text}) Tj ET`,
    );
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [6 0 R 7 0 R 8 0 R 18 0 R] /DA (/Helv 12 Tf 0 g) /DR << /Font << /Helv 5 0 R >> >> >> >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Annots [6 0 R 8 0 R 9 0 R 10 0 R 11 0 R 12 0 R 19 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Annots [7 0 R 13 0 R 20 0 R] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    widget('one', 3, 4, 14, 700),
    widget('two', 4, 4, 15, 700),
    widget('quiet', 3, 0, 16, 600),
    box('box-one', 3, 4, 500),
    box('box-quiet', 3, 0, 400),
    reply('re-one', 9),
    reply('re-quiet', 10),
    box('box-two', 4, 4, 500),
    words('Field one'),
    words('Field two'),
    words('Field quiet'),
    stream('/Type /XObject /Subtype /Form /BBox [0 0 100 50]', '0 0 1 RG 2 w 1 1 98 48 re S'),
    '<< /FT /Tx /T (both) /V (both) /DA (/Helv 12 Tf 0 g) /Kids [19 0 R 20 0 R] >>',
    '<< /Type /Annot /Subtype /Widget /Parent 18 0 R /F 4 /P 3 0 R /Rect [72 300 272 320] /AP << /N 21 0 R >> >>',
    '<< /Type /Annot /Subtype /Widget /Parent 18 0 R /F 4 /P 4 0 R /Rect [72 300 272 320] /AP << /N 21 0 R >> >>',
    words('Field both'),
  ]);
}

/** The names of the fields a PDF holds, as the writer reads them: what a test checks a flattened file lacks. */
export async function fieldNamesOf(bytes: Uint8Array): Promise<string[]> {
  const pdf = await PDF.load(bytes.slice());
  return (
    pdf
      .getForm()
      ?.getFields()
      .map((field) => field.name) ?? []
  );
}

/** The PDF layers a file names, by their names, as the writer reads them. */
export async function layerNamesOf(bytes: Uint8Array): Promise<string[]> {
  const pdf = await PDF.load(bytes.slice());
  return pdf.getLayers().map((layer) => layer.name);
}

/** A field's value as the writer reads it, or undefined where the PDF holds no field of that name. */
export async function fieldValueOf(bytes: Uint8Array, name: string): Promise<unknown> {
  const pdf = await PDF.load(bytes.slice());
  return pdf.getForm()?.getField(name)?.getValue();
}

/** The text of each page of a PDF, as the writer reads it: what a test checks a made file holds. */
export async function pageTextsOf(bytes: Uint8Array): Promise<string[]> {
  const pdf = await PDF.load(bytes);
  return pdf.getPages().map((page) => page.extractText().text);
}

/** Each page's content streams, decoded and joined, as Latin-1 text: what a test checks a written page draws. */
export async function pageContentsOf(bytes: Uint8Array): Promise<string[]> {
  const pdf = await PDF.load(bytes.slice());
  const resolve = (value: unknown) => (value instanceof PdfRef ? pdf.getObject(value) : value);
  return pdf.getPages().map((page) => {
    const contents = resolve(page.dict.get('Contents'));
    const list = contents instanceof PdfArray ? [...contents] : [contents];
    return list
      .map((each) => resolve(each))
      .filter((each): each is PdfStream => each instanceof PdfStream)
      .map((stream) => new TextDecoder('latin1').decode(stream.getDecodedData()))
      .join('\n');
  });
}

/**
 * Each page's label as the file's page labels give it, null where they give none (organising-pages.md "Page labels"):
 * what a test checks a written file labels.
 */
export async function pageLabelsOf(bytes: Uint8Array): Promise<(string | null)[]> {
  const pdf = await PDF.load(bytes.slice());
  const names = pdf.getPages().map((_, at): PageName => `p:${at + 1}`);
  return PageLabels.labels(names, PageLabels.fileStarts(names, readPageLabels(pdf, names.length)));
}

/**
 * The file's properties as Properties reads them (document-tools.md "Description"): what a test checks a written file
 * says of itself, in its information dictionary and its XMP metadata alike.
 */
export async function propertiesOf(bytes: Uint8Array): Promise<PdfPropertiesRead> {
  const pdf = await PDF.load(bytes.slice());
  return readDocumentProperties(pdf, bytes);
}

/** The file's bookmarks as the writer walks them, each its title and depth (document-tools.md "Changing bookmarks"). */
export async function bookmarksOf(bytes: Uint8Array): Promise<[string, number][]> {
  const pdf = await PDF.load(bytes.slice());
  return heldBookmarks(pdf).map(({ title, depth }) => [title, depth]);
}

/** A written file's bookmarks, each its title and look: bold, italic, colour, and its style flags as written. */
export async function bookmarkLooksOf(
  bytes: Uint8Array,
): Promise<[string, BookmarkLook, number][]> {
  const pdf = await PDF.load(bytes.slice());
  return heldBookmarks(pdf).map(({ title, look, ref }) => {
    const dict = ref ? pdf.getObject(ref) : null;
    const flags = dict instanceof PdfDict ? (dict.getNumber('F')?.value ?? 0) : 0;
    return [title, look, flags];
  });
}

/** Where `darkPagesPdf`'s first page draws its parts, in page points: left, bottom, width, height. */
export const DARK_PAGES_PARTS = {
  ink: [72, 700, 200, 40],
  photograph: [72, 400, 200, 200],
  chart: [340, 400, 200, 100],
} as const;

/** A picture's samples as hex: 64 by 64, RGB, each pixel `colour(x, y)`. */
const pictureHex = (colour: (x: number, y: number) => [number, number, number]): string => {
  let out = '';
  for (let y = 0; y < 64; y += 1)
    for (let x = 0; x < 64; x += 1)
      out += colour(x, y)
        .map((value) => value.toString(16).padStart(2, '0'))
        .join('');
  return `${out}>`;
};
const PICTURE =
  '/Type /XObject /Subtype /Image /Width 64 /Height 64 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /ASCIIHexDecode';

/**
 * Dark pages' file (dark-pages.md "The recolouring"): on page one, a black bar of ink on white paper, a photograph (a
 * picture of thousands of colours) and a chart's bar (a picture of two, drawn through a form); pictures never judged:
 * one too small, one of a bit a pixel, one off the page; on page two the photograph covering the page, as a scan does.
 */
export function darkPagesPdf(): Uint8Array<ArrayBuffer> {
  const at = (part: readonly number[]) => part.join(' ');
  const [inkX, inkY, inkW, inkH] = DARK_PAGES_PARTS.ink;
  const photograph = pictureHex((x, y) => [x * 4, y * 4, (x * y) % 256]);
  const chart = pictureHex((x) => (x < 32 ? [51, 102, 204] : [255, 255, 255]));
  const page = (contents: number) =>
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Photo 7 0 R /Form 8 0 R /Small 9 0 R /Mask 10 0 R >> >> /Contents ${contents} 0 R >>`;
  const placed = (part: readonly number[], name: string) => {
    const [x, y, w, h] = part;
    return `q ${w} 0 0 ${h} ${x} ${y} cm /${name} Do Q`;
  };
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    page(5),
    page(6),
    stream(
      '',
      `0 0 0 rg ${at([inkX, inkY, inkW, inkH])} re f ${placed(DARK_PAGES_PARTS.photograph, 'Photo')} ${placed(DARK_PAGES_PARTS.chart, 'Form')} ${placed([500, 650, 30, 30], 'Small')} ${placed([400, 600, 100, 100], 'Mask')} ${placed([700, 100, 100, 100], 'Photo')}`,
    ),
    stream('', placed([0, 0, 612, 792], 'Photo')),
    stream(PICTURE, photograph),
    stream(
      '/Type /XObject /Subtype /Form /BBox [0 0 1 1] /Resources << /XObject << /Chart 11 0 R >> >>',
      '/Chart Do',
    ),
    stream(
      PICTURE.replace('/Width 64 /Height 64', '/Width 8 /Height 8'),
      `${'ff0000'.repeat(64)}>`,
    ),
    stream(
      '/Type /XObject /Subtype /Image /Width 64 /Height 64 /ColorSpace /DeviceGray /BitsPerComponent 1 /Filter /ASCIIHexDecode',
      `${'aa'.repeat(512)}>`,
    ),
    stream(PICTURE, chart),
  ]);
}

/** The mark faces' files as a browser fetches them, read from the Fontsource packages (marks.md "Loading"). */
export const markFaceFiles = async (file: string): Promise<Uint8Array<ArrayBuffer>> =>
  new Uint8Array(readFileSync(require.resolve(`@fontsource/${file}`)));

/** A typesetter with the faces named loaded from the Fontsource packages. */
export async function typesetterOf(ids: readonly string[]) {
  const loaded = await loadTypesetter(
    ids.map((face) => ({ face, text: '' })),
    markFaceFiles,
  );
  if (!loaded.ok) throw new Error(`${loaded.face} did not load`);
  return loaded.typesetter;
}

/**
 * A PNG of `width` by `height` pixels, each `rgba` (red, green, blue, alpha a byte each): a custom stamp's picture
 * (custom-stamps.md). Written by hand, its rows unfiltered, packed by Node's zlib.
 */
export function pngOf(
  width: number,
  height: number,
  rgba: readonly [number, number, number, number],
): Uint8Array {
  const chunk = (type: string, data: Uint8Array): Buffer => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, 'latin1');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
    return Buffer.concat([head, data, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const row = Buffer.concat([
    Buffer.from([0]),
    Buffer.from(Array.from({ length: width }, () => rgba).flat()),
  ]);
  const pixels = zlib.deflateSync(Buffer.concat(Array.from({ length: height }, () => row)));
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header),
      chunk('IDAT', pixels),
      chunk('IEND', new Uint8Array()),
    ]),
  );
}

/** A 4 by 2 JPEG of one blue (#3366cc), as ImageMagick writes it: a picture a PDF may hold as its own bytes. */
export const TINY_JPEG = Uint8Array.from(
  Buffer.from(
    '/9j/4AAQSkZJRgABAQAAAAAAAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAACAAQDAREAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAAB//EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAVAQEBAAAAAAAAAAAAAAAAAAAHCP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AC9UAkf/2Q==',
    'base64',
  ),
);

/**
 * A page's pictures (opening.md "What is read": a page's pictures), drawn in this order: the JPEG at 100 by 50 points
 * from (10, 20), held as its own bytes; the photograph (64 by 64 pixels, its colour x * 4, y * 4, x * y) at 64 points
 * from (200, 300); and the chart's bar through a form placed twice its size at (300, 400), drawn in it 20 by 10.
 * Written with each byte as a character, so the JPEG's bytes stay as they are.
 */
export function picturesPdf(): Uint8Array<ArrayBuffer> {
  const jpeg = String.fromCharCode(...TINY_JPEG);
  const pdf = rawPdf(
    [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Jpeg 5 0 R /Photo 6 0 R /Form 7 0 R >> >> /Contents 4 0 R >>',
      stream(
        '',
        'q 100 0 0 50 10 20 cm /Jpeg Do Q q 64 0 0 64 200 300 cm /Photo Do Q q 2 0 0 2 300 400 cm /Form Do Q',
      ),
      stream(
        '/Type /XObject /Subtype /Image /Width 4 /Height 2 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode',
        jpeg,
      ),
      stream(
        PICTURE,
        pictureHex((x, y) => [x * 4, y * 4, (x * y) % 256]),
      ),
      stream(
        '/Type /XObject /Subtype /Form /BBox [0 0 100 100] /Resources << /XObject << /Chart 8 0 R >> >>',
        'q 20 0 0 10 0 0 cm /Chart Do Q',
      ),
      stream(
        PICTURE,
        pictureHex((x) => (x < 32 ? [51, 102, 204] : [255, 255, 255])),
      ),
    ],
    '',
    true,
  );
  return pdf;
}

/**
 * A flat form (fields.md "The page's lines and boxes"): one page of no fields drawing a 100-point box at 72,600 and a
 * 14-point tick box at 300,600 (each `re`), an underline 200 long at 72,500, a half-point filled rule at 72,450, a box
 * of four sides closed at 300,450, an upright line at 500,100, and what is no line: a curve, a slanted line and a
 * stroke 3 points long; a form drawn at 100,100 holding a 20-point box; and its labels: "Name" in Times at 14
 * points above the underline, "Ref" in Courier at 9 points beside the tick box.
 */
export const flatFormPdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Fx 5 0 R >> /Font << /T 6 0 R /C 7 0 R >> >> /Contents 4 0 R >>',
    stream(
      '',
      [
        'BT /T 14 Tf 72 505 Td (Name) Tj ET BT /C 9 Tf 330 604 Td (Ref) Tj ET',
        '0 0 0 RG 1 w 72 600 100 100 re S 300 600 14 14 re S',
        '72 500 m 272 500 l S 0 0 0 rg 72 450 200 0.5 re f',
        '300 450 m 320 450 l 320 470 l 300 470 l h S 500 100 m 500 200 l S',
        '400 300 m 420 340 440 340 460 300 c S 400 400 m 450 450 l S 72 400 m 75 400 l S',
        'q 1 0 0 1 100 100 cm /Fx Do Q',
      ].join(' '),
    ),
    stream('/Type /XObject /Subtype /Form /BBox [0 0 50 50]', '0 0 0 RG 0 0 20 20 re S'),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>',
  ]);

/**
 * A flat form with a comb row (fields.md "Comb spacing"): six boxes 18 wide and 20 high side by side from 72, 600,
 * and a Helvetica 10 "Postcode" over them.
 */
export const combFormPdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /H 5 0 R >> >> /Contents 4 0 R >>',
    stream(
      '',
      [
        'BT /H 10 Tf 72 626 Td (Postcode) Tj ET 0 0 0 RG 1 w',
        ...Array.from({ length: 6 }, (_, at) => `${72 + at * 18} 600 18 20 re`),
        'S',
      ].join(' '),
    ),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]);

/** A circle of radius `r` about `x`, `y`, drawn as four curves and closed, as programs draw one. */
const circlePath = (x: number, y: number, r: number): string => {
  const k = r * 0.5523;
  return [
    `${x + r} ${y} m`,
    `${x + r} ${y + k} ${x + k} ${y + r} ${x} ${y + r} c`,
    `${x - k} ${y + r} ${x - r} ${y + k} ${x - r} ${y} c`,
    `${x - r} ${y - k} ${x - k} ${y - r} ${x} ${y - r} c`,
    `${x + k} ${y - r} ${x + r} ${y - k} ${x + r} ${y} c h S`,
  ].join(' ');
};

/**
 * A flat form with radio buttons (building-fields.md "Detecting fields"): "Size:" in Helvetica 10 at 72,600, then a
 * row of three circles 10 across centred at 120, 170 and 220 on 604, each with "S", "M" or "L" on its right; "Pay by"
 * at 72,520, under it a column of two circles centred at 77 on 505 and 489, "Card" and "Cash" on their right; and a
 * circle alone at 300,400, "I agree" on its right; and an oval 30 across and 10 high, which is no circle.
 */
export const radioFormPdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /H 5 0 R >> >> /Contents 4 0 R >>',
    stream(
      '',
      [
        'BT /H 10 Tf 72 600 Td (Size:) Tj ET',
        'BT /H 10 Tf 128 600 Td (S) Tj ET BT /H 10 Tf 178 600 Td (M) Tj ET BT /H 10 Tf 228 600 Td (L) Tj ET',
        'BT /H 10 Tf 72 520 Td (Pay by) Tj ET',
        'BT /H 10 Tf 86 501 Td (Card) Tj ET BT /H 10 Tf 86 485 Td (Cash) Tj ET',
        'BT /H 10 Tf 308 396 Td (I agree) Tj ET',
        '0 0 0 RG 1 w',
        circlePath(120, 604, 5),
        circlePath(170, 604, 5),
        circlePath(220, 604, 5),
        circlePath(77, 505, 5),
        circlePath(77, 489, 5),
        circlePath(300, 400, 5),
        'q 3 0 0 1 400 300 cm',
        circlePath(0, 0, 5),
        'Q',
      ].join(' '),
    ),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]);

/** Each page's name in `bytes`, in order, as the engine names them, read by the writer alone. */
export async function pageNamesOf(bytes: Uint8Array): Promise<PageName[]> {
  const pdf = await PDF.load(bytes.slice());
  return pdf.getPages().map((page) => PageName.ofObject(page.ref.objectNumber));
}

/**
 * A stored file of about `megabytes`, a page a picture of noise no filter makes smaller (signing.md "Limits": the
 * room's memory is measured over it, scripts/room-bake-memory.ts).
 */
export async function picturePagesPdf(megabytes: number): Promise<Uint8Array<ArrayBuffer>> {
  const side = 295;
  const pdf = PDF.create();
  for (let made = 0; made <= megabytes * 1_048_576; made += side * side * 3) {
    const page = pdf.addPage({ width: 612, height: 792 });
    const noise = new Uint8Array(side * side * 3);
    for (let at = 0; at < noise.length; at += 65_536)
      crypto.getRandomValues(noise.subarray(at, at + 65_536));
    const picture = pdf.createStream(
      {
        Type: PdfName.of('XObject'),
        Subtype: PdfName.of('Image'),
        Width: PdfNumber.of(side),
        Height: PdfNumber.of(side),
        ColorSpace: PdfName.of('DeviceRGB'),
        BitsPerComponent: PdfNumber.of(8),
      },
      noise,
    );
    page.dict.set('Resources', PdfDict.of({ XObject: PdfDict.of({ Im0: picture }) }));
  }
  return (await pdf.save({ compressStreams: false })) as Uint8Array<ArrayBuffer>;
}

/**
 * `bake` with an annotation appended by hand as one incremental update, under the name of a signature: what the room
 * must refuse after a Participant's bake (signing.md "The signed file is checked by the room").
 */
export function annotationAppended(bake: Uint8Array): Uint8Array<ArrayBuffer> {
  const at = bake.byteLength + 1;
  let tail = '\n99 0 obj\n<< /Type /Annot /Subtype /Square /Rect [0 0 612 792] >>\nendobj\n';
  const xref = bake.byteLength + tail.length;
  tail += `xref\n0 1\n0000000000 65535 f \n99 1\n${String(at).padStart(10, '0')} 00000 n \n`;
  tail += `trailer\n<< /Size 100 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const out = new Uint8Array(bake.byteLength + tail.length);
  out.set(bake);
  out.set(new TextEncoder().encode(tail), bake.byteLength);
  return out;
}

/** `objectsPdf`'s line of text, which no edit of its pictures and shapes may touch. */
export const OBJECTS_LINE = 'Fixed words';

/**
 * One US Letter page of pictures and shapes (objects.md "Selecting"): a red rectangle (object 0) at 72, 600, 100 by
 * 50; a blue picture (object 1), 2 by 2 pixels drawn 120 by 80 at 300, 600 inside a clip of its own size, or of
 * `clip`'s (`[x, y, width, height]`); then a line of text (object 2). A clip with nothing painted draws no object.
 */
export function objectsPdf(clip: readonly number[] = [300, 600, 120, 80]): Uint8Array<ArrayBuffer> {
  const content = [
    '1 0 0 rg 72 600 100 50 re f',
    `q ${clip.join(' ')} re W n 120 0 0 80 300 600 cm /Im1 Do Q`,
    `BT /F1 12 Tf 72 720 Td (${OBJECTS_LINE}) Tj ET`,
  ].join('\n');
  const pixels = '0000FF'.repeat(4);
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /XObject << /Im1 5 0 R >> /Font << /F1 6 0 R >> >> >>',
    stream('', content),
    `<< /Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /ASCIIHexDecode /Length ${pixels.length + 1} >>\nstream\n${pixels}>\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]);
}

/**
 * One US Letter page of one shape no Shape tool draws (objects.md "A copied shape"): a red ring (object 0), 200 points
 * across about 200, 500, its middle cut out 100 across by the even-odd rule; then a line of text (object 1).
 */
export function ringPdf(): Uint8Array<ArrayBuffer> {
  const circle = (r: number) => {
    const k = r * 0.5523;
    return [
      `${200 + r} 500 m`,
      `${200 + r} ${500 + k} ${200 + k} ${500 + r} 200 ${500 + r} c`,
      `${200 - k} ${500 + r} ${200 - r} ${500 + k} ${200 - r} 500 c`,
      `${200 - r} ${500 - k} ${200 - k} ${500 - r} 200 ${500 - r} c`,
      `${200 + k} ${500 - r} ${200 + r} ${500 - k} ${200 + r} 500 c h`,
    ].join(' ');
  };
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    stream(
      '',
      `1 0 0 rg ${circle(100)} ${circle(50)} f*\nBT /F1 12 Tf 72 720 Td (${OBJECTS_LINE}) Tj ET`,
    ),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]);
}

/**
 * `objectsPdf`'s blue picture alone, tagged (objects.md "Pictures": Read back): drawn as the marked content of a
 * `Figure` whose alternative text is "A blue square", at 300, 600, 120 by 80.
 */
export function taggedPicturePdf(): Uint8Array<ArrayBuffer> {
  const pixels = '0000FF'.repeat(4);
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /StructTreeRoot 6 0 R /MarkInfo << /Marked true >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /XObject << /Im1 5 0 R >> >> /StructParents 0 >>',
    stream('', '/Figure <</MCID 0>> BDC q 120 0 0 80 300 600 cm /Im1 Do Q EMC'),
    `<< /Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /ASCIIHexDecode /Length ${pixels.length + 1} >>\nstream\n${pixels}>\nendstream`,
    '<< /Type /StructTreeRoot /K 7 0 R /ParentTree << /Nums [0 [8 0 R]] >> /ParentTreeNextKey 1 >>',
    '<< /Type /StructElem /S /Document /P 6 0 R /K [8 0 R] >>',
    '<< /Type /StructElem /S /Figure /P 7 0 R /Pg 3 0 R /K 0 /Alt (A blue square) >>',
  ]);
}

/**
 * One US Letter page of two overlapping rectangles (objects.md "Arranging"): a red one (object 0) at 72, 600, 100 by
 * 50, and a blue one (object 1) above it at 122, 625, 100 by 50; in one content stream, or each in its own (`apart`).
 */
export function overlappingObjectsPdf(apart = false): Uint8Array<ArrayBuffer> {
  const red = '1 0 0 rg 72 600 100 50 re f';
  const blue = '0 0 1 rg 122 625 100 50 re f';
  const page = (contents: string) =>
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contents} /Resources << >> >>`;
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    ...(apart
      ? [page('[4 0 R 5 0 R]'), stream('', red), stream('', blue)]
      : [page('4 0 R'), stream('', `${red}\n${blue}`)]),
  ]);
}

/**
 * Three pages of a 600 by 800 point sheet each inherits from the page tree (organising-pages.md "Rotating, cropping
 * and resizing"): the first with its own trim box; the second cropped by the file to 50 points in, a black square
 * drawn from 100, 200 to 300, 400, and turned a quarter; the third blank.
 */
export const boxedPdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R] /Count 3 /MediaBox [0 0 600 800] >>',
    '<< /Type /Page /Parent 2 0 R /TrimBox [10 10 590 790] /Resources << >> >>',
    '<< /Type /Page /Parent 2 0 R /CropBox [50 50 550 750] /Rotate 90 /Resources << >> /Contents 6 0 R >>',
    '<< /Type /Page /Parent 2 0 R /Resources << >> >>',
    stream('', '0 0 0 rg 100 200 200 200 re f'),
  ]);

/** Each page's own crop box as a file writes it, `[left, bottom, right, top]`; null where the page names none. */
export async function pageCropBoxesOf(bytes: Uint8Array): Promise<(number[] | null)[]> {
  const pdf = await PDF.load(bytes.slice());
  return pdf.getPages().map((page) => {
    const box = page.dict.getArray('CropBox')?.toArray();
    return box ? box.map((n) => (n instanceof PdfNumber ? n.value : Number.NaN)) : null;
  });
}

/** Each page's sheet as a file writes it on the page, `[left, bottom, right, top]`; null where the page names none. */
export async function pageMediaBoxesOf(bytes: Uint8Array): Promise<(number[] | null)[]> {
  const pdf = await PDF.load(bytes.slice());
  return pdf.getPages().map((page) => {
    const box = page.dict.getArray('MediaBox')?.toArray();
    return box ? box.map((n) => (n instanceof PdfNumber ? n.value : Number.NaN)) : null;
  });
}

/** A line of Helvetica at `size` points, its baseline starting at `x`, `y`. */
const helveticaLine = (size: number, x: number, y: number, words: string): string =>
  `BT /F1 ${size} Tf ${x} ${y} Td (${words}) Tj ET`;

/** Body text: `count` lines of 12 point Helvetica from `y` down, 16 points apart. */
const bodyLines = (y: number, count: number): string[] =>
  Array.from({ length: count }, (_, at) =>
    helveticaLine(12, 72, y - at * 16, 'Plain words set at the size of the body of the text.'),
  );

/**
 * Two untagged pages of headings set larger than their body (document-tools.md "Making bookmarks from headings"):
 * "Introduction" at 20 points over "Background" at 14 on page one, "Method" at 20 over "Sample" at 14 on page two,
 * each heading over body text at 12; and the page number, at 12, at the foot of each.
 */
export function headingsPdf(): Uint8Array<ArrayBuffer> {
  const pageOne = [
    helveticaLine(20, 72, 720, 'Introduction'),
    ...bodyLines(680, 4),
    helveticaLine(14, 72, 580, 'Background'),
    ...bodyLines(550, 4),
    helveticaLine(12, 300, 40, '1'),
  ].join('\n');
  const pageTwo = [
    helveticaLine(20, 72, 720, 'Method'),
    ...bodyLines(680, 4),
    helveticaLine(14, 72, 580, 'Sample'),
    ...bodyLines(550, 4),
    helveticaLine(12, 300, 40, '2'),
  ].join('\n');
  const page = (contents: number) =>
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contents} 0 R >>`;
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [4 0 R 6 0 R] /Count 2 >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    page(5),
    stream('', pageOne),
    page(7),
    stream('', pageTwo),
  ]);
}

/**
 * One page holding an action of every kind LiveDoc never performs, and some it follows (security.md "Links and
 * actions"): a script on opening; two scripts in the document's name tree; a page that runs a reader's print command
 * as it opens; a link that starts a program; a field that sends its data, then hides a field, then sends again (the
 * same action, a loop); a bookmark that sets a layer's state and one that goes to the page; a link that plays media.
 */
export function wantingPdf(): Uint8Array<ArrayBuffer> {
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /OpenAction << /S /JavaScript /JS (app.alert\\(1\\)) >> /Names << /JavaScript 4 0 R >> /AcroForm << /Fields [6 0 R] >> /Outlines 9 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /AA << /O << /S /Named /N /Print >> >> /Annots [5 0 R 6 0 R 12 0 R] >>',
    '<< /Names [(one) << /S /JavaScript /JS (1) >> (two) << /S /JavaScript /JS (2) >>] >>',
    '<< /Type /Annot /Subtype /Link /Rect [72 700 172 720] /A << /S /Launch /F (calc.exe) >> >>',
    '<< /Type /Annot /Subtype /Widget /FT /Btn /Ff 65536 /T (send) /Rect [72 600 172 620] /P 3 0 R /A 7 0 R >>',
    '<< /S /SubmitForm /F (https://example.com/send) /Next 8 0 R >>',
    '<< /S /Hide /T (send) /Next 7 0 R >>',
    '<< /Type /Outlines /First 10 0 R /Last 11 0 R /Count 2 >>',
    '<< /Title (Layers) /Parent 9 0 R /Next 11 0 R /A << /S /SetOCGState /State [/OFF] >> >>',
    '<< /Title (Top) /Parent 9 0 R /Prev 10 0 R /A << /S /GoTo /D [3 0 R /Fit] >> >>',
    '<< /Type /Annot /Subtype /Link /Rect [72 500 172 520] /A << /S /Rendition /OP 0 >> >>',
  ]);
}

const DUPLICATE_MASK =
  '/Type /XObject /Subtype /Image /Width 64 /Height 64 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /ASCIIHexDecode';
const DUPLICATE_FONT_PROGRAM = 'not a real font program, the same bytes twice '.repeat(30);

/**
 * Reduce file size's file (document-tools.md "Light, in the file"): two pages, each with its own copy of one picture,
 * each copy with its own copy of one soft mask, and its own copy of one font program; an object nothing reaches; and
 * a long page drawing stored uncompressed. Light makes it well under half its size.
 */
export function duplicatesPdf(version = '1.7'): Uint8Array<ArrayBuffer> {
  const mask = (n: number) => `${PICTURE} /SMask ${n} 0 R`;
  const pageOf = (picture: number, descriptor: number) =>
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 13 0 R /Resources << /XObject << /P ${picture} 0 R >> /Font << /F << /Type /Font /Subtype /TrueType /BaseFont /Same /FontDescriptor ${descriptor} 0 R >> >> >> >>`;
  const descriptor = (file: number) =>
    `<< /Type /FontDescriptor /FontName /Same /Flags 32 /FontBBox [0 0 1000 1000] /ItalicAngle 0 /Ascent 800 /Descent -200 /CapHeight 700 /StemV 80 /FontFile2 ${file} 0 R >>`;
  const photo = pictureHex((x, y) => [x * 4, y * 4, (x * y) % 256]);
  let grey = '';
  for (let at = 0; at < 64 * 64; at += 1) grey += (at % 256).toString(16).padStart(2, '0');
  const pdf = rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    pageOf(5, 9),
    pageOf(6, 10),
    stream(mask(7), photo),
    stream(mask(8), photo),
    stream(DUPLICATE_MASK, `${grey}>`),
    stream(DUPLICATE_MASK, `${grey}>`),
    descriptor(11),
    descriptor(12),
    stream(`/Length1 ${DUPLICATE_FONT_PROGRAM.length}`, DUPLICATE_FONT_PROGRAM),
    stream(`/Length1 ${DUPLICATE_FONT_PROGRAM.length}`, DUPLICATE_FONT_PROGRAM),
    stream('', 'q 64 0 0 64 72 600 cm /P Do Q '.repeat(200)),
    stream('', 'an object nothing reaches '.repeat(100)),
  ]);
  if (version === '1.7') return pdf;
  const header = new TextEncoder().encode(`%PDF-${version}`);
  pdf.set(header, 0);
  return pdf;
}

const hexOf = (
  width: number,
  height: number,
  pixel: (x: number, y: number) => number[],
): string => {
  const out: string[] = [];
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1)
      out.push(
        pixel(x, y)
          .map((value) => value.toString(16).padStart(2, '0'))
          .join(''),
      );
  return `${out.join('')}>`;
};

/** The pictures of `balancedPdf`, by their name in the page's resources, and the points each is drawn across. */
export const BALANCED_PICTURES = {
  /** A photograph of 300 by 300 pixels drawn an inch across: 300 dpi. */
  photo: { pixels: 300, drawn: 72 },
  /** A chart's two colours, 300 by 300 drawn an inch across. */
  chart: { pixels: 300, drawn: 72 },
  /** Black and white, 304 by 300 at one bit a pixel, an inch across. */
  mono: { pixels: 300, drawn: 72 },
  /** A photograph of 64 by 64 drawn an inch across: 64 dpi. */
  small: { pixels: 64, drawn: 72 },
} as const;

/**
 * Balanced's file (document-tools.md "Balanced, in the file"): one page drawing `BALANCED_PICTURES`, each stored
 * as hexadecimal so it is far from small, and `photo` drawn a second time, `large` points across where asked.
 */
export function balancedPdf(large = 0): Uint8Array<ArrayBuffer> {
  const rgb =
    '/Type /XObject /Subtype /Image /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /ASCIIHexDecode';
  const draw = (name: string, size: number, x: number) =>
    `q ${size} 0 0 ${size} ${x} 600 cm /${name} Do Q`;
  const content = [
    draw('Photo', 72, 72),
    draw('Chart', 72, 172),
    draw('Mono', 72, 272),
    draw('Small', 72, 372),
    large > 0 ? `q ${large} 0 0 ${large} 72 100 cm /Photo Do Q` : '',
  ].join('\n');
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Photo 5 0 R /Chart 6 0 R /Mono 7 0 R /Small 8 0 R >> >> /Contents 4 0 R >>',
    stream('', content),
    stream(
      `${rgb} /Width 300 /Height 300`,
      hexOf(300, 300, (x, y) => [(x * 7 + y * 3) % 256, (x * y) % 256, (x * 13 + y * 5) % 256]),
    ),
    stream(
      `${rgb} /Width 300 /Height 300`,
      hexOf(300, 300, (x) => (x < 150 ? [51, 102, 204] : [255, 255, 255])),
    ),
    stream(
      '/Type /XObject /Subtype /Image /ColorSpace /DeviceGray /BitsPerComponent 1 /Width 304 /Height 300 /Filter /ASCIIHexDecode',
      hexOf(38, 300, (x, y) => [(x + y) % 2 === 0 ? 0xf0 : 0x0f]),
    ),
    stream(
      `${rgb} /Width 64 /Height 64`,
      hexOf(64, 64, (x, y) => [x * 4, y * 4, (x * y) % 256]),
    ),
  ]);
}

/**
 * Smallest's file (document-tools.md "Smallest, in the file"): one page with a thumbnail; private data of another
 * program and LiveDoc's own on the catalogue, the page and a form it draws; named destinations in the tree (`link`,
 * named by a link; `chapter`, by a bookmark's go-to action; `stale`, by nothing) and in the catalogue's old `/Dests`
 * (`opening`, named by the open action; `old`, by nothing).
 */
export function smallestPdf(): Uint8Array<ArrayBuffer> {
  const piece = (who: string) =>
    `/PieceInfo << /${who} << /LastModified (D:20260101) /Private << /Blob (${'x'.repeat(400)}) >> >> /LiveDoc << /LastModified (D:20260101) /Private << /Sets (kept) >> >> >>`;
  const place = '[3 0 R /XYZ 0 792 0]';
  return rawPdf([
    `<< /Type /Catalog /Pages 2 0 R /Outlines 9 0 R /OpenAction (opening) /Names << /Dests << /Names [(chapter) ${place} (link) ${place} (stale) ${place}] >> >> /Dests << /opening ${place} /old ${place} >> ${piece('Illustrator')} >>`,
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Thumb 5 0 R /Contents 4 0 R /Resources << /XObject << /F 6 0 R >> >> /Annots [7 0 R] ${piece('Photoshop')} >>`,
    stream('', 'q /F Do Q'),
    stream('/Width 8 /Height 8 /ColorSpace /DeviceRGB /BitsPerComponent 8', 'y'.repeat(192)),
    stream(`/Type /XObject /Subtype /Form /BBox [0 0 10 10] ${piece('Other')}`, '0 0 m 10 10 l S'),
    '<< /Type /Annot /Subtype /Link /Rect [0 0 10 10] /Dest (link) >>',
    '<< /Title (Chapter) /Parent 9 0 R /A << /S /GoTo /D (chapter) >> >>',
    '<< /Type /Outlines /First 8 0 R /Last 8 0 R /Count 1 >>',
  ]);
}

/** The words `wholeFontPdf` sets in Lora. */
export const WHOLE_FONT_TEXT = 'Set in Lora, embedded whole';

/**
 * One page with `WHOLE_FONT_TEXT` in Lora, its whole face embedded as the writer embeds a font (document-tools.md
 * "Smallest, in the file": a font embedded whole is subset).
 */
export async function wholeFontPdf(): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = PDF.create();
  const page = pdf.addPage({ width: 612, height: 792 });
  const face = Sfnt.build(
    await woff2Tables(await markFaceFiles('lora/files/lora-latin-400-normal.woff2')),
  );
  const lora = pdf.embedFont(face);
  page.drawText(WHOLE_FONT_TEXT, { x: 72, y: 700, size: 14, font: lora });
  return (await pdf.save()) as Uint8Array<ArrayBuffer>;
}

// A contract's pages, as Compare's fixtures write them: a few lines each, alike enough to read as one document.
const CONTRACT_PAGES: readonly (readonly string[])[] = [
  [
    'Supply agreement between Acme Ltd and Globex plc.',
    'The buyer pays within thirty days of delivery.',
  ],
  [
    'Deliveries arrive at the buyer\u2019s warehouse in Leeds.',
    'Each delivery carries a signed note.',
  ],
  ['Either party may end this agreement with notice.', 'Notices are written and sent by post.'],
];

// The last page's picture, a 2 by 2 square of one colour, and its Square mark, as Compare's fixtures draw them.
type ContractLast = { readonly picture: readonly [number, number, number]; readonly mark: boolean };

async function contractPdf(
  pages: readonly (readonly string[])[],
  last: ContractLast,
): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = PDF.create();
  for (const lines of pages) {
    const page = pdf.addPage({ width: 612, height: 792 });
    lines.forEach((line, at) => page.drawText(line, { x: 72, y: 720 - at * 24, size: 12 }));
  }
  const page = pdf.getPages().at(-1)!;
  const picture = pdf.register(
    PdfStream.fromDict(
      {
        Type: PdfName.of('XObject'),
        Subtype: PdfName.of('Image'),
        Width: PdfNumber.of(2),
        Height: PdfNumber.of(2),
        ColorSpace: PdfName.of('DeviceRGB'),
        BitsPerComponent: PdfNumber.of(8),
      },
      Uint8Array.from({ length: 12 }, (_, at) => last.picture[at % 3]!),
    ),
  );
  const resources = page.dict.get('Resources');
  const own =
    resources instanceof PdfDict ? resources : (pdf.getObject(resources as PdfRef) as PdfDict);
  own.set('XObject', PdfDict.of({ Pic0: picture }));
  const drawn = pdf.register(
    PdfStream.fromDict({}, new TextEncoder().encode('q 144 0 0 144 72 360 cm /Pic0 Do Q')),
  );
  const contents = page.dict.get('Contents');
  page.dict.set(
    'Contents',
    contents instanceof PdfArray ? PdfArray.of(...contents, drawn) : PdfArray.of(contents!, drawn),
  );
  if (last.mark)
    page.dict.set(
      'Annots',
      PdfArray.of(
        pdf.register(
          PdfDict.of({
            Type: PdfName.of('Annot'),
            Subtype: PdfName.of('Square'),
            Rect: PdfArray.of(...[300, 360, 400, 460].map((n) => PdfNumber.of(n))),
            C: PdfArray.of(PdfNumber.of(1), PdfNumber.of(0), PdfNumber.of(0)),
          }),
        ),
      ),
    );
  return (await pdf.save()) as Uint8Array<ArrayBuffer>;
}

/**
 * Two versions of a contract for Compare (document-tools.md "Comparing"): `before` of three pages, and `after` with
 * "thirty" replaced by "sixty" on its first page, a page inserted after it, and on its last page the picture's
 * colour changed and a Square mark added.
 */
export async function comparePdfs(): Promise<{
  before: Uint8Array<ArrayBuffer>;
  after: Uint8Array<ArrayBuffer>;
}> {
  const [first, ...rest] = CONTRACT_PAGES;
  return {
    before: await contractPdf(CONTRACT_PAGES, { picture: [200, 0, 0], mark: false }),
    after: await contractPdf(
      [
        [first![0]!, first![1]!.replace('thirty', 'sixty')],
        ['Prices are fixed for the first year.', 'They rise with inflation after it.'],
        ...rest,
      ],
      { picture: [0, 0, 200], mark: true },
    ),
  };
}

const hiddenStream = (dict: string, body: string) =>
  `<< ${dict} /Length ${body.length} >>\nstream\n${body}\nendstream`;
const HIDDEN_RECT = '/Rect [10 10 50 20]';

/**
 * One page holding a bit of every row of Remove hidden information the writer reads (redaction-and-protection.md
 * "What each row reads and removes"), and a line of text.
 */
export const hiddenInformationPdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf(
    [
      '<< /Type /Catalog /Pages 2 0 R /Metadata 10 0 R /AcroForm << /Fields [8 0 R] /XFA 12 0 R >> ' +
        '/Names << /EmbeddedFiles << /Names [(a.txt) 11 0 R] >> /JavaScript << /Names [(js) << /S /JavaScript /JS (app.alert(1)) >>] >> >> ' +
        '/OpenAction << /S /JavaScript /JS (x) >> /PieceInfo << /Other << /LastModified (D:2020) >> /LiveDoc << /A 1 >> >> >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Annots [4 0 R 5 0 R 6 0 R 7 0 R 8 0 R 9 0 R] /Thumb 13 0 R ' +
        '/Contents 16 0 R /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> ' +
        '/AA << /O << /S /JavaScript /JS (y) >> >> >>',
      `<< /Type /Annot /Subtype /Highlight ${HIDDEN_RECT} /QuadPoints [10 20 50 20 10 10 50 10] /Popup 5 0 R /T (Ada) >>`,
      `<< /Type /Annot /Subtype /Popup ${HIDDEN_RECT} /Parent 4 0 R >>`,
      `<< /Type /Annot /Subtype /Link ${HIDDEN_RECT} /A << /S /URI /URI (https://example.com) >> >>`,
      `<< /Type /Annot /Subtype /Link ${HIDDEN_RECT} /A << /S /Launch /F (calc.exe) >> >>`,
      `<< /Type /Annot /Subtype /Widget /FT /Tx /T (name) /V (Secret) /DV (Default) ${HIDDEN_RECT} /P 3 0 R >>`,
      `<< /Type /Annot /Subtype /FileAttachment ${HIDDEN_RECT} /FS << /Type /Filespec /F (b.txt) >> >>`,
      hiddenStream('/Type /Metadata /Subtype /XML', '<x:xmpmeta/>'),
      '<< /Type /Filespec /F (a.txt) /EF << /F 14 0 R >> >>',
      hiddenStream('', '<xdp/>'),
      hiddenStream('/Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8', 'x'),
      hiddenStream('/Type /EmbeddedFile', 'hello'),
      '<< /Title (Lease) /Author (Ada) /Producer (Thing) /Creator () >>',
      hiddenStream('', 'BT /F1 24 Tf 20 100 Td (Lease) Tj ET'),
    ],
    '/Info 15 0 R',
  );

/** The words `hiddenPagesPdf` draws, by what each is. */
export const HIDDEN_PAGE_WORDS = {
  shown: 'Lease',
  invisible: 'Ghost',
  white: 'Snow',
  offPage: 'Faraway',
  covered: 'Covered',
  overlapped: 'Partly',
  recognised: 'Scanned',
} as const;

const HIDDEN_PICTURE = hiddenStream(
  '/Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8',
  'x',
);

/**
 * Two pages holding every row of Remove hidden information drawn on pages (redaction-and-protection.md "What each row
 * reads and removes"). Page one, shown within 0 to 150 points across: a shown line; invisible, white, off-page and
 * covered text; text a later square overlaps; three squares off the shown page, one wholly, one its clip leaves
 * nothing of, one its clip leaves wholly off; a square in the shown layer "Plan" and one in "Notes", which is off, as
 * are a picture and a mark naming "Notes" themselves, beside a mark in none; and a membership that is off, "not Plan",
 * drawing a square. Page two is a scan: one picture, and its recognised text invisible.
 */
export function hiddenPagesPdf(): Uint8Array<ArrayBuffer> {
  const w = HIDDEN_PAGE_WORDS;
  const font = '/Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >>';
  const one = [
    `BT /F1 12 Tf 20 100 Td (${w.shown}) Tj ET`,
    `BT /F1 12 Tf 3 Tr 20 150 Td (${w.invisible}) Tj ET`,
    `BT /F1 12 Tf 1 1 1 rg 20 50 Td (${w.white}) Tj ET`,
    `BT /F1 12 Tf 160 100 Td (${w.offPage}) Tj ET`,
    `BT /F1 8 Tf 20 20 Td (${w.covered}) Tj ET`,
    'q 100 0 0 30 10 10 cm /Im1 Do Q',
    `BT /F1 12 Tf 80 60 Td (${w.overlapped}) Tj ET`,
    '0 0 0 rg 100 55 70 20 re f',
    '160 160 20 20 re f',
    '0 0 10 10 re W n 50 120 20 20 re f',
    '0 0 200 200 re W n 155 150 10 10 re f',
    '/OC /Plan BDC 0 1 0 rg 20 180 10 10 re f EMC',
    '/OC /Notes BDC 0 0 1 rg 40 180 10 10 re f EMC',
    '/OC /NotPlan BDC 1 0 0 rg 60 180 10 10 re f EMC',
    'q 10 0 0 10 80 180 cm /Im2 Do Q',
  ]
    .map((line) => `q ${line} Q`)
    .join('\n');
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /OCProperties << /OCGs [5 0 R 6 0 R] /D << /Order [5 0 R 6 0 R] /OFF [6 0 R] >> >> >>',
    '<< /Type /Pages /Kids [3 0 R 9 0 R] /Count 2 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /CropBox [0 0 150 200] /Contents 4 0 R /Annots [11 0 R 12 0 R] ` +
      `/Resources << ${font} /XObject << /Im1 7 0 R /Im2 8 0 R >> ` +
      '/Properties << /Plan 5 0 R /Notes 6 0 R /NotPlan << /Type /OCMD /VE [/Not 5 0 R] >> >> >> >>',
    hiddenStream('', one),
    '<< /Type /OCG /Name (Plan) >>',
    '<< /Type /OCG /Name (Notes) >>',
    HIDDEN_PICTURE,
    hiddenStream(
      '/Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /OC 6 0 R',
      'y',
    ),
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 10 0 R /Resources << ${font} /XObject << /Im1 7 0 R >> >> >>`,
    hiddenStream(
      '',
      `q 200 0 0 200 0 0 cm /Im1 Do Q BT /F1 12 Tf 3 Tr 20 100 Td (${w.recognised}) Tj ET`,
    ),
    '<< /Type /Annot /Subtype /Square /Rect [20 20 40 40] /OC 6 0 R >>',
    '<< /Type /Annot /Subtype /Circle /Rect [20 20 40 40] >>',
  ]);
}

/**
 * Scans (scans.md "Knowing a scanned page"): page one a picture of a bit a pixel, 1,275 by 1,650, covering the Letter
 * page through a form, so 150 dpi; page two words drawn; page three a scan carrying invisible words; page four a
 * picture covering half the page.
 */
export function scansPdf(): Uint8Array<ArrayBuffer> {
  const page = (contents: number) =>
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Scan 8 0 R /Form 9 0 R >> /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> /Contents ${contents} 0 R >>`;
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R 6 0 R] /Count 4 >>',
    page(7),
    page(10),
    page(11),
    page(12),
    stream('', 'q 612 0 0 792 0 0 cm /Form Do Q'),
    stream(
      '/Type /XObject /Subtype /Image /Width 1275 /Height 1650 /ColorSpace /DeviceGray /BitsPerComponent 1 /Filter /ASCIIHexDecode',
      `${'f0'.repeat(160)}>`,
    ),
    stream(
      '/Type /XObject /Subtype /Form /BBox [0 0 1 1] /Resources << /XObject << /Scan 8 0 R >> >>',
      '/Scan Do',
    ),
    stream('', 'BT /F1 12 Tf 72 700 Td (Typed words) Tj ET'),
    stream('', 'q 612 0 0 792 0 0 cm /Scan Do Q BT /F1 12 Tf 3 Tr 72 700 Td (Hidden words) Tj ET'),
    stream('', 'q 612 0 0 396 0 0 cm /Scan Do Q'),
  ]);
}

/**
 * A scan as a phone or a scanner makes it (scans.md "Knowing a scanned page"): each picture given, a PNG, drawn over
 * a whole Letter page of its own, with no text.
 */
export async function scannedPdf(
  pictures: readonly Uint8Array[],
): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = PDF.create();
  for (const picture of pictures) {
    const page = pdf.addPage({ width: 612, height: 792 });
    page.drawImage(pdf.embedPng(picture), { x: 0, y: 0, width: 612, height: 792 });
  }
  return (await pdf.save()) as Uint8Array<ArrayBuffer>;
}

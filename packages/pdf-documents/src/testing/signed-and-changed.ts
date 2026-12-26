// Files somebody signed and somebody else changed (docs/specs/035-pdf-documents/signing.md "The signatures panel"):
// written by hand over a fixture signed here with a made-up certificate, for the tests that the panel says so. Every
// word they add is a harmless marker.
import { deflateSync } from 'node:zlib';

const latin = (bytes: Uint8Array): string => Buffer.from(bytes).toString('latin1');
const bytesOf = (text: string): Uint8Array<ArrayBuffer> =>
  new Uint8Array(Buffer.from(text, 'latin1'));

/** The words the changed files show in place of the signed ones. */
export const CHANGED_WORDS = 'Other words than the signed ones.';

/** A page's drawing: `words` in Helvetica at the first line. */
export const drawing = (words: string): string =>
  streamOf('', `q 0 g BT /F0 12 Tf 1 0 0 1 72 720 Tm (${words}) Tj ET Q\n`);

/** A stream of `body`, its dictionary holding `entries` too. */
export const streamOf = (entries: string, body: string): string =>
  `<< ${entries} /Length ${body.length} >>\nstream\n${body}\nendstream`;

export const startxrefOf = (file: Uint8Array): number =>
  Number([...latin(file.subarray(-200)).matchAll(/startxref\s+(\d+)/g)].at(-1)![1]);

const lastTrailer = (text: string): string => text.slice(text.lastIndexOf('trailer'));

/** The text of object `number` as `file` last holds it, from its value to just before `endobj`. */
export function objectIn(file: Uint8Array, number: number): string {
  const text = latin(file);
  const found = [...text.matchAll(new RegExp(`(?:^|[\\n\\r])${number} 0 obj\\s`, 'g'))].at(-1);
  if (!found) throw new Error(`no object ${number}`);
  const from = found.index + found[0].length;
  return text.slice(from, text.indexOf('endobj', from)).trim();
}

/** The number of the only object of `file` whose text matches `pattern`. */
export function numberOf(file: Uint8Array, pattern: RegExp): number {
  const numbers = [...latin(file).matchAll(/(?:^|[\n\r])(\d+) 0 obj\s([\s\S]*?)endobj/g)]
    .filter(([, , body]) => pattern.test(body!))
    .map(([, number]) => Number(number));
  const found = new Set(numbers);
  if (found.size !== 1) throw new Error(`${found.size} objects match ${pattern}`);
  return [...found][0]!;
}

export type Revision = {
  readonly objects: readonly (readonly [number: number, value: string])[];
  readonly deleted?: readonly number[];
  /** Entries the trailer holds besides its own. */
  readonly trailer?: string;
  /** Objects written packed in an object stream, listed by a cross-reference stream. */
  readonly packed?: readonly (readonly [number: number, value: string])[];
  /** The stream that lists the objects leaves itself out of the list, as Acrobat's does. */
  readonly listsItself?: boolean;
};

/** `file` with one addition after it, as another program saves it: the signed bytes stay as they are. */
export function revised(file: Uint8Array, revision: Revision): Uint8Array<ArrayBuffer> {
  const { objects, deleted = [], trailer = '', packed, listsItself = true } = revision;
  let out = latin(file);
  const before = lastTrailer(out);
  const root = /\/Root\s+\d+ 0 R/.exec(before)![0];
  const info = trailer.includes('/Info') ? '' : (/\/Info\s+\d+ 0 R/.exec(before)?.[0] ?? '');
  const ids = /\/ID\s*\[[^\]]*\]/.exec(before)?.[0] ?? '';
  const size = Number(/\/Size\s+(\d+)/.exec(before)![1]);
  const highest = Math.max(size - 1, ...objects.map(([n]) => n), ...(packed ?? []).map(([n]) => n));
  const places: { number: number; type: number; a: number; b: number }[] = [];
  const put = (number: number, value: string) => {
    places.push({ number, type: 1, a: out.length, b: 0 });
    out += `${number} 0 obj\n${value}\nendobj\n`;
  };
  for (const [number, value] of objects) put(number, value);
  const prev = startxrefOf(file);
  if (packed) {
    const holder = highest + 1;
    const heads: string[] = [];
    let body = '';
    packed.forEach(([number, value], index) => {
      heads.push(`${number} ${body.length}`);
      body += `${value}\n`;
      places.push({ number, type: 2, a: holder, b: index });
    });
    const head = `${heads.join(' ')}\n`;
    put(
      holder,
      streamOf(
        `/Type /ObjStm /N ${packed.length} /First ${head.length} /Filter /FlateDecode`,
        latin(deflateSync(Buffer.from(head + body, 'latin1'))),
      ),
    );
    const at = out.length;
    if (listsItself) places.push({ number: holder + 1, type: 1, a: at, b: 0 });
    for (const number of deleted) places.push({ number, type: 0, a: 0, b: 1 });
    places.sort((x, y) => x.number - y.number);
    const rows = places.flatMap(({ type, a, b }) => [
      type,
      ...[24, 16, 8, 0].map((s) => (a >>> s) & 0xff),
      b,
    ]);
    const index = places.map(({ number }) => `${number} 1`).join(' ');
    out += `${holder + 1} 0 obj\n${streamOf(
      `/Type /XRef /Size ${holder + 2} /W [1 4 1] /Index [${index}] ${root} ${info} ${ids} /Prev ${prev} ${trailer}`,
      latin(Uint8Array.from(rows)),
    )}\nendobj\nstartxref\n${at}\n%%EOF\n`;
    return bytesOf(out);
  }
  const at = out.length;
  const lines = [
    ...places.map(
      ({ number, a }) => [number, `${String(a).padStart(10, '0')} 00000 n \n`] as const,
    ),
    ...deleted.map((number) => [number, '0000000000 00001 f \n'] as const),
  ].sort(([x], [y]) => x - y);
  out += `xref\n${lines.map(([number, line]) => `${number} 1\n${line}`).join('')}`;
  out += `trailer\n<< /Size ${highest + 1} ${root} ${info} ${ids} /Prev ${prev} ${trailer} >>\n`;
  return bytesOf(`${out}startxref\n${at}\n%%EOF\n`);
}

/** Where the last signature written in `file` has its byte range's numbers, and where it says them. */
export function lastRange(file: Uint8Array) {
  const found = [
    ...latin(file).matchAll(/\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g),
  ].at(-1)!;
  const [start, first, second, last] = found.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
  ];
  return { start, first, second, last, at: found.index, text: found[0] };
}

/**
 * `file`, whose last signature covers it whole, with other words between its two signed runs: the signed bytes stay,
 * their second run moves back, and a second byte range, a cross-reference table and a page's drawing (object
 * \`drawn\`) that nobody signed stand where the signature alone may.
 */
export function wrapped(file: Uint8Array, drawn: number): Uint8Array<ArrayBuffer> {
  const text = latin(file);
  const { first, second, last } = lastRange(file);
  const xrefAt = startxrefOf(file);
  const moved = xrefAt + 4000;
  let out = `${text.slice(0, second)}\n/ByteRange [0 ${first} ${moved} ${last}]\n>>\nendobj\n`;
  if (out.length > xrefAt) throw new Error('no room before the cross-reference table');
  out = out.padEnd(xrefAt, ' ');
  const wordsAt = xrefAt + 2000;
  const places = new Map<number, number>();
  for (const found of text.matchAll(/(?:^|\n)(\d+) 0 obj/g))
    places.set(Number(found[1]), text.indexOf(found[1]!, found.index));
  const size = Math.max(...places.keys()) + 1;
  out += `xref\n0 ${size}\n0000000000 65535 f \n`;
  for (let n = 1; n < size; n += 1) {
    const place = places.get(n)!;
    const at = n === drawn ? wordsAt : place < first ? place : place + (moved - second);
    out += `${String(at).padStart(10, '0')} 00000 n \n`;
  }
  const before = lastTrailer(text);
  const root = /\/Root\s+\d+ 0 R/.exec(before)![0];
  out += `trailer\n<< /Size ${size} ${root} >>\n`;
  out = `${out.padEnd(wordsAt, ' ')}${drawn} 0 obj\n${drawing(CHANGED_WORDS)}\nendobj\n`;
  return bytesOf(`${out.padEnd(moved - 1, ' ')}\n${text.slice(second, second + last)}`);
}

/** The objects of `layeredPdf`, by what they are. */
export const LAYERED = {
  catalogue: 1,
  pages: 2,
  page: 3,
  words: 4,
  font: 5,
  picture: 6,
  form: 7,
  formPicture: 8,
  layer: 9,
  layers: 10,
  field: 11,
  fieldLook: 12,
  link: 13,
  mark: 14,
  outline: 15,
  bookmark: 16,
  acroForm: 17,
  secondPage: 18,
  labels: 19,
  information: 20,
  metadata: 21,
  /** No object: the page's drawing and a field's look name it, and nothing stands there. */
  nothing: 90,
} as const;

const PICTURE = (shade: string) =>
  streamOf(
    '/Type /XObject /Subtype /Image /Width 1 /Height 1 /BitsPerComponent 8 /ColorSpace /DeviceGray',
    shade,
  );

/** The widths a font draws its letters in: another font for the same letters. */
export const FONT = (base: string): string =>
  `<< /Type /Font /Subtype /Type1 /BaseFont /${base} /Encoding /WinAnsiEncoding >>`;

export const PICTURE_CHANGED = PICTURE('z');
export const FIELD_LOOK = (words: string): string =>
  streamOf(
    '/Type /XObject /Subtype /Form /BBox [0 0 200 20] /Resources << /Font << /F0 5 0 R >> >>',
    `BT /F0 12 Tf 2 5 Td (${words}) Tj ET`,
  );
export const METADATA = (title: string, date: string): string =>
  streamOf(
    '/Type /Metadata /Subtype /XML',
    `<x:xmpmeta><rdf:Description><dc:title>${title}</dc:title><xmp:ModifyDate>${date}</xmp:ModifyDate></rdf:Description></x:xmpmeta>`,
  );

/**
 * Two pages with something of everything a save can change: words, a font, a picture, a form holding another, a layer
 * switched off, a filled field, a link, a mark, a bookmark, page labels, information and metadata; and names of an
 * object nothing stands at, as a file prepared before it was signed may hold.
 */
export const layeredObjects = (): readonly string[] => [
  '<< /Type /Catalog /Pages 2 0 R /OCProperties 10 0 R /AcroForm 17 0 R /Outlines 15 0 R /PageLabels 19 0 R /Metadata 21 0 R >>',
  '<< /Type /Pages /Kids [3 0 R 18 0 R] /Count 2 /MediaBox [0 0 612 792] >>',
  '<< /Type /Page /Parent 2 0 R /Contents [4 0 R 90 0 R] /Resources << /Font << /F0 5 0 R >> /XObject << /P 6 0 R /Parent 7 0 R >> /Properties << /Plan 9 0 R >> >> /Annots [11 0 R 13 0 R 14 0 R] >>',
  drawing('Pay 100 euro.'),
  FONT('Helvetica'),
  PICTURE('a'),
  streamOf(
    '/Type /XObject /Subtype /Form /BBox [0 0 100 100] /Resources << /XObject << /I 8 0 R >> >>',
    'q 10 0 0 10 0 0 cm /I Do Q',
  ),
  PICTURE('b'),
  '<< /Type /OCG /Name (Plan) >>',
  '<< /OCGs [9 0 R] /D << /Order [9 0 R] /OFF [9 0 R] >> >>',
  '<< /Type /Annot /Subtype /Widget /FT /Tx /T (total) /V (100) /Rect [72 600 272 620] /P 3 0 R /DA (/F0 12 Tf 0 g) /F 4 /AP << /N 12 0 R /D 90 0 R >> >>',
  FIELD_LOOK('100'),
  '<< /Type /Annot /Subtype /Link /Rect [72 500 172 520] /P 3 0 R /A << /S /URI /URI (https://example.com/) >> >>',
  '<< /Type /Annot /Subtype /Square /Rect [72 400 172 420] /P 3 0 R /NM (old) /C [1 0 0] /F 4 >>',
  '<< /Type /Outlines /First 16 0 R /Last 16 0 R /Count 1 >>',
  '<< /Title (Chapter) /Parent 15 0 R /Dest [3 0 R /Fit] >>',
  '<< /Fields [11 0 R] /DR << /Font << /F0 5 0 R >> >> /DA (/F0 12 Tf 0 g) >>',
  '<< /Type /Page /Parent 2 0 R /Contents 4 0 R /Resources << /Font << /F0 5 0 R >> >> >>',
  '<< /Nums [0 << /S /D >>] >>',
  '<< /Title (Invoice) /ModDate (D:20261101000000Z) >>',
  METADATA('Invoice', '2026-11-01'),
];

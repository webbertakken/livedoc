// Files made by hand, each hiding one made-up word in one way (redaction-and-protection.md "What each row reads and
// removes"), for the search and the removal to be held against; and how a file is looked through for that word.
import { inflateSync } from 'node:zlib';
import { TINY_JPEG } from './fixtures';

/** The word each file hides, and those it shows. */
export const HIDDEN_WORD = 'SECRETWORD';
export const SHOWN_WORDS = 'Kept words';

const latin = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(text, (char) => char.charCodeAt(0) & 0xff);

const stream = (entries: string, data: string): string =>
  `<< ${entries} /Length ${data.length} >>\nstream\n${data}\nendstream`;

function file(
  objects: readonly string[],
  { trailer = '', before = '', after = '' }: { trailer?: string; before?: string; after?: string },
): Uint8Array<ArrayBuffer> {
  let body = `%PDF-1.7\n%\xe2\xe3\xcf\xd3\n${before}`;
  const at = objects.map((object, index) => {
    const place = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return place;
  });
  const entries = at.map((place) => `${String(place).padStart(10, '0')} 00000 n \n`).join('');
  return latin(
    `${body}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${entries}` +
      `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R ${trailer} >>\nstartxref\n${body.length}\n%%EOF\n${after}`,
  );
}

type PageOptions = {
  readonly resources?: string;
  /** The object `/F1` is: Helvetica, where it is not said. */
  readonly font?: string;
  /** Objects 6 and on. */
  readonly more?: readonly string[];
  readonly catalogue?: string;
  readonly page?: string;
  readonly annots?: string;
  readonly trailer?: string;
  readonly before?: string;
  readonly after?: string;
};

/** A page of 300 points across, `/F1` its font, object 3, drawing `content`. */
export const hidingPage = (
  content: string,
  {
    resources = '',
    font = '5 0 R',
    more = [],
    catalogue = '',
    page = '',
    annots = '',
    ...rest
  }: PageOptions = {},
): Uint8Array<ArrayBuffer> =>
  file(
    [
      `<< /Type /Catalog /Pages 2 0 R ${catalogue} >>`,
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 4 0 R /Resources << /Font << /F1 ${font} >> ${resources} >> /Annots [${annots}] ${page} >>`,
      stream('', content),
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      ...more,
    ],
    rest,
  );

const SHOWN = `BT /F1 12 Tf 20 250 Td (${SHOWN_WORDS}) Tj ET\n`;
const HIDDEN = `BT /F1 12 Tf 60 110 Td (${HIDDEN_WORD}) Tj ET\n`;

const form = (content: string, keys = '', resources = ''): string =>
  stream(
    `/Type /XObject /Subtype /Form /BBox [0 0 300 300] ${keys} /Resources << /Font << /F1 5 0 R >> ${resources} >>`,
    content,
  );
const picture = (width: number, height: number, data: string, keys = ''): string =>
  stream(
    `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceGray /BitsPerComponent 8 ${keys}`,
    data,
  );
const XMP = stream('/Type /Metadata /Subtype /XML', `<rdf:li>${HIDDEN_WORD}</rdf:li>`);
const CARRIED = stream('/Type /EmbeddedFile', HIDDEN_WORD);
const CARRIER = '<< /Type /Filespec /F (a.txt) /EF << /F 6 0 R >> /AFRelationship /Source >>';
const layer = (
  settings: string,
  usage = '',
): Pick<PageOptions, 'resources' | 'catalogue' | 'more'> => ({
  resources: '/Properties << /MC0 6 0 R >>',
  more: [`<< /Type /OCG /Name (Notes) ${usage} >>`],
  catalogue: `/OCProperties << /OCGs [6 0 R] /D << /Order [6 0 R] ${settings} >> >>`,
});
const OFF_ON_SCREEN = '/Usage << /View << /ViewState /OFF >> >>';
/** A page showing a photograph with a segment of its own, and with more behind its end. */
function photograph(segment: string, after: string): Uint8Array<ArrayBuffer> {
  const jpeg = String.fromCharCode(...TINY_JPEG);
  const data = `${jpeg.slice(0, 2)}${segment}${jpeg.slice(2)}${after}`;
  return hidingPage(`${SHOWN}q 50 0 0 50 0 0 cm /I1 Do Q\n`, {
    resources: '/XObject << /I1 6 0 R >>',
    more: [picture(4, 2, data, '/Filter /DCTDecode').replace('/DeviceGray', '/DeviceRGB')],
  });
}

/** Every way by its name: the row that finds it, and its file. */
export const HIDDEN_WAYS = {
  'invisible text': ['hiddenText', hidingPage(SHOWN + HIDDEN.replace('BT', 'BT 3 Tr'))],
  'text fully transparent': [
    'hiddenText',
    hidingPage(`${SHOWN}q /G1 gs ${HIDDEN}Q\n`, {
      resources: '/ExtGState << /G1 << /ca 0 /CA 0 >> >>',
    }),
  ],
  'text a soft mask leaves nothing of': [
    'hiddenText',
    hidingPage(`${SHOWN}q /G1 gs ${HIDDEN}Q\n`, {
      resources: '/ExtGState << /G1 << /SMask << /S /Luminosity /G 6 0 R >> >> >>',
      more: [form('0 g 0 0 300 300 re f', '/Group << /S /Transparency /CS /DeviceGray >>')],
    }),
  ],
  'text white on white': ['hiddenText', hidingPage(`${SHOWN}1 g ${HIDDEN}`)],
  'text in the colour it stands on': [
    'hiddenText',
    hidingPage(`${SHOWN}0 0 1 rg 40 90 170 60 re f ${HIDDEN}`),
  ],
  'white text in a form': [
    'hiddenText',
    hidingPage(`${SHOWN}/X1 Do\n`, {
      resources: '/XObject << /X1 6 0 R >>',
      more: [form(`1 g ${HIDDEN}`)],
    }),
  ],
  'invisible text in a form': [
    'hiddenText',
    hidingPage(`${SHOWN}/X1 Do\n`, {
      resources: '/XObject << /X1 6 0 R >>',
      more: [form(HIDDEN.replace('BT', 'BT 3 Tr'))],
    }),
  ],
  'white text in a form in a form, each placed': [
    'hiddenText',
    hidingPage(`${SHOWN}q .5 0 0 .5 20 20 cm /X1 Do Q\n`, {
      resources: '/XObject << /X1 6 0 R >>',
      more: [
        form('q 1 0 0 1 10 10 cm /X2 Do Q', '/Matrix [2 0 0 2 0 0]', '/XObject << /X2 7 0 R >>'),
        form(`1 g ${HIDDEN}`),
      ],
    }),
  ],
  'text a form cuts away': [
    'hiddenText',
    hidingPage(`${SHOWN}/X1 Do\n`, {
      resources: '/XObject << /X1 6 0 R >>',
      more: [form(HIDDEN).replace('/BBox [0 0 300 300]', '/BBox [0 0 30 30]')],
    }),
  ],
  'invisible text in a pattern': [
    'hiddenText',
    hidingPage(`${SHOWN}/Pattern cs /P1 scn 20 20 100 100 re f\n`, {
      resources: '/Pattern << /P1 6 0 R >>',
      more: [
        stream(
          '/Type /Pattern /PatternType 1 /PaintType 1 /TilingType 1 /BBox [0 0 200 200] /XStep 200 /YStep 200 /Resources << /Font << /F1 5 0 R >> >>',
          `0 1 0 rg 0 0 9 9 re f ${HIDDEN.replace('BT', 'BT 3 Tr')}`,
        ),
      ],
    }),
  ],
  'text under a filled shape': [
    'hiddenText',
    hidingPage(`${SHOWN}${HIDDEN}0 0 1 rg 40 90 170 60 re f\n`),
  ],
  'words of a line under a filled shape': [
    'hiddenText',
    hidingPage(
      `${SHOWN}BT /F1 12 Tf 20 110 Td (Pay ${HIDDEN_WORD} now) Tj ( and then) Tj ET 0 g 43 100 88 24 re f\n`,
    ),
  ],
  'text cut away by a clip': ['hiddenText', hidingPage(`${SHOWN}q 0 0 5 5 re W n ${HIDDEN}Q\n`)],
  'text of size nought': ['hiddenText', hidingPage(SHOWN + HIDDEN.replace('12 Tf', '0.01 Tf'))],
  'text outside the sheet': ['hiddenText', hidingPage(SHOWN + HIDDEN.replace('60 110', '600 110'))],
  'text on a layer off by its usage': [
    'hiddenLayers',
    hidingPage(
      `${SHOWN}/OC /MC0 BDC ${HIDDEN}EMC\n`,
      layer('/AS [<< /Event /View /Category [/View] /OCGs [6 0 R] >>]', OFF_ON_SCREEN),
    ),
  ],
  'text on a layer off by the base state': [
    'hiddenLayers',
    hidingPage(`${SHOWN}/OC /MC0 BDC ${HIDDEN}EMC\n`, layer('/BaseState /OFF')),
  ],
  'a form in a form on a layer off': [
    'hiddenLayers',
    hidingPage(`${SHOWN}/X1 Do\n`, {
      ...layer('/OFF [6 0 R]'),
      resources: '/XObject << /X1 7 0 R >>',
      more: [
        '<< /Type /OCG /Name (Notes) >>',
        form('0 1 0 rg 0 0 9 9 re f /X2 Do', '', '/XObject << /X2 8 0 R >>'),
        form(HIDDEN, '/OC 6 0 R'),
      ],
    }),
  ],
  'a comment in the content': ['earlierSaves', hidingPage(`${SHOWN}% ${HIDDEN_WORD}\n`)],
  'an operator nobody knows': ['otherData', hidingPage(`${SHOWN}(${HIDDEN_WORD}) note\n`)],
  'an operand too many': ['otherData', hidingPage(`${SHOWN}(${HIDDEN_WORD}) 1 g\n`)],
  'an entry of marked content nobody knows': [
    'otherData',
    hidingPage(`/Span << /Lang (en) /Note (${HIDDEN_WORD}) >> BDC ${SHOWN}EMC\n`),
  ],
  'a comment in a function': [
    null,
    hidingPage(`${SHOWN}/S1 sh\n`, {
      resources:
        '/Shading << /S1 << /ShadingType 2 /ColorSpace /DeviceGray /Coords [0 0 9 0] /Function 6 0 R >> >>',
      more: [
        stream('/FunctionType 4 /Domain [0 1] /Range [0 1]', `{ % ${HIDDEN_WORD}\n 0.5 mul }`),
      ],
    }),
  ],
  'a form never drawn': [
    'privateData',
    hidingPage(SHOWN, { resources: '/XObject << /X1 6 0 R >>', more: [form(HIDDEN)] }),
  ],
  'a picture never drawn': [
    'privateData',
    hidingPage(SHOWN, {
      resources: '/XObject << /I1 6 0 R >>',
      more: [picture(5, 2, HIDDEN_WORD)],
    }),
  ],
  'an alternate picture': [
    'privateData',
    hidingPage(`${SHOWN}q 50 0 0 50 0 0 cm /I1 Do Q\n`, {
      resources: '/XObject << /I1 6 0 R >>',
      more: [
        picture(1, 1, '\x80', '/Alternates [<< /Image 7 0 R /DefaultForPrinting false >>]'),
        picture(5, 2, HIDDEN_WORD),
      ],
    }),
  ],
  "a photograph's own words": ['metadata', photograph(`\xff\xe1\0\x12Exif\0\0${HIDDEN_WORD}`, '')],
  'what stands behind a photograph': ['metadata', photograph('', HIDDEN_WORD)],
  "a page's own metadata": [
    'metadata',
    hidingPage(SHOWN, { more: [XMP], page: '/Metadata 6 0 R' }),
  ],
  "a form's own metadata": [
    'metadata',
    hidingPage(`${SHOWN}/X1 Do\n`, {
      resources: '/XObject << /X1 7 0 R >>',
      more: [XMP, form('0 0 1 1 re f\n', '/Metadata 6 0 R')],
    }),
  ],
  "a font's own metadata": [
    'metadata',
    hidingPage(SHOWN, {
      more: [XMP, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Metadata 6 0 R >>'],
      font: '7 0 R',
    }),
  ],
  "a form's private data": [
    'privateData',
    hidingPage(`${SHOWN}/X1 Do\n`, {
      resources: '/XObject << /X1 6 0 R >>',
      more: [form('0 0 1 1 re f\n', `/PieceInfo << /App << /Private (${HIDDEN_WORD}) >> >>`)],
    }),
  ],
  'an associated file of the catalogue': [
    'embeddedFiles',
    hidingPage(SHOWN, { more: [CARRIED, CARRIER], catalogue: '/AF [7 0 R]' }),
  ],
  'an associated file of a page': [
    'embeddedFiles',
    hidingPage(SHOWN, { more: [CARRIED, CARRIER], page: '/AF [7 0 R]' }),
  ],
  'an associated file of a form': [
    'embeddedFiles',
    hidingPage(`${SHOWN}/X1 Do\n`, {
      resources: '/XObject << /X1 8 0 R >>',
      more: [CARRIED, CARRIER, form('0 0 1 1 re f\n', '/AF [7 0 R]')],
    }),
  ],
  'an own key of the information': [
    'metadata',
    hidingPage(SHOWN, {
      more: [`<< /Title (Kept) /Matter (${HIDDEN_WORD}) >>`],
      trailer: '/Info 6 0 R',
    }),
  ],
  'article threads': [
    'metadata',
    hidingPage(SHOWN, {
      more: [
        `<< /Type /Thread /I << /Title (${HIDDEN_WORD}) >> /F 7 0 R >>`,
        '<< /Type /Bead /T 6 0 R /N 7 0 R /V 7 0 R /P 3 0 R /R [0 0 10 10] >>',
      ],
      catalogue: '/Threads [6 0 R]',
    }),
  ],
  'user properties of the structure': [
    'privateData',
    hidingPage(SHOWN, {
      more: [
        '<< /Type /StructTreeRoot /K [7 0 R] >>',
        `<< /Type /StructElem /S /P /P 6 0 R /Pg 3 0 R /A << /O /UserProperties /P [<< /N (Note) /V (${HIDDEN_WORD}) /H true >>] >> >>`,
      ],
      catalogue: '/StructTreeRoot 6 0 R /MarkInfo << /UserProperties true >>',
    }),
  ],
  'a hidden annotation': [
    'marks',
    hidingPage(SHOWN, {
      more: [
        `<< /Type /Annot /Subtype /FreeText /Rect [10 10 90 30] /F 2 /Contents (${HIDDEN_WORD}) /DA (/F1 9 Tf) >>`,
      ],
      annots: '6 0 R',
    }),
  ],
  'a mark the structure leads to': [
    'marks',
    hidingPage(SHOWN, {
      more: [
        `<< /Type /Annot /Subtype /Text /Rect [10 10 90 30] /Contents (${HIDDEN_WORD}) >>`,
        '<< /Type /StructTreeRoot /K [8 0 R] >>',
        '<< /Type /StructElem /S /Annot /P 7 0 R /K << /Type /OBJR /Pg 3 0 R /Obj 6 0 R >> >>',
      ],
      annots: '6 0 R',
      catalogue: '/StructTreeRoot 7 0 R',
    }),
  ],
  "a field's other names": [
    'privateData',
    hidingPage(SHOWN, {
      more: [
        `<< /FT /Tx /T (name) /TU (Kept) /TM (${HIDDEN_WORD}) /Type /Annot /Subtype /Widget /Rect [10 10 90 30] /P 3 0 R /F 4 >>`,
      ],
      annots: '6 0 R',
      catalogue: '/AcroForm << /Fields [6 0 R] >>',
    }),
  ],
  'an entry nobody knows': [
    'otherData',
    hidingPage(SHOWN, { page: `/Matter << /Note (${HIDDEN_WORD}) >>` }),
  ],
  'a page taken out that a bookmark leads to': [
    'earlierSaves',
    hidingPage(SHOWN, {
      more: [
        '<< /Type /Outlines /First 7 0 R /Last 7 0 R /Count 1 >>',
        '<< /Title (Kept) /Parent 6 0 R /Dest [8 0 R /Fit] >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 9 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
        stream('', HIDDEN),
      ],
      catalogue: '/Outlines 6 0 R',
    }),
  ],
  'an object nothing reaches': ['earlierSaves', hidingPage(SHOWN, { more: [`(${HIDDEN_WORD})`] })],
  'bytes between the objects': [null, hidingPage(SHOWN, { before: `% ${HIDDEN_WORD}\n` })],
  'bytes after the end': ['earlierSaves', hidingPage(SHOWN, { after: HIDDEN_WORD })],
} as const satisfies Record<string, readonly [string | null, Uint8Array]>;

/** All a file's bytes say, its streams unpacked, its strings in hexadecimal and in two bytes a letter read too. */
export function allSaid(bytes: Uint8Array): string {
  const raw = Buffer.from(bytes).toString('latin1');
  const parts = [raw];
  for (const found of raw.matchAll(/stream\r?\n/g)) {
    const from = found.index + found[0].length;
    const to = raw.indexOf('endstream', from);
    if (to < 0) continue;
    const packed = Buffer.from(raw.slice(from, to), 'latin1');
    for (const cut of [0, 1, 2]) {
      try {
        parts.push(inflateSync(packed.subarray(0, packed.length - cut)).toString('latin1'));
        break;
      } catch {
        // Not packed so, or a line's end behind it.
      }
    }
  }
  const all = parts.join('\n');
  const hexadecimal = [...all.matchAll(/<([0-9A-Fa-f\s]{6,})>/g)].map((found) =>
    Buffer.from(found[1]!.replace(/\s/g, ''), 'hex').toString('latin1'),
  );
  return [all, ...hexadecimal].flatMap((text) => [text, text.replaceAll('\0', '')]).join('\n');
}

/** What of a file's bytes is no part of it: all but its header, its objects, their table and its trailer. */
export function strayBytes(bytes: Uint8Array): string {
  const raw = Buffer.from(bytes).toString('latin1');
  const table = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(raw);
  const from = Number(table![1]);
  const places = [...raw.slice(from).matchAll(/^(\d{10}) \d{5} n/gm)].map((entry) =>
    Number(entry[1]),
  );
  const ends = [...places, from].toSorted((a, b) => a - b);
  const objects = ends.slice(0, -1).map((start, at) => raw.slice(start, ends[at + 1]));
  const header = raw.slice(0, ends[0]).replace(/^%PDF-\d\.\d\n%[\x80-\xff]{4}\n/, '');
  return (
    header + objects.map((object) => object.replace(/^\d+ \d+ obj[\s\S]*endobj\s*$/, '')).join('')
  );
}

// A comments file as XFDF (docs/specs/035-pdf-documents/comments.md "Export comments"): ISO 19444-1's XML, one
// element per annotation, named by its kind, its entries as the format's attributes and children. Deterministic: what
// is written comes from the annotations alone.
import { PdfArray, PdfDict, PdfName, PdfNumber, PdfString, type PdfObject } from '@libpdf/core';
import { escapeXmlAttribute, escapeXmlText, XML_DECLARATION } from '@livedoc/office-packages';
import type { ExportedAnnotation } from './comments-export';

/** XFDF's own namespace. */
export const XFDF_NAMESPACE = 'http://ns.adobe.com/xfdf/';

type Resolve = Parameters<PdfDict['get']>[1];

/** The annotation flags XFDF names, bit by bit from the lowest. */
const FLAG_NAMES = [
  'invisible',
  'hidden',
  'print',
  'nozoom',
  'norotate',
  'noview',
  'readonly',
  'locked',
  'togglenoview',
  'lockedcontents',
] as const;

/** A border's style as XFDF names it. */
const STYLE_NAMES: Readonly<Record<string, string>> = {
  S: 'solid',
  D: 'dash',
  B: 'bevelled',
  I: 'inset',
  U: 'underline',
  C: 'cloudy',
};

const JUSTIFICATIONS = ['left', 'centered', 'right'] as const;

/** A number as XFDF writes it: at most four decimals, no trailing zeros. */
export const xfdfNumber = (n: number): string => String(Math.round(n * 10_000) / 10_000);

const numbersOf = (value: PdfObject | undefined): number[] =>
  value instanceof PdfArray
    ? value.toArray().flatMap((n) => (n instanceof PdfNumber ? [n.value] : []))
    : [];

const textOf = (dict: PdfDict, key: string): string | undefined => {
  const value = dict.get(key);
  if (value instanceof PdfString) return value.asString();
  if (value instanceof PdfName) return value.value;
  return undefined;
};

const hex = (n: number) =>
  Math.round(Math.max(0, Math.min(1, n)) * 255)
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();

/** A colour array as `#RRGGBB`: grey, RGB or CMYK; none where it is empty (no colour) or not a colour. */
export function xfdfColour(components: readonly number[]): string | undefined {
  if (components.length === 1) return `#${hex(components[0]!).repeat(3)}`;
  if (components.length === 3) return `#${components.map(hex).join('')}`;
  if (components.length === 4) {
    const [c, m, y, k] = components as [number, number, number, number];
    return `#${[c, m, y].map((part) => hex((1 - part) * (1 - k))).join('')}`;
  }
  return undefined;
}

/** The flags XFDF names, comma separated; none where no flag is set. */
export function xfdfFlags(bits: number): string | undefined {
  const named = FLAG_NAMES.filter((_, bit) => (bits & (1 << bit)) !== 0);
  return named.length > 0 ? named.join(',') : undefined;
}

/** Points as XFDF lists them: `x,y` pairs joined by `;`. */
const points = (values: readonly number[]): string => {
  const pairs: string[] = [];
  for (let at = 0; at + 1 < values.length; at += 2)
    pairs.push(`${xfdfNumber(values[at]!)},${xfdfNumber(values[at + 1]!)}`);
  return pairs.join(';');
};

const list = (values: readonly number[]): string => values.map(xfdfNumber).join(',');

/** The attributes of an annotation, in a stable order; absent ones left out. */
function attributesOf(a: ExportedAnnotation, resolve: Resolve): [string, string | undefined][] {
  const { dict } = a;
  const kind = dict.getName('Subtype')?.value ?? '';
  const border = dict.getDict('BS', resolve);
  const width = border?.getNumber('W')?.value ?? numbersOf(dict.get('Border', resolve))[2];
  const style = border?.getName('S')?.value;
  const dashes = numbersOf(border?.get('D', resolve));
  const opacity = dict.getNumber('CA')?.value;
  const line = numbersOf(dict.get('L', resolve));
  const ends = dict.getArray('LE', resolve)?.toArray() ?? [];
  const endName = (at: number) => {
    const end = ends[at];
    return end instanceof PdfName ? end.value : undefined;
  };
  const justification = dict.getNumber('Q')?.value;
  const rt = dict.getName('RT')?.value;
  const icon = kind === 'Text' || kind === 'Stamp' ? textOf(dict, 'Name') : undefined;
  return [
    ['page', String(a.page)],
    ['rect', list(numbersOf(dict.get('Rect', resolve)))],
    ['color', xfdfColour(numbersOf(dict.get('C', resolve)))],
    ['interior-color', xfdfColour(numbersOf(dict.get('IC', resolve)))],
    ['opacity', opacity === undefined || opacity === 1 ? undefined : xfdfNumber(opacity)],
    ['name', a.name],
    ['title', textOf(dict, 'T')],
    ['subject', textOf(dict, 'Subj')],
    ['date', textOf(dict, 'M')],
    ['creationdate', textOf(dict, 'CreationDate')],
    ['flags', xfdfFlags(dict.getNumber('F')?.value ?? 0)],
    ['inreplyto', a.irt ?? undefined],
    ['replyType', a.irt === null ? undefined : rt === 'Group' ? 'group' : 'reply'],
    ['icon', icon],
    ['state', textOf(dict, 'State')],
    ['statemodel', textOf(dict, 'StateModel')],
    [
      'coords',
      dict.has('QuadPoints') ? list(numbersOf(dict.get('QuadPoints', resolve))) : undefined,
    ],
    ['width', width === undefined ? undefined : xfdfNumber(width)],
    ['style', style === undefined ? undefined : STYLE_NAMES[style]],
    ['dashes', dashes.length > 0 ? list(dashes) : undefined],
    ['start', line.length === 4 ? points(line.slice(0, 2)) : undefined],
    ['end', line.length === 4 ? points(line.slice(2)) : undefined],
    ['head', endName(0)],
    ['tail', endName(1)],
    ['rotation', dict.has('Rotate') ? xfdfNumber(dict.getNumber('Rotate')?.value ?? 0) : undefined],
    ['justification', justification === undefined ? undefined : JUSTIFICATIONS[justification]],
  ];
}

/** The children of an annotation: its words, its strokes, its corners, its look as text. */
function childrenOf({ dict }: ExportedAnnotation, resolve: Resolve): string[] {
  const children: string[] = [];
  const contents = textOf(dict, 'Contents');
  if (contents !== undefined) children.push(`<contents>${escapeXmlText(contents)}</contents>`);
  const appearance = textOf(dict, 'DA');
  if (appearance !== undefined)
    children.push(`<defaultappearance>${escapeXmlText(appearance)}</defaultappearance>`);
  const style = textOf(dict, 'DS');
  if (style !== undefined) children.push(`<defaultstyle>${escapeXmlText(style)}</defaultstyle>`);
  const vertices = numbersOf(dict.get('Vertices', resolve));
  if (vertices.length > 0) children.push(`<vertices>${points(vertices)}</vertices>`);
  const strokes = dict.getArray('InkList', resolve)?.toArray() ?? [];
  if (strokes.length > 0) {
    const gestures = strokes.map((stroke) => `<gesture>${points(numbersOf(stroke))}</gesture>`);
    children.push(`<inklist>${gestures.join('')}</inklist>`);
  }
  return children;
}

/** The kind's element name: its subtype in lower case (`StrikeOut` as `strikeout`). */
const elementOf = (dict: PdfDict): string => (dict.getName('Subtype')?.value ?? '').toLowerCase();

function annotationXml(a: ExportedAnnotation, resolve: Resolve): string {
  const element = elementOf(a.dict);
  const attributes = attributesOf(a, resolve)
    .flatMap(([key, value]) =>
      value === undefined ? [] : [` ${key}="${escapeXmlAttribute(value)}"`],
    )
    .join('');
  const children = childrenOf(a, resolve);
  return children.length === 0
    ? `<${element}${attributes}/>`
    : `<${element}${attributes}>${children.join('')}</${element}>`;
}

/** The annotations as an XFDF file for the PDF `pdfName`. */
export function writeXfdf(
  annotations: readonly ExportedAnnotation[],
  pdfName: string,
  resolve: Resolve,
): string {
  return [
    XML_DECLARATION,
    `<xfdf xmlns="${XFDF_NAMESPACE}" xml:space="preserve">`,
    `<f href="${escapeXmlAttribute(pdfName)}"/>`,
    '<annots>',
    ...annotations.map((a) => annotationXml(a, resolve)),
    '</annots>',
    '</xfdf>',
    '',
  ].join('\n');
}

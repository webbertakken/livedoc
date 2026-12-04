// A PDF's field data (docs/specs/035-pdf-documents/fields.md "Field data"): each field's full name and value, written
// as XFDF or FDF, each field nested by the parts of its name; and read back from either. A file read is untrusted input:
// XML never resolving an entity, or PDF syntax read by LiveDoc's own bounded reader; a field nested past
// `PDF_FDF_MAX_DEPTH` is not followed, at most `PDF_MAX_FIELDS` values are read, each cut at the longest value a field
// holds. Pure: entries in, bytes out, and back.
import {
  attributeOf,
  childElements,
  escapeXmlAttribute,
  escapeXmlText,
  parseXml,
  textContent,
  type XmlElement,
} from '@livedoc/office-packages';
import { XFDF_NAMESPACE } from './comments-file';
import { readPdfSyntax, textOfBytes, type SyntaxValue } from './engine/pdf-syntax-read';
import { PDF_FDF_MAX_DEPTH, PDF_FIELD_VALUE_MAX_CHARS, PDF_MAX_FIELDS } from './limits';

export type FieldDataFormat = 'xfdf' | 'fdf';

/** One field's value: text, a list's options, or (`asName`) a tick box's or a radio group's button. */
export type FieldDataEntry = {
  readonly name: string;
  readonly value: string | readonly string[];
  readonly asName?: boolean;
};

export type FieldDataRefusal = 'format' | 'empty';

export type FieldDataRead =
  | { readonly ok: true; readonly entries: readonly FieldDataEntry[] }
  | { readonly ok: false; readonly refusal: FieldDataRefusal };

/** The entries as a tree of their names' parts, in the order each part first comes. */
type Node = { readonly part: string; entry?: FieldDataEntry; readonly kids: Node[] };

function treeOf(entries: readonly FieldDataEntry[]): Node[] {
  const root: Node[] = [];
  for (const entry of entries) {
    let level = root;
    let node: Node | undefined;
    for (const part of entry.name.split('.')) {
      node = level.find((kid) => kid.part === part);
      if (!node) level.push((node = { part, kids: [] }));
      level = node.kids;
    }
    node!.entry = entry;
  }
  return root;
}

const valuesOf = (entry: FieldDataEntry): readonly string[] =>
  typeof entry.value === 'string' ? [entry.value] : entry.value;

function xfdfField(node: Node): string {
  const values = node.entry
    ? valuesOf(node.entry)
        .map((value) => `<value>${escapeXmlText(value)}</value>`)
        .join('')
    : '';
  return `<field name="${escapeXmlAttribute(node.part)}">${values}${node.kids.map(xfdfField).join('')}</field>`;
}

/** A string as PDF syntax in ASCII alone: literal where it is printable ASCII, else UTF-16 with its mark, in hex. */
function pdfString(text: string): string {
  if (/^[\x20-\x7e]*$/.test(text)) return `(${text.replace(/[()\\]/g, (c) => `\\${c}`)})`;
  let hex = 'FEFF';
  for (let at = 0; at < text.length; at += 1)
    hex += text.charCodeAt(at).toString(16).toUpperCase().padStart(4, '0');
  return `<${hex}>`;
}

/** A name as PDF syntax: each byte outside the regular characters written as `#xx`. */
const pdfName = (value: string): string =>
  `/${[...new TextEncoder().encode(value)]
    .map((byte) =>
      byte > 0x20 && byte < 0x7f && !'#()<>[]{}/%'.includes(String.fromCharCode(byte))
        ? String.fromCharCode(byte)
        : `#${byte.toString(16).padStart(2, '0')}`,
    )
    .join('')}`;

function fdfField(node: Node): string {
  const parts = [`/T ${pdfString(node.part)}`];
  const { entry } = node;
  if (entry)
    parts.push(
      `/V ${
        typeof entry.value !== 'string'
          ? `[${entry.value.map(pdfString).join(' ')}]`
          : entry.asName
            ? pdfName(entry.value)
            : pdfString(entry.value)
      }`,
    );
  if (node.kids.length > 0) parts.push(`/Kids [${node.kids.map(fdfField).join(' ')}]`);
  return `<<${parts.join(' ')}>>`;
}

function write(
  entries: readonly FieldDataEntry[],
  format: FieldDataFormat,
  pdf: string,
): Uint8Array<ArrayBuffer> {
  const tree = treeOf(entries);
  const lines =
    format === 'xfdf'
      ? [
          '<?xml version="1.0" encoding="UTF-8"?>',
          `<xfdf xmlns="${XFDF_NAMESPACE}" xml:space="preserve">`,
          `<f href="${escapeXmlAttribute(pdf)}"/>`,
          `<fields>${tree.map(xfdfField).join('')}</fields>`,
          '</xfdf>',
        ]
      : [
          '%FDF-1.2',
          `1 0 obj\n<</FDF <</Fields [${tree.map(fdfField).join(' ')}] /F ${pdfString(pdf)}>>>>\nendobj`,
          'trailer\n<</Root 1 0 R>>',
          '%%EOF',
        ];
  // Copied: an encoder answers a view over any buffer, and a download takes one of its own.
  return Uint8Array.from(new TextEncoder().encode(`${lines.join('\n')}\n`));
}

/** What reading collects: the entries, at most `PDF_MAX_FIELDS`, each value cut at a field's longest. */
type Reading = { readonly entries: FieldDataEntry[] };

const cut = (value: string) => value.slice(0, PDF_FIELD_VALUE_MAX_CHARS);
const full = (reading: Reading) => reading.entries.length >= PDF_MAX_FIELDS;
const joined = (prefix: string, part: string) => (prefix === '' ? part : `${prefix}.${part}`);

function readXfdfField(element: XmlElement, prefix: string, depth: number, reading: Reading) {
  if (depth > PDF_FDF_MAX_DEPTH || full(reading)) return;
  const name = joined(prefix, attributeOf(element, '', 'name') ?? '');
  const children = childElements(element).filter((child) => child.uri === XFDF_NAMESPACE);
  const values = children
    .filter((child) => child.local === 'value')
    .map((v) => cut(textContent(v)));
  if (values.length > 0)
    reading.entries.push({ name, value: values.length === 1 ? values[0]! : values });
  for (const kid of children.filter((child) => child.local === 'field'))
    readXfdfField(kid, name, depth + 1, reading);
}

function readXfdf(bytes: Uint8Array): FieldDataRead {
  const parsed = parseXml(new TextDecoder().decode(bytes));
  if (!parsed.ok || parsed.root.uri !== XFDF_NAMESPACE || parsed.root.local !== 'xfdf')
    return { ok: false, refusal: 'format' };
  const reading: Reading = { entries: [] };
  for (const fields of childElements(parsed.root))
    if (fields.uri === XFDF_NAMESPACE && fields.local === 'fields')
      for (const field of childElements(fields))
        if (field.uri === XFDF_NAMESPACE && field.local === 'field')
          readXfdfField(field, '', 0, reading);
  return reading.entries.length > 0 ? { ok: true, ...reading } : { ok: false, refusal: 'empty' };
}

function readFdf(bytes: Uint8Array): FieldDataRead {
  const read = readPdfSyntax(bytes);
  if (!read.ok) return { ok: false, refusal: 'format' };
  const { objects } = read;
  // A reference followed a few times at most, so no loop of references holds the reading.
  const resolved = (value: SyntaxValue | undefined): SyntaxValue | undefined => {
    let at = value;
    for (let n = 0; at?.kind === 'ref'; n += 1)
      at = n < PDF_FDF_MAX_DEPTH ? objects.get(at.object) : undefined;
    return at;
  };
  const dict = (value: SyntaxValue | undefined) => {
    const at = resolved(value);
    return at?.kind === 'dict' ? at.entries : null;
  };
  const text = (value: SyntaxValue | undefined): string | null => {
    const at = resolved(value);
    if (at?.kind === 'string') return cut(textOfBytes(at.bytes));
    if (at?.kind === 'name') return cut(at.value);
    return null;
  };
  const reading: Reading = { entries: [] };
  const field = (value: SyntaxValue | undefined, prefix: string, depth: number) => {
    const entries = depth <= PDF_FDF_MAX_DEPTH && !full(reading) ? dict(value) : null;
    if (!entries) return;
    const name = joined(prefix, text(entries.get('T')) ?? '');
    const given = resolved(entries.get('V'));
    if (given?.kind === 'array') {
      const values = given.items.map(text).filter((v): v is string => v !== null);
      reading.entries.push({ name, value: values });
    } else {
      const one = text(given);
      if (one !== null) reading.entries.push({ name, value: one });
    }
    const kids = resolved(entries.get('Kids'));
    if (kids?.kind === 'array') for (const kid of kids.items) field(kid, name, depth + 1);
  };
  const root =
    dict(read.trailer?.entries.get('Root')) ??
    [...objects.values()]
      .map((value) => (value.kind === 'dict' && value.entries.has('FDF') ? value.entries : null))
      .find((entries) => entries !== null) ??
    null;
  const fields = resolved(dict(root?.get('FDF'))?.get('Fields'));
  if (fields?.kind === 'array') for (const item of fields.items) field(item, '', 0);
  return reading.entries.length > 0 ? { ok: true, ...reading } : { ok: false, refusal: 'empty' };
}

const isFdf = (bytes: Uint8Array): boolean =>
  new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).trimStart().startsWith('%FDF-');

export const FieldData = {
  /** The entries as an XFDF or FDF file for the PDF named `pdf`. */
  write,
  /** A field data file's values: FDF by its `%FDF-` header, else XFDF; refused where it is neither, or holds none. */
  read: (bytes: Uint8Array): FieldDataRead => (isFdf(bytes) ? readFdf(bytes) : readXfdf(bytes)),
  /** The format of a file by its first bytes. */
  formatOf: (bytes: Uint8Array): FieldDataFormat => (isFdf(bytes) ? 'fdf' : 'xfdf'),
} as const;

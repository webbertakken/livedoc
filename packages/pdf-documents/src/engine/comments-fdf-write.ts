// A comments file as FDF (docs/specs/035-pdf-documents/comments.md "Export comments"): PDF syntax, a catalog whose
// `/FDF` lists the annotations, each its own object naming its page by `/Page`. What ties an annotation to the PDF it
// came from (its page, pop-up, parent, appearance, place in the structure, LiveDoc's private entry) is left out, and
// what it answers is a reference to that annotation's object here. Written in ASCII alone, so it reads back the same.
import {
  PdfArray,
  PdfBool,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfStream,
  PdfString,
  type PdfObject,
} from '@libpdf/core';
import type { ExportedAnnotation } from './comments-export';
import { LIVEDOC_ENTRY } from './write-threads';

type Resolve = (ref: PdfRef) => PdfObject | null;

/** The entries never written: each ties the annotation to the PDF it came from, or is written anew. */
const LEFT_OUT = new Set([
  'P',
  'Popup',
  'Parent',
  'AP',
  'IRT',
  'StructParent',
  'Page',
  LIVEDOC_ENTRY,
]);

/** How deep a value's references are followed before it is written as null. */
export const FDF_VALUE_DEPTH = 8;

/** How many values one annotation writes at most: past it, each is written as null, so no file can blow it up. */
export const FDF_ANNOTATION_VALUES_MAX = 10_000;

/** A number as PDF syntax writes it: at most four decimals, no exponent. */
const numberOf = (n: number): string => {
  if (!Number.isFinite(n)) return '0';
  const rounded = Math.round(n * 10_000) / 10_000;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(4).replace(/0+$/, '');
};

const isRegular = (byte: number) =>
  byte > 0x20 && byte < 0x7f && !'#()<>[]{}/%'.includes(String.fromCharCode(byte));

/** A name, each byte outside the regular characters written as `#xx`. */
const nameOf = (value: string): string =>
  `/${[...new TextEncoder().encode(value)]
    .map((byte) =>
      isRegular(byte) ? String.fromCharCode(byte) : `#${byte.toString(16).padStart(2, '0')}`,
    )
    .join('')}`;

/** A literal string, every byte outside printable ASCII written as an octal escape. */
const stringOf = (bytes: Uint8Array): string =>
  `(${[...bytes]
    .map((byte) => {
      if (byte === 0x28 || byte === 0x29 || byte === 0x5c) return `\\${String.fromCharCode(byte)}`;
      if (byte < 0x20 || byte > 0x7e) return `\\${byte.toString(8).padStart(3, '0')}`;
      return String.fromCharCode(byte);
    })
    .join('')})`;

/** What one annotation's writing reads with: the resolver, and the values it may still write. */
type Writing = { readonly resolve: Resolve; left: number };

/** A value as PDF syntax: references followed and written in place, a stream or what cannot be followed as null. */
function valueOf(value: PdfObject, writing: Writing, depth: number): string {
  writing.left -= 1;
  if (writing.left < 0) return 'null';
  const { resolve } = writing;
  if (value instanceof PdfRef) {
    const target = depth < FDF_VALUE_DEPTH ? resolve(value) : null;
    return target ? valueOf(target, writing, depth + 1) : 'null';
  }
  if (value instanceof PdfStream) return 'null';
  if (value instanceof PdfDict) return dictOf(value, writing, depth, new Set());
  if (value instanceof PdfArray)
    return `[${value
      .toArray()
      .map((item) => valueOf(item, writing, depth + 1))
      .join(' ')}]`;
  if (value instanceof PdfName) return nameOf(value.value);
  if (value instanceof PdfString) return stringOf(value.bytes);
  if (value instanceof PdfNumber) return numberOf(value.value);
  if (value instanceof PdfBool) return value.value ? 'true' : 'false';
  // PdfNull, and anything else.
  return 'null';
}

function dictOf(
  dict: PdfDict,
  writing: Writing,
  depth: number,
  leftOut: ReadonlySet<string>,
  more = '',
): string {
  const entries: string[] = [];
  for (const [key, value] of dict) {
    if (leftOut.has(key.value)) continue;
    const written = valueOf(value, writing, depth + 1);
    if (written !== 'null') entries.push(`${nameOf(key.value)} ${written}`);
  }
  return `<<${entries.join(' ')}${more}>>`;
}

/** The annotations as an FDF file for the PDF `pdfName`: object 1 the catalog, the annotations from object 2. */
export function writeFdf(
  annotations: readonly ExportedAnnotation[],
  pdfName: string,
  resolve: Resolve,
): Uint8Array<ArrayBuffer> {
  const objectOf = new Map(annotations.map((a, at) => [a.name, at + 2]));
  const objects = annotations.map((a, at) => {
    const answered = a.irt === null ? undefined : objectOf.get(a.irt);
    const more = `${answered === undefined ? '' : ` /IRT ${answered} 0 R`} /Page ${a.page}`;
    return `${at + 2} 0 obj\n${dictOf(a.dict, { resolve, left: FDF_ANNOTATION_VALUES_MAX }, 0, LEFT_OUT, more)}\nendobj`;
  });
  const references = annotations.map((_, at) => `${at + 2} 0 R`).join(' ');
  const file = stringOf(new TextEncoder().encode(pdfName));
  // Copied into a buffer of its own: a Worker's encoder answers bytes over any kind of buffer.
  return new Uint8Array(
    new TextEncoder().encode(
      [
        '%FDF-1.2',
        `1 0 obj\n<</FDF <</Annots [${references}] /F ${file}>>>>\nendobj`,
        ...objects,
        'trailer\n<</Root 1 0 R>>',
        '%%EOF',
        '',
      ].join('\n'),
    ),
  );
}

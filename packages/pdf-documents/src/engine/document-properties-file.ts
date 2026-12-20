// A PDF's properties in the file (docs/specs/035-pdf-documents/document-tools.md "Description"): read from its
// information dictionary, else its XMP metadata, with the conformance claims and whether it is linearised; and the
// properties set written into both homes in step, as an addition. Read and written with the writer, so the surface's
// Properties and the room's bake read the same file the same way.
import {
  PdfBool,
  PdfDict,
  PdfName,
  PdfRef,
  PdfStream,
  PdfString,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import {
  DocumentProperties,
  INFO_KEY_OF,
  PDF_STANDARD_PROPERTIES,
  type CustomProperty,
  type PdfStandardProperty,
  type PropertiesSet,
} from '../document-properties';
import type { PdfPropertiesRead } from '../engine-contract';
import { PDF_CUSTOM_PROPERTIES_MAX, PDF_PROPERTY_MAX_CHARS, PDF_XMP_MAX_BYTES } from '../limits';
import { Xmp, type XmpFacts } from '../xmp-metadata';
import { XmpTree, type PdfXmpRead } from '../xmp-tree';
import { infoDictOf } from './info-entries';
import { readInitialView } from './initial-view-file';

/** What writing the properties did: the information dictionary's entries set or taken away, and the XMP's fate. */
export type PropertiesWritten = {
  readonly info: number;
  readonly xmp: 'written' | 'made' | 'unwritable';
};

/** The bytes a linearised file's first object must start within (ISO 32000-2, F.3.1). */
const LINEARISED_WITHIN = 1_024;

/** Whether the file is linearised: its first object, within its first kilobyte, is a linearisation dictionary. */
export function isLinearised(bytes: Uint8Array): boolean {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, LINEARISED_WITHIN));
  return /\/Linearized[\s/]/.test(head);
}

const cut = (text: string): string => text.slice(0, PDF_PROPERTY_MAX_CHARS);

/** An entry's value, followed where it is a reference. */
const resolved = (pdf: PDF, entry: PdfObject | undefined): PdfObject | null | undefined =>
  entry instanceof PdfRef ? pdf.getObject(entry) : entry;

/** The catalogue's metadata stream; null where it has none. */
function metadataOf(pdf: PDF): PdfStream | null {
  const stream = resolved(pdf, pdf.getCatalog().get('Metadata'));
  return stream instanceof PdfStream ? stream : null;
}

/** The XMP metadata as text: null where there is none; undefined where it is too large or no UTF-8 text. */
function xmpTextOf(pdf: PDF): string | null | undefined {
  const stream = metadataOf(pdf);
  if (!stream) return null;
  try {
    const bytes = stream.getDecodedData();
    if (bytes.length > PDF_XMP_MAX_BYTES) return undefined;
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    return undefined;
  }
}

/** Properties' Additional metadata: the stored file's XMP as a tree, or why there is none (document-tools.md). */
export function readXmpTree(pdf: PDF): PdfXmpRead {
  const text = xmpTextOf(pdf);
  if (text === null) return { state: 'none' };
  const tree = text === undefined ? null : XmpTree.read(text);
  return tree ? { state: 'read', tree } : { state: 'unreadable' };
}

/** The file's properties: the information dictionary's, else the XMP metadata's, with its claims. */
export function readDocumentProperties(pdf: PDF, bytes: Uint8Array): PdfPropertiesRead {
  const info = infoDictOf(pdf);
  const text = xmpTextOf(pdf);
  const xmp = typeof text === 'string' ? Xmp.read(text) : null;
  const standard = Object.fromEntries(
    PDF_STANDARD_PROPERTIES.map((key) => {
      const own = info?.get(INFO_KEY_OF[key]);
      const value = own instanceof PdfString ? own.asString() : (xmp?.standard[key] ?? '');
      return [key, cut(value)];
    }),
  ) as Record<PdfStandardProperty, string>;
  const custom: CustomProperty[] = [];
  for (const [name, value] of info ?? []) {
    const key = name.value;
    if (value instanceof PdfString && DocumentProperties.isCustomName(key))
      custom.push({ name: key, value: cut(value.asString()) });
  }
  custom.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const fact = (key: keyof XmpFacts, infoKey: string): string => {
    const own = info?.get(infoKey);
    return cut(own instanceof PdfString ? own.asString() : (xmp?.facts[key] ?? ''));
  };
  const catalog = pdf.getCatalog();
  const markInfo = resolved(pdf, catalog.get('MarkInfo'));
  const marked = markInfo instanceof PdfDict ? resolved(pdf, markInfo.get('Marked')) : null;
  const { pageIndex: _, ...initialView } = readInitialView(pdf);
  return {
    standard,
    custom: custom.slice(0, PDF_CUSTOM_PROPERTIES_MAX),
    creator: fact('creator', 'Creator'),
    producer: fact('producer', 'Producer'),
    created: fact('created', 'CreationDate'),
    modified: fact('modified', 'ModDate'),
    tagged: catalog.has('StructTreeRoot') && marked instanceof PdfBool && marked.value,
    conformance: xmp?.conformance ?? [],
    linearised: isLinearised(bytes),
    xmp: text === null ? 'none' : xmp ? 'read' : 'unreadable',
    initialView,
  };
}

/** The information dictionary, made and named by the trailer where the file has none. */
function infoFor(pdf: PDF): PdfDict {
  const held = infoDictOf(pdf);
  if (held) return held;
  const made = new PdfDict();
  pdf.context.info.trailer.set('Info', pdf.register(made));
  return made;
}

/**
 * Writes the properties set into the information dictionary and the XMP metadata in step (document-tools.md
 * "Description"); null where none is set. An XMP that cannot be read is kept as it is.
 */
export function writeDocumentProperties(pdf: PDF, set: PropertiesSet): PropertiesWritten | null {
  if (DocumentProperties.isNone(set)) return null;
  const info = infoFor(pdf);
  const entries: [string, string | null][] = [
    ...(Object.entries(set.standard) as [PdfStandardProperty, string][]).map(
      ([key, value]) => [INFO_KEY_OF[key], value === '' ? null : value] as [string, string | null],
    ),
    ...set.custom,
  ];
  for (const [key, value] of entries)
    if (value === null) info.delete(key);
    else info.set(key, PdfString.fromString(value));
  info.dirty = true;
  const text = xmpTextOf(pdf);
  const written = text === undefined ? null : Xmp.write(text, set);
  if (written === null) return { info: entries.length, xmp: 'unwritable' };
  const stream = PdfStream.fromDict(
    { Type: PdfName.of('Metadata'), Subtype: PdfName.of('XML') },
    new TextEncoder().encode(written),
  );
  const catalog = pdf.getCatalog();
  catalog.set('Metadata', pdf.register(stream));
  catalog.dirty = true;
  return { info: entries.length, xmp: text === null ? 'made' : 'written' };
}

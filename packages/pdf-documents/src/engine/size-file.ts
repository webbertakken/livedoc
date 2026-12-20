// Properties > Size as the writer reads the stored file (docs/specs/035-pdf-documents/document-tools.md "Size"): from
// the catalogue, each object once, in the first part to reach it: the pages' pictures, then their fonts, the embedded
// files, the pages and their drawing, the marks, the fields, the tags. A stream counts the bytes it stores, anything
// else the bytes it takes written out; a link back up (a parent, a page, a tag's object) is never followed.
import {
  PdfArray,
  PdfBool,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfStream,
  PdfString,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import { FileSize, type PdfSizeRead, type SizePart } from '../file-size';
import { PDF_MAX_TREE_DEPTH } from '../limits';

type Claimed = Exclude<SizePart, 'other'>;

/** What an indirect object's frame takes: "12 0 obj", "endobj", and its line in the cross-reference table. */
const OBJECT_FRAME_BYTES = 40;
/** "stream" and "endstream" around a stream's bytes. */
const STREAM_FRAME_BYTES = 20;

/** Keys that lead back up or across, never into what an object holds. */
const BACK = new Set([
  'Parent',
  'P',
  'Pg',
  'Page',
  'Obj',
  'Prev',
  'Next',
  'Dest',
  'D',
  'Last',
  'First',
]);

/** The bytes a direct object takes written out, its references by their own few bytes. */
function writtenBytes(value: PdfObject, depth = 0): number {
  if (depth >= PDF_MAX_TREE_DEPTH) return 0;
  if (value instanceof PdfStream)
    return writtenBytes(new PdfDict(value), depth + 1) + value.data.length + STREAM_FRAME_BYTES;
  if (value instanceof PdfDict) {
    let bytes = 4;
    for (const [key, each] of value) bytes += key.value.length + 2 + writtenBytes(each, depth + 1);
    return bytes;
  }
  if (value instanceof PdfArray)
    return value.toArray().reduce((bytes, each) => bytes + 1 + writtenBytes(each, depth + 1), 2);
  if (value instanceof PdfName) return value.value.length + 1;
  if (value instanceof PdfNumber) return String(value.value).length;
  if (value instanceof PdfString) return value.bytes.length + 2;
  if (value instanceof PdfRef) return `${value.objectNumber} ${value.generation} R`.length;
  if (value instanceof PdfBool) return value.value ? 4 : 5;
  return 4;
}

export function readSize(pdf: PDF, bytes: number): PdfSizeRead {
  const counted = new Map<Claimed, number>();
  const seen = new Set<number>();
  const resolved = (value: PdfObject | undefined): PdfObject | undefined =>
    value instanceof PdfRef ? (pdf.getObject(value) ?? undefined) : value;
  const dictOf = (value: PdfObject | undefined): PdfDict | null => {
    const read = resolved(value);
    return read instanceof PdfDict ? read : null;
  };
  const listOf = (value: PdfObject | undefined): PdfObject[] => {
    const read = resolved(value);
    return read instanceof PdfArray ? read.toArray() : [];
  };
  const nameOf = (value: PdfObject | undefined): string | null => {
    const read = resolved(value);
    return read instanceof PdfName ? read.value : null;
  };

  /** Counts an object for `part`, and everything it holds not claimed before; `skip` leaves keys to later parts. */
  const claim = (
    part: Claimed,
    value: PdfObject | undefined,
    skip: ReadonlySet<string> = BACK,
    depth = 0,
  ): void => {
    if (value === undefined || depth >= PDF_MAX_TREE_DEPTH) return;
    if (value instanceof PdfRef) {
      if (seen.has(value.objectNumber)) return;
      const object = pdf.getObject(value);
      if (!object) return;
      seen.add(value.objectNumber);
      counted.set(part, (counted.get(part) ?? 0) + OBJECT_FRAME_BYTES + writtenBytes(object));
      claim(part, object, skip, depth + 1);
      return;
    }
    if (value instanceof PdfDict) {
      for (const [key, each] of value) if (!skip.has(key.value)) claim(part, each, BACK, depth + 1);
      return;
    }
    if (value instanceof PdfArray)
      for (const each of value.toArray()) claim(part, each, BACK, depth + 1);
  };

  const pages = pdf.getPages();
  const resourcesOf = (page: PdfDict): PdfDict | null => {
    for (
      let node: PdfDict | null = page, depth = 0;
      node && depth < PDF_MAX_TREE_DEPTH;
      depth += 1
    ) {
      const own = dictOf(node.get('Resources'));
      if (own) return own;
      node = dictOf(node.get('Parent'));
    }
    return null;
  };
  // Pictures and fonts, through every resources dictionary the pages and their forms reach.
  const walkResources = (
    resources: PdfDict | null,
    depth: number,
    visit: (dict: PdfDict) => void,
  ): void => {
    if (!resources || depth >= PDF_MAX_TREE_DEPTH) return;
    visit(resources);
    const objects = dictOf(resources.get('XObject'));
    if (objects)
      for (const [, each] of objects)
        if (nameOf(dictOf(each)?.get('Subtype')) === 'Form')
          walkResources(dictOf(dictOf(each)?.get('Resources')), depth + 1, visit);
  };
  const everyResources = (visit: (dict: PdfDict) => void) => {
    for (const page of pages) walkResources(resourcesOf(page.dict), 0, visit);
  };
  everyResources((resources) => {
    const objects = dictOf(resources.get('XObject'));
    if (objects)
      for (const [, each] of objects)
        if (nameOf(dictOf(each)?.get('Subtype')) === 'Image') claim('pictures', each);
  });
  everyResources((resources) => {
    const fonts = dictOf(resources.get('Font'));
    if (fonts) for (const [, each] of fonts) claim('fonts', each);
  });

  const catalog = pdf.getCatalog();
  claim('embedded', dictOf(catalog.get('Names'))?.get('EmbeddedFiles'));
  // The pages: each page's own object and its drawing, its marks and fields left to theirs.
  claim('content', catalog.get('Pages'), new Set([...BACK, 'Kids']));
  for (const page of pages) {
    const ref = page.ref;
    if (ref) claim('content', ref, new Set([...BACK, 'Annots']));
  }
  const isField = (value: PdfObject | undefined) =>
    nameOf(dictOf(value)?.get('Subtype')) === 'Widget';
  for (const page of pages)
    for (const each of listOf(page.dict.get('Annots'))) {
      if (nameOf(dictOf(each)?.get('Subtype')) === 'FileAttachment')
        claim('embedded', dictOf(each)?.get('FS'));
      if (!isField(each)) claim('marks', each);
    }
  claim('fields', catalog.get('AcroForm'));
  for (const page of pages)
    for (const each of listOf(page.dict.get('Annots'))) if (isField(each)) claim('fields', each);
  claim('structure', catalog.get('StructTreeRoot'));
  return FileSize.of(bytes, counted);
}

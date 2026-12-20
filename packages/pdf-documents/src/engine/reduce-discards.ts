// What Smallest takes away (docs/specs/035-pdf-documents/document-tools.md "Smallest, in the file"): pages'
// thumbnails, other programs' private data in page-piece dictionaries (LiveDoc's own kept), and named destinations
// nothing in the file names. Each answers how many it took away; the full rewrite then leaves out what they held.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfRef,
  PdfStream,
  PdfString,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import { PDF_MAX_TREE_DEPTH } from '../limits';

/** LiveDoc's own page-piece entry: its header and footer sets, watermarks and backgrounds. */
const OWN_PIECE = 'LiveDoc';

const resolved = (pdf: PDF, value: PdfObject | undefined): PdfObject | undefined =>
  value instanceof PdfRef ? (pdf.getObject(value) ?? undefined) : value;

const dictOf = (pdf: PDF, value: PdfObject | undefined): PdfDict | null => {
  const read = resolved(pdf, value);
  return read instanceof PdfDict ? read : null;
};

/** Takes every page's thumbnail away; how many there were. */
export function dropThumbnails(pdf: PDF): number {
  let dropped = 0;
  for (const page of pdf.getPages())
    if (page.dict.has('Thumb')) {
      page.dict.delete('Thumb');
      dropped += 1;
    }
  return dropped;
}

/** Every form the pages draw, through their resources, each once. */
function formsOf(pdf: PDF): PdfStream[] {
  const forms: PdfStream[] = [];
  const seen = new Set<PdfObject>();
  const walk = (resources: PdfDict | null, depth: number) => {
    if (!resources || depth >= PDF_MAX_TREE_DEPTH) return;
    const objects = dictOf(pdf, resources.get('XObject'));
    if (!objects) return;
    for (const [, each] of objects) {
      const form = resolved(pdf, each);
      if (!(form instanceof PdfStream) || seen.has(form)) continue;
      if (form.getName('Subtype')?.value !== 'Form') continue;
      seen.add(form);
      forms.push(form);
      walk(dictOf(pdf, form.get('Resources')), depth + 1);
    }
  };
  for (const page of pdf.getPages()) walk(dictOf(pdf, page.dict.get('Resources')), 0);
  return forms;
}

/** Takes other programs' entries out of every page-piece dictionary; how many entries it took. */
export function dropPrivateData(pdf: PDF): number {
  let dropped = 0;
  const owners = [pdf.getCatalog(), ...pdf.getPages().map((page) => page.dict), ...formsOf(pdf)];
  for (const owner of owners) {
    const pieces = dictOf(pdf, owner.get('PieceInfo'));
    if (!pieces) continue;
    for (const [key] of [...pieces])
      if (key.value !== OWN_PIECE) {
        pieces.delete(key.value);
        dropped += 1;
      }
    if (pieces.size === 0) owner.delete('PieceInfo');
  }
  return dropped;
}

const nameText = (value: PdfObject | undefined): string | null =>
  value instanceof PdfString
    ? new TextDecoder('latin1').decode(value.bytes)
    : value instanceof PdfName
      ? value.value
      : null;

/** The names the file's own links, bookmarks and actions go to: every `/Dest` and go-to action's `/D` that is a name. */
function namesUsed(pdf: PDF): Set<string> {
  const used = new Set<string>();
  const seen = new Set<string>();
  const stack: { value: PdfObject; depth: number }[] = [{ value: pdf.getCatalog(), depth: 0 }];
  while (stack.length > 0) {
    const { value, depth } = stack.pop()!;
    if (depth >= PDF_MAX_TREE_DEPTH) continue;
    if (value instanceof PdfRef) {
      const key = `${value.objectNumber} ${value.generation}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const body = pdf.getObject(value);
      if (body) stack.push({ value: body, depth: 0 });
      continue;
    }
    if (value instanceof PdfArray) {
      for (const each of value.toArray()) stack.push({ value: each, depth: depth + 1 });
      continue;
    }
    if (!(value instanceof PdfDict) || value instanceof PdfStream) continue;
    const goTo = value.getName('S')?.value === 'GoTo';
    for (const [key, each] of value) {
      // The named destinations themselves name no place by being listed.
      if (key.value === 'Dests') continue;
      if (key.value === 'Dest' || key.value === 'OpenAction' || (goTo && key.value === 'D')) {
        const name = nameText(resolved(pdf, each));
        if (name !== null) used.add(name);
      }
      stack.push({ value: each, depth: depth + 1 });
    }
  }
  return used;
}

/** A name tree's pairs, its `Names` read before its `Kids`, each node once. */
export function treePairs(pdf: PDF, root: PdfDict): [PdfString, PdfObject][] {
  const pairs: [PdfString, PdfObject][] = [];
  const seen = new Set<PdfDict>();
  const walk = (node: PdfDict | null, depth: number) => {
    if (!node || seen.has(node) || depth >= PDF_MAX_TREE_DEPTH) return;
    seen.add(node);
    const names = resolved(pdf, node.get('Names'));
    if (names instanceof PdfArray) {
      const items = names.toArray();
      for (let at = 0; at + 1 < items.length; at += 2) {
        const key = resolved(pdf, items[at]);
        if (key instanceof PdfString) pairs.push([key, items[at + 1]!]);
      }
    }
    const kids = resolved(pdf, node.get('Kids'));
    if (kids instanceof PdfArray)
      for (const kid of kids.toArray()) walk(dictOf(pdf, kid), depth + 1);
  };
  walk(root, 0);
  return pairs;
}

/** Takes away every named destination the file's own links, bookmarks and actions never name; how many it took. */
export function dropUnusedDestinations(pdf: PDF): number {
  const catalog = pdf.getCatalog();
  const names = dictOf(pdf, catalog.get('Names'));
  const tree = names ? dictOf(pdf, names.get('Dests')) : null;
  const old = dictOf(pdf, catalog.get('Dests'));
  if (!tree && !old) return 0;
  const used = namesUsed(pdf);
  let dropped = 0;
  if (tree && names) {
    const pairs = treePairs(pdf, tree);
    const kept = pairs.filter(([key]) => used.has(new TextDecoder('latin1').decode(key.bytes)));
    dropped += pairs.length - kept.length;
    if (kept.length === 0) names.delete('Dests');
    else if (kept.length < pairs.length) {
      const sorted = kept.sort(([a], [b]) => compareBytes(a.bytes, b.bytes));
      names.set('Dests', PdfDict.of({ Names: new PdfArray(sorted.flat()) }));
    }
    if (names.size === 0) catalog.delete('Names');
  }
  if (old) {
    for (const [key] of [...old])
      if (!used.has(key.value)) {
        old.delete(key.value);
        dropped += 1;
      }
    if (old.size === 0) catalog.delete('Dests');
  }
  return dropped;
}

function compareBytes(a: Uint8Array, b: Uint8Array): number {
  for (let at = 0; at < Math.min(a.length, b.length); at += 1)
    if (a[at] !== b[at]) return a[at]! - b[at]!;
  return a.length - b.length;
}

/** Takes the outline away; whether there was one. */
export function dropBookmarks(pdf: PDF): boolean {
  return pdf.getCatalog().delete('Outlines');
}

/** Takes the embedded files' tree away; whether there was one. Pinned files stay with their marks. */
export function dropEmbeddedFiles(pdf: PDF): boolean {
  const catalog = pdf.getCatalog();
  const names = dictOf(pdf, catalog.get('Names'));
  const had = names?.delete('EmbeddedFiles') ?? false;
  if (names && names.size === 0) catalog.delete('Names');
  return had;
}

/** Every field and its kids, each once. */
export function fieldsOf(pdf: PDF): PdfDict[] {
  const fields: PdfDict[] = [];
  const seen = new Set<PdfDict>();
  const walk = (list: PdfObject | undefined, depth: number) => {
    const read = resolved(pdf, list);
    if (!(read instanceof PdfArray) || depth >= PDF_MAX_TREE_DEPTH) return;
    for (const each of read.toArray()) {
      const field = dictOf(pdf, each);
      if (!field || seen.has(field)) continue;
      seen.add(field);
      fields.push(field);
      walk(field.get('Kids'), depth + 1);
    }
  };
  walk(dictOf(pdf, pdf.getCatalog().get('AcroForm'))?.get('Fields'), 0);
  return fields;
}

/**
 * Takes the form's scripts away: every field's and widget's `/AA`, the calculation order and the document's
 * `/JavaScript` names; whether there were any.
 */
export function dropScripts(pdf: PDF): boolean {
  let had = false;
  const widgets = pdf
    .getPages()
    .flatMap((page) => {
      const marks = resolved(pdf, page.dict.get('Annots'));
      return marks instanceof PdfArray ? marks.toArray() : [];
    })
    .flatMap((mark) => {
      const dict = dictOf(pdf, mark);
      return dict?.getName('Subtype')?.value === 'Widget' ? [dict] : [];
    });
  for (const owner of [...fieldsOf(pdf), ...widgets]) had = owner.delete('AA') || had;
  had = dictOf(pdf, pdf.getCatalog().get('AcroForm'))?.delete('CO') || had;
  const names = dictOf(pdf, pdf.getCatalog().get('Names'));
  had = names?.delete('JavaScript') || had;
  if (names && names.size === 0) pdf.getCatalog().delete('Names');
  return had;
}

/**
 * Takes the tags away: the structure tree, `/MarkInfo`, and every `/StructParents` and `/StructParent` the catalogue
 * reaches; whether there was a structure tree.
 */
export function dropTags(pdf: PDF): boolean {
  const catalog = pdf.getCatalog();
  const had = catalog.delete('StructTreeRoot');
  catalog.delete('MarkInfo');
  const seen = new Set<string>();
  const stack: { value: PdfObject; depth: number }[] = [{ value: catalog, depth: 0 }];
  while (stack.length > 0) {
    const { value, depth } = stack.pop()!;
    if (depth >= PDF_MAX_TREE_DEPTH) continue;
    if (value instanceof PdfRef) {
      const key = `${value.objectNumber} ${value.generation}`;
      const body = seen.has(key) ? null : pdf.getObject(value);
      seen.add(key);
      if (body) stack.push({ value: body, depth: 0 });
    } else if (value instanceof PdfArray)
      for (const each of value.toArray()) stack.push({ value: each, depth: depth + 1 });
    else if (value instanceof PdfDict) {
      value.delete('StructParents');
      value.delete('StructParent');
      for (const [, each] of value) stack.push({ value: each, depth: depth + 1 });
    }
  }
  return had;
}

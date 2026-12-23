// The named places written into the file (docs/specs/035-pdf-documents/objects.md "In the file"): where the live
// changes add, rename or delete one, the catalogue's `Names` `Dests` tree is written anew as an addition, one leaf of
// every place sorted by name: the file's own as the file has them (its older `Dests` carried in, the tree's first), a
// renamed one under its new name and its old, a deleted one left out, an added one at its point or its page's top
// left corner. And the name a link to a place is written with (`Dest (<name>)`), where the place is still there.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNull,
  PdfNumber,
  PdfRef,
  PdfString,
  type PDF,
  type PDFPage,
  type PdfObject,
} from '@libpdf/core';
import { PDF_MAX_TREE_DEPTH, PDF_PLACES_MAX } from '../limits';
import { PlaceId, type PlaceEntry } from '../named-place';
import type { PageName } from '../page-name';
import type { RemovedKind } from '../pdf-change';
import { shownBoxOf } from './page-box-file';

/** Whether the tree was written, the places it holds, and those left out: no destination, or a page not held. */
export type PlacesWritten = {
  readonly written: boolean;
  readonly count: number;
  readonly lost: number;
};

/** The name a link to a place is written with; null where the place is no longer there. */
export type PlaceNameOf = (id: PlaceId) => string | null;

/** A place of the file as the writer reads it: its name as the file writes it, and its destination as it is. */
export type FileEntry = { readonly key: PdfString; readonly value: PdfObject };

/** A name to write, under the id that gives it, and its destination; null where it has none in the file. */
type Leaf = { readonly id: PlaceId; readonly key: PdfString; readonly value: PdfObject | null };

const resolver = (pdf: PDF) => (ref: PdfRef) => pdf.getObject(ref);

/** The object behind a reference, or the object itself. */
const direct = (pdf: PDF, value: PdfObject | undefined): PdfObject | undefined =>
  value instanceof PdfRef ? (pdf.getObject(value) ?? undefined) : value;

/**
 * The file's named places by name: the tree's, walked no deeper than the depth limit and never through a node twice,
 * then those of the older `Dests` the tree does not name; at most twice PDF_PLACES_MAX, as the reader visits.
 */
export function filePlaces(pdf: PDF): Map<string, FileEntry> {
  const resolve = resolver(pdf);
  const catalog = pdf.getCatalog();
  const places = new Map<string, FileEntry>();
  const most = 2 * PDF_PLACES_MAX;
  const walked = new Set<PdfDict>();
  const walk = (node: PdfDict | undefined, depth: number): void => {
    if (!node || walked.has(node) || depth >= PDF_MAX_TREE_DEPTH) return;
    walked.add(node);
    const names = node.getArray('Names', resolve)?.toArray() ?? [];
    for (let at = 0; at + 1 < names.length && places.size < most; at += 2) {
      const key = names[at];
      if (!(key instanceof PdfString)) continue;
      const name = key.asString();
      if (!places.has(name)) places.set(name, { key, value: names[at + 1]! });
    }
    for (const kid of node.getArray('Kids', resolve)?.toArray() ?? []) {
      const child = direct(pdf, kid);
      walk(child instanceof PdfDict ? child : undefined, depth + 1);
    }
  };
  walk(catalog.getDict('Names', resolve)?.getDict('Dests', resolve), 0);
  for (const [name, value] of catalog.getDict('Dests', resolve) ?? []) {
    if (places.size >= most) break;
    if (!places.has(name.value))
      places.set(name.value, { key: PdfString.fromString(name.value), value });
  }
  return places;
}

/** Whether a destination goes to a page the file holds: an array, or a dictionary's `D`, naming one of its pages. */
function reachesPage(pdf: PDF, value: PdfObject, pages: ReadonlySet<number>): boolean {
  let destination = direct(pdf, value);
  if (destination instanceof PdfDict) destination = direct(pdf, destination.get('D'));
  const page = destination instanceof PdfArray ? destination.at(0) : undefined;
  return page instanceof PdfRef && pages.has(page.objectNumber);
}

/** An added place's destination: its point, else its page's crop box's top left corner; the reader's zoom kept. */
function destinationOf(pdf: PDF, page: PDFPage, at: readonly [number, number] | null): PdfArray {
  const shown = shownBoxOf(pdf, page.dict);
  const [x, y] = at ?? [shown[0], shown[3]];
  return PdfArray.of(
    page.ref,
    PdfName.of('XYZ'),
    PdfNumber.of(x),
    PdfNumber.of(y),
    PdfNull.instance,
  );
}

const compareBytes = (a: Uint8Array, b: Uint8Array): number => {
  for (let at = 0; at < Math.min(a.length, b.length); at += 1)
    if (a[at] !== b[at]) return a[at]! - b[at]!;
  return a.length - b.length;
};

/** Whether the live changes change the places: one added or renamed, or one of the file deleted. */
const changesPlaces = (
  entries: ReadonlyMap<PlaceId, PlaceEntry>,
  removed: ReadonlyMap<string, RemovedKind>,
): boolean => entries.size > 0 || [...removed.values()].includes('place');

/**
 * Writes the places where the live changes change them, and answers the name each place is written under for the
 * links to it. A name two places give is written once, for the place whose id sorts first.
 */
export function writePlaces(
  pdf: PDF,
  pages: ReadonlyMap<PageName, PDFPage>,
  entries: ReadonlyMap<PlaceId, PlaceEntry>,
  removed: ReadonlyMap<string, RemovedKind>,
): PlacesWritten & { readonly nameOf: PlaceNameOf } {
  const file = filePlaces(pdf);
  const held = new Set([...pages.values()].map((page) => page.ref.objectNumber));
  const leaves: Leaf[] = [];
  for (const [name, { key, value }] of file) {
    const id = PlaceId.ofFile(name);
    if (removed.get(id) === 'place') continue;
    const fit = reachesPage(pdf, value, held) ? value : null;
    leaves.push({ id, key, value: fit });
    const entry = entries.get(id);
    if (entry?.kind === 'renamed' && entry.name !== name)
      leaves.push({ id, key: PdfString.fromString(entry.name), value: fit });
  }
  for (const [id, entry] of entries) {
    if (entry.kind !== 'added') continue;
    const page = pages.get(entry.page);
    leaves.push({
      id,
      key: PdfString.fromString(entry.name),
      value: page ? destinationOf(pdf, page, entry.at) : null,
    });
  }

  // The name each place is listed under, where it is written: a renamed place's new one.
  const listedName = (id: PlaceId): string | null => {
    const entry = entries.get(id);
    if (entry) return entry.name;
    const name = PlaceId.fileName(id);
    return name !== null && file.has(name) ? name : null;
  };
  const written = new Map<string, Leaf>();
  let lost = 0;
  for (const leaf of [...leaves].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    const name = leaf.key.asString();
    if (leaf.value === null || written.has(name)) lost += 1;
    else written.set(name, leaf);
  }
  const nameOf: PlaceNameOf = (id) => {
    const name = removed.get(id) === 'place' ? null : listedName(id);
    return name !== null && written.get(name)?.id === id ? name : null;
  };
  if (!changesPlaces(entries, removed)) return { written: false, count: 0, lost: 0, nameOf };

  const sorted = [...written.values()].sort((a, b) => compareBytes(a.key.bytes, b.key.bytes));
  const tree = PdfDict.of({
    Names: PdfArray.of(...sorted.flatMap((leaf) => [leaf.key, leaf.value!])),
  });
  const catalog = pdf.getCatalog();
  const resolve = resolver(pdf);
  const names = catalog.getDict('Names', resolve);
  if (names) names.set('Dests', pdf.register(tree));
  else catalog.set('Names', PdfDict.of({ Dests: pdf.register(tree) }));
  catalog.delete('Dests');
  return { written: true, count: written.size, lost, nameOf };
}

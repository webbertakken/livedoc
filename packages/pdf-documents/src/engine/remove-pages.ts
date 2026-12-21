// Pages deleted from the file a bake writes (docs/specs/035-pdf-documents/organising-pages.md "In the file"): the
// pages leave the page tree, and with them what only they reach: their fields' widgets leave the form (a field left
// with none goes too), their structure elements and parent tree entries, the named places on them, the links on other
// pages that lead to them or to those places, and an open action to one. A bookmark to one keeps its title and goes
// nowhere. Anything else that still names a deleted page, or what left with it, is left naming nothing, so the full
// save that follows writes no byte of the page: it writes only what is still reached.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfString,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import { PDF_MAX_TREE_DEPTH } from '../limits';

/** What a removal took, counted for its fingerprint, and the full names of the fields that left the form. */
export type PagesRemoved = {
  readonly count: number;
  readonly fields: readonly string[];
  readonly links: number;
  readonly bookmarks: number;
  readonly places: number;
  readonly other: number;
};

const keyOf = (ref: PdfRef): string => `${ref.objectNumber} ${ref.generation}`;

/** The removal's working state: the objects gone, by reference key, and how they are read. */
type Gone = {
  readonly pdf: PDF;
  /** The pages removed. */
  readonly pages: Set<string>;
  /** Their annotations, and every field node removed with them: never reached again. */
  readonly objects: Set<string>;
  /** The named places removed, by name. */
  readonly names: Set<string>;
};

const resolve = (pdf: PDF, value: PdfObject | undefined): PdfObject | undefined =>
  value instanceof PdfRef ? (pdf.getObject(value) ?? undefined) : value;

const dictOf = (pdf: PDF, value: PdfObject | undefined): PdfDict | null => {
  const read = resolve(pdf, value);
  return read instanceof PdfDict ? read : null;
};

const isGone = (gone: Gone, value: PdfObject | undefined): boolean =>
  value instanceof PdfRef && (gone.pages.has(keyOf(value)) || gone.objects.has(keyOf(value)));

/** A name a destination is called by, as text: a string's or a name's. */
const nameText = (value: PdfObject | undefined): string | null =>
  value instanceof PdfString ? value.asString() : value instanceof PdfName ? value.value : null;

/** Whether a destination leads to a page removed: an array naming one, a dictionary's `D`, or a place removed. */
function leadsAway(gone: Gone, value: PdfObject | undefined): boolean {
  const named = nameText(value);
  if (named !== null) return gone.names.has(named);
  let destination = resolve(gone.pdf, value);
  if (destination instanceof PdfDict) destination = resolve(gone.pdf, destination.get('D'));
  return destination instanceof PdfArray && isGone(gone, destination.at(0));
}

/** Whether an action is a go-to whose destination leads to a page removed. */
function goesAway(gone: Gone, action: PdfObject | undefined): boolean {
  const dict = dictOf(gone.pdf, action);
  return dict?.getName('S')?.value === 'GoTo' && leadsAway(gone, dict.get('D'));
}

/** The named places on the pages removed leave the tree and the older `Dests`; answers how many. */
function removePlaces(gone: Gone): number {
  const { pdf } = gone;
  const catalog = pdf.getCatalog();
  const seen = new Set<PdfDict>();
  let removed = 0;
  const walk = (node: PdfDict | null, depth: number): void => {
    if (!node || seen.has(node) || depth >= PDF_MAX_TREE_DEPTH) return;
    seen.add(node);
    const list = resolve(pdf, node.get('Names'));
    if (list instanceof PdfArray) {
      for (let at = list.length - 2; at >= 0; at -= 2) {
        const name = nameText(list.at(at));
        if (name === null || !leadsAway(gone, list.at(at + 1))) continue;
        gone.names.add(name);
        list.remove(at + 1);
        list.remove(at);
        removed += 1;
      }
    }
    const kids = resolve(pdf, node.get('Kids'));
    if (kids instanceof PdfArray)
      for (const kid of kids.toArray()) walk(dictOf(pdf, kid), depth + 1);
  };
  walk(dictOf(pdf, dictOf(pdf, catalog.get('Names'))?.get('Dests')), 0);
  const older = dictOf(pdf, catalog.get('Dests'));
  for (const [name, value] of older ? [...older] : []) {
    if (!leadsAway(gone, value)) continue;
    gone.names.add(name.value);
    older!.delete(name);
    removed += 1;
  }
  return removed;
}

/**
 * The widgets of the pages removed leave the form: taken from their fields' `Kids`, and a field left with none taken
 * too. Answers the full names of the fields removed.
 */
function removeFields(gone: Gone): string[] {
  const { pdf } = gone;
  const removed: string[] = [];
  const seen = new Set<PdfDict>();
  // Prunes `list` of what left; answers whether it held anything and holds nothing now.
  const prune = (list: PdfArray, prefix: string, depth: number): boolean => {
    if (list.length === 0) return false;
    for (let at = list.length - 1; at >= 0; at -= 1) {
      const entry = list.at(at)!;
      const node = dictOf(pdf, entry);
      const own = node?.getString('T')?.asString();
      const name = own === undefined ? prefix : prefix ? `${prefix}.${own}` : own;
      let leaves = isGone(gone, entry);
      if (!leaves && node && !seen.has(node) && depth < PDF_MAX_TREE_DEPTH) {
        seen.add(node);
        const kids = resolve(pdf, node.get('Kids'));
        leaves = kids instanceof PdfArray && prune(kids, name, depth + 1);
      }
      if (!leaves) continue;
      list.remove(at);
      if (entry instanceof PdfRef) gone.objects.add(keyOf(entry));
      if (own !== undefined) removed.push(name);
    }
    return list.length === 0;
  };
  const fields = resolve(pdf, dictOf(pdf, pdf.getCatalog().get('AcroForm'))?.get('Fields'));
  if (fields instanceof PdfArray) prune(fields, '', 0);
  return removed.sort();
}

/**
 * The links on the pages that stay which lead to a page removed leave their page; any other mark's go-to action to
 * one is dropped. Answers how many links left.
 */
function removeLinks(gone: Gone): number {
  const { pdf } = gone;
  let removed = 0;
  for (const page of pdf.getPages()) {
    const list = resolve(pdf, page.dict.get('Annots'));
    if (!(list instanceof PdfArray)) continue;
    for (let at = list.length - 1; at >= 0; at -= 1) {
      const mark = dictOf(pdf, list.at(at));
      if (!mark) continue;
      const away = leadsAway(gone, mark.get('Dest')) || goesAway(gone, mark.get('A'));
      if (!away) continue;
      if (mark.getName('Subtype')?.value === 'Link') {
        const entry = list.at(at);
        if (entry instanceof PdfRef) gone.objects.add(keyOf(entry));
        list.remove(at);
        removed += 1;
      } else mark.delete('A');
    }
  }
  return removed;
}

/** The bookmarks that lead to a page removed keep their titles and go nowhere; answers how many. */
function emptyBookmarks(gone: Gone): number {
  const { pdf } = gone;
  const seen = new Set<PdfDict>();
  let emptied = 0;
  const walk = (item: PdfDict | null, depth: number): void => {
    for (
      let at = item;
      at && !seen.has(at) && depth < PDF_MAX_TREE_DEPTH;
      at = dictOf(pdf, at.get('Next'))
    ) {
      seen.add(at);
      const away = leadsAway(gone, at.get('Dest')) || goesAway(gone, at.get('A'));
      if (away) {
        at.delete('Dest');
        at.delete('A');
        emptied += 1;
      }
      walk(dictOf(pdf, at.get('First')), depth + 1);
    }
  };
  walk(dictOf(pdf, dictOf(pdf, pdf.getCatalog().get('Outlines'))?.get('First')), 0);
  return emptied;
}

/**
 * The bookmarks that lead to a page removed are left out, each with the bookmarks under it, unless one under it stays:
 * then it keeps its title and goes nowhere. Each level is linked again and its count made again, open or closed as it
 * was. Answers how many were left out.
 */
function leaveOutBookmarks(gone: Gone): number {
  const { pdf } = gone;
  const seen = new Set<PdfDict>();
  let left = 0;
  // Prunes the bookmarks under `parent`; answers how many are shown under it while it is open.
  const prune = (parent: PdfDict, depth: number): number => {
    const kept: { ref: PdfObject; dict: PdfDict; shown: number }[] = [];
    for (
      let ref = parent.get('First'), at = dictOf(pdf, ref);
      ref && at && !seen.has(at) && depth < PDF_MAX_TREE_DEPTH;
      ref = at.get('Next'), at = dictOf(pdf, ref)
    ) {
      seen.add(at);
      const shown = prune(at, depth + 1);
      const away = leadsAway(gone, at.get('Dest')) || goesAway(gone, at.get('A'));
      if (away && !at.has('First')) {
        left += 1;
        continue;
      }
      if (away) {
        at.delete('Dest');
        at.delete('A');
      }
      kept.push({ ref, dict: at, shown });
    }
    kept.forEach(({ dict }, at) => {
      const before = kept[at - 1];
      const after = kept[at + 1];
      if (before) dict.set('Prev', before.ref);
      else dict.delete('Prev');
      if (after) dict.set('Next', after.ref);
      else dict.delete('Next');
    });
    const shown = kept.reduce((sum, kid) => sum + 1 + kid.shown, 0);
    if (kept.length === 0) {
      parent.delete('First');
      parent.delete('Last');
      parent.delete('Count');
      return 0;
    }
    parent.set('First', kept[0]!.ref);
    parent.set('Last', kept.at(-1)!.ref);
    const closed = (parent.getNumber('Count')?.value ?? 0) < 0;
    parent.set('Count', PdfNumber.of(closed ? -shown : shown));
    return closed ? 0 : shown;
  };
  const root = dictOf(pdf, pdf.getCatalog().get('Outlines'));
  if (root) {
    prune(root, 0);
    // The outline's own count is never closed.
    if (root.has('Count'))
      root.set('Count', PdfNumber.of(Math.abs(root.getNumber('Count')!.value)));
  }
  return left;
}

/**
 * The structure on the pages removed leaves the tree: an element all of whose content lies on them, the marked
 * content and objects of theirs in an element that also lies elsewhere, and their entries in the parent tree.
 */
function removeStructure(gone: Gone, parents: ReadonlySet<number>): void {
  const { pdf } = gone;
  const root = dictOf(pdf, pdf.getCatalog().get('StructTreeRoot'));
  if (!root) return;
  const seen = new Set<PdfDict>();
  // Whether a kid lies on a page removed; an element's kids are pruned first, and it lies there once none is left.
  const lies = (kid: PdfObject, page: PdfObject | undefined, depth: number): boolean => {
    if (kid instanceof PdfNumber) return isGone(gone, page);
    const dict = dictOf(pdf, kid);
    if (!dict) return false;
    const own = dict.get('Pg') ?? page;
    const type = dict.getName('Type')?.value;
    if (type === 'MCR' || (type === undefined && dict.has('MCID'))) return isGone(gone, own);
    if (type === 'OBJR') return isGone(gone, own) || isGone(gone, dict.get('Obj'));
    if (seen.has(dict) || depth >= PDF_MAX_TREE_DEPTH) return false;
    seen.add(dict);
    return prune(dict, own, depth + 1);
  };
  // Prunes an element's kids; answers whether it held content and all of it lay on pages removed.
  const prune = (element: PdfDict, page: PdfObject | undefined, depth: number): boolean => {
    const kids = element.get('K');
    const list = resolve(pdf, kids);
    if (list instanceof PdfArray) {
      if (list.length === 0) return false;
      for (let at = list.length - 1; at >= 0; at -= 1)
        if (lies(list.at(at)!, page, depth)) list.remove(at);
      return list.length === 0;
    }
    if (kids === undefined) return false;
    if (!lies(kids, page, depth)) return false;
    element.delete('K');
    return true;
  };
  prune(root, undefined, 0);
  // The parent tree's entries of the pages and marks removed, by the keys they named.
  const tree = new Set<PdfDict>();
  const walk = (node: PdfDict | null, depth: number): void => {
    if (!node || tree.has(node) || depth >= PDF_MAX_TREE_DEPTH) return;
    tree.add(node);
    const nums = resolve(pdf, node.get('Nums'));
    if (nums instanceof PdfArray)
      for (let at = nums.length - 2; at >= 0; at -= 2) {
        const key = nums.at(at);
        if (!(key instanceof PdfNumber) || !parents.has(key.value)) continue;
        nums.remove(at + 1);
        nums.remove(at);
      }
    const kids = resolve(pdf, node.get('Kids'));
    if (kids instanceof PdfArray)
      for (const kid of kids.toArray()) walk(dictOf(pdf, kid), depth + 1);
  };
  walk(dictOf(pdf, root.get('ParentTree')), 0);
}

/** Every other reference still reached to what left is taken out of its dictionary or array; answers how many. */
function forgetReferences(gone: Gone): number {
  const { pdf } = gone;
  const seen = new Set<PdfObject>();
  let forgotten = 0;
  const visit = (value: PdfObject | undefined, depth: number): void => {
    const read = resolve(pdf, value);
    if (!read || seen.has(read) || depth >= PDF_MAX_TREE_DEPTH * 4) return;
    seen.add(read);
    if (read instanceof PdfArray) {
      for (let at = read.length - 1; at >= 0; at -= 1) {
        if (!isGone(gone, read.at(at))) continue;
        read.remove(at);
        forgotten += 1;
      }
      for (const item of read.toArray()) visit(item, depth + 1);
    } else if (read instanceof PdfDict) {
      for (const [key, item] of [...read]) {
        if (!isGone(gone, item)) continue;
        read.delete(key);
        forgotten += 1;
      }
      for (const [, item] of read) visit(item, depth + 1);
    }
  };
  visit(pdf.getCatalog(), 0);
  visit(pdf.context.info.trailer, 0);
  return forgotten;
}

/**
 * What becomes of a bookmark to a page removed: it goes nowhere (a delete), or is left out (an extract or a split,
 * organising-pages.md "Deleting, extracting and replacing").
 */
export type RemovedBookmarks = 'nowhere' | 'left-out';

/**
 * Removes the writer's pages at `indexes` from the file, and what only they reach. The pages that stay keep their
 * order. Nothing is removed where `indexes` names no page.
 */
export function removePages(
  pdf: PDF,
  indexes: readonly number[],
  bookmarksTo: RemovedBookmarks = 'nowhere',
): PagesRemoved {
  const all = pdf.getPages();
  const chosen = [...new Set(indexes)]
    .filter((at) => at >= 0 && at < all.length)
    .sort((a, b) => b - a);
  const gone: Gone = { pdf, pages: new Set(), objects: new Set(), names: new Set() };
  const parents = new Set<number>();
  for (const at of chosen) {
    const page = all[at]!;
    gone.pages.add(keyOf(page.ref));
    const parent = page.dict.getNumber('StructParents');
    if (parent) parents.add(parent.value);
    const list = resolve(pdf, page.dict.get('Annots'));
    for (const entry of list instanceof PdfArray ? list.toArray() : []) {
      if (entry instanceof PdfRef) gone.objects.add(keyOf(entry));
      const key = dictOf(pdf, entry)?.getNumber('StructParent');
      if (key) parents.add(key.value);
    }
  }
  for (const at of chosen) pdf.removePage(at);
  if (chosen.length === 0)
    return { count: 0, fields: [], links: 0, bookmarks: 0, places: 0, other: 0 };
  const places = removePlaces(gone);
  const fields = removeFields(gone);
  const links = removeLinks(gone);
  const bookmarks = bookmarksTo === 'nowhere' ? emptyBookmarks(gone) : leaveOutBookmarks(gone);
  removeStructure(gone, parents);
  const catalog = pdf.getCatalog();
  const opens = catalog.get('OpenAction');
  if (leadsAway(gone, opens) || goesAway(gone, opens)) catalog.delete('OpenAction');
  const other = forgetReferences(gone);
  return { count: chosen.length, fields, links, bookmarks, places, other };
}

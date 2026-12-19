// A PDF's outline as the writer holds it (docs/specs/035-pdf-documents/document-tools.md "Changing bookmarks"): each
// bookmark of the stored file named by its object number, walked as the reader walks it, so the outline the surface
// shows takes its ids by place; and the outline written anew as an addition where any bookmark was changed here.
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
import {
  Bookmarks,
  type BookmarkEntry,
  type BookmarkId,
  type BookmarkTo,
  type FileBookmark,
} from '../bookmarks';
import { PDF_MAX_TREE_DEPTH, PDF_NAME_MAX_CHARS, PDF_OUTLINE_MAX_ITEMS } from '../limits';
import type { PageName } from '../page-name';

/** A bookmark of the file as the writer walks it: its id, title, depth, and its object. */
export type BookmarkHeld = {
  readonly id: BookmarkId | null;
  readonly title: string;
  readonly depth: number;
  readonly ref: PdfRef | null;
};

/** What writing the outline did: how many bookmarks it holds, and how many it could not keep. */
export type BookmarksWritten = { readonly count: number; readonly lost: number };

const dictOf = (pdf: PDF, value: PdfObject | undefined): PdfDict | null => {
  const read = value instanceof PdfRef ? pdf.getObject(value) : value;
  return read instanceof PdfDict ? read : null;
};

/**
 * The file's bookmarks in reading order, as the reader walks them: each parent's first, then its own under it, then
 * its next; never one twice, nor past the depth limit or `most`.
 */
export function heldBookmarks(pdf: PDF, most = PDF_OUTLINE_MAX_ITEMS): BookmarkHeld[] {
  const held: BookmarkHeld[] = [];
  const seen = new Set<PdfDict>();
  const walk = (parent: PdfDict, depth: number): void => {
    if (depth >= PDF_MAX_TREE_DEPTH) return;
    let value = parent.get('First');
    for (let item = dictOf(pdf, value); item && !seen.has(item); item = dictOf(pdf, value)) {
      if (held.length >= most) return;
      seen.add(item);
      const title = item.get('Title');
      held.push({
        id: value instanceof PdfRef ? Bookmarks.ofObject(value.objectNumber) : null,
        title: title instanceof PdfString ? title.asString().slice(0, PDF_NAME_MAX_CHARS) : '',
        depth,
        ref: value instanceof PdfRef ? value : null,
      });
      walk(item, depth + 1);
      value = item.get('Next');
    }
  };
  const root = dictOf(pdf, pdf.getCatalog().get('Outlines'));
  if (root) walk(root, 0);
  return held;
}

/**
 * The reader's outline with the ids of the stored file's bookmarks, by place where the titles agree (document-tools.md
 * "Changing bookmarks"); the rest, as under pages inserted, have none.
 */
export function withBookmarkIds(
  items: readonly FileBookmark[],
  held: readonly BookmarkHeld[],
): { readonly items: FileBookmark[]; readonly unmatched: number } {
  let unmatched = 0;
  const named = items.map((item, at) => {
    const own = held[at];
    if (!own) return { ...item, id: null };
    if (own.title !== item.title || own.depth !== item.depth) {
      unmatched += 1;
      return { ...item, id: null };
    }
    return { ...item, id: own.id };
  });
  return { items: named, unmatched };
}

/** An explicit destination to `to` on `page`: its top and zoom where set. */
function destinationOf(page: PDFPage, { top, zoom }: BookmarkTo): PdfArray {
  const ref = page.ref;
  return PdfArray.of(
    ref ?? PdfNull.instance,
    PdfName.of('XYZ'),
    PdfNull.instance,
    top === null ? PdfNull.instance : PdfNumber.of(top),
    zoom === null ? PdfNull.instance : PdfNumber.of(zoom),
  );
}

/**
 * Writes the outline anew in the order the entries give it (document-tools.md "Changing bookmarks": In the file): a
 * bookmark of the file keeps its object, its action and every entry the outline does not order, its title and
 * destination as changed; one added is a new object; one deleted leaves it. Null where no bookmark was changed.
 */
export function writeBookmarks(
  pdf: PDF,
  entries: ReadonlyMap<BookmarkId, BookmarkEntry>,
  pages: ReadonlyMap<PageName, PDFPage>,
): BookmarksWritten | null {
  if (entries.size === 0) return null;
  const held = heldBookmarks(pdf);
  const refs = new Map(held.flatMap(({ id, ref }) => (id && ref ? [[id, ref] as const] : [])));
  const shown = Bookmarks.shown(
    held.map(({ id, title, depth }) => ({ id, title, depth, target: null })),
    entries,
  );
  const catalog = pdf.getCatalog();
  const rootRef = catalog.get('Outlines');
  const root = dictOf(pdf, rootRef) ?? PdfDict.of({ Type: PdfName.of('Outlines') });
  const rootAt = rootRef instanceof PdfRef ? rootRef : pdf.register(root);
  let lost = 0;
  // Each bookmark shown with its object; one under an inline bookmark the file wrote has none, and is lost.
  type Placed = { ref: PdfRef; dict: PdfDict; depth: number; children: Placed[] };
  const top: Placed[] = [];
  const stack: Placed[] = [];
  for (const bookmark of shown) {
    const id = bookmark.id;
    const ref = id ? refs.get(id) : undefined;
    let dict = ref ? dictOf(pdf, ref) : null;
    let at = ref ?? null;
    if (!dict && id && Bookmarks.isAdded(id)) {
      dict = new PdfDict();
      at = pdf.register(dict);
    }
    if (!dict || !at) {
      lost += 1;
      continue;
    }
    const entry = id ? entries.get(id) : undefined;
    dict.set('Title', PdfString.fromString(bookmark.title));
    if (entry?.to) {
      const page = pages.get(entry.to.page);
      dict.delete('A');
      if (page) dict.set('Dest', destinationOf(page, entry.to));
      else dict.delete('Dest');
    }
    const placed: Placed = { ref: at, dict, depth: bookmark.depth, children: [] };
    stack.length = Math.min(bookmark.depth, stack.length);
    const parent = stack[stack.length - 1];
    (parent ? parent.children : top).push(placed);
    stack.push(placed);
  }
  // The structure: each parent's first and last, each bookmark's neighbours, and the counts shown while open.
  const link = (list: readonly Placed[], parentRef: PdfRef, parent: PdfDict): number => {
    for (const key of ['First', 'Last']) parent.delete(key);
    let shownUnder = 0;
    list.forEach((placed, at) => {
      const { dict } = placed;
      dict.set('Parent', parentRef);
      const prev = list[at - 1];
      const next = list[at + 1];
      if (prev) dict.set('Prev', prev.ref);
      else dict.delete('Prev');
      if (next) dict.set('Next', next.ref);
      else dict.delete('Next');
      const below = link(placed.children, placed.ref, dict);
      const open = (dict.getNumber('Count')?.value ?? 0) > 0;
      if (placed.children.length === 0) dict.delete('Count');
      else dict.set('Count', PdfNumber.of(open ? below : -below));
      shownUnder += 1 + (open ? below : 0);
    });
    if (list.length > 0) {
      parent.set('First', list[0]!.ref);
      parent.set('Last', list[list.length - 1]!.ref);
    }
    return shownUnder;
  };
  const count = link(top, rootAt, root);
  if (top.length > 0) root.set('Count', PdfNumber.of(count));
  else root.delete('Count');
  catalog.set('Outlines', rootAt);
  catalog.dirty = true;
  return { count: shown.length - lost, lost };
}

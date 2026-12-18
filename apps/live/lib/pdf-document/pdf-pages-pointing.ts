// What leads to pages about to be deleted (docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and
// replacing"): the file's bookmarks, and the links on the pages that stay, the file's not deleted here and those added
// here, that lead to one of the pages or to a named place on one. Said before the delete, as they will go nowhere.
// Pure.
import {
  PdfLiveChanges,
  type NamedPlace,
  type PageName,
  type PagesPointedAt,
} from '@livedoc/pdf-documents';
import type * as Y from 'yjs';

export type PdfPagesPointing = { readonly bookmarks: number; readonly links: number };

/**
 * The bookmarks and links that lead to the pages named: the engine's reading of the file (`read`), less its links
 * deleted here, with the links added here that lead to them, a place's by the page it stands on (`places`).
 */
export function pdfPagesPointing(
  read: PagesPointedAt,
  doc: Y.Doc,
  deleting: readonly PageName[],
  places: readonly Pick<NamedPlace, 'id' | 'page'>[],
): PdfPagesPointing {
  const chosen = new Set(deleting);
  const removed = PdfLiveChanges.removed(doc);
  const fileLinks = read.links.filter(({ id }) => id === null || removed.get(id) !== 'link');
  const placePage = new Map(places.map((place) => [place.id, place.page]));
  const added = PdfLiveChanges.addedLinks(doc).filter(({ page, to }) => {
    if (chosen.has(page)) return false;
    if ('page' in to) return chosen.has(to.page);
    const at = 'place' in to ? placePage.get(to.place) : undefined;
    return at !== undefined && chosen.has(at);
  });
  return { bookmarks: read.bookmarks, links: fileLinks.length + added.length };
}

/** What the question says of them `(default)`: "3 bookmarks and 2 links point to these pages."; null where none. */
export function pdfPagesPointingSentence(
  { bookmarks, links }: PdfPagesPointing,
  pages: number,
): string | null {
  if (bookmarks + links === 0) return null;
  const counted = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
  const what = [
    ...(bookmarks > 0 ? [counted(bookmarks, 'bookmark')] : []),
    ...(links > 0 ? [counted(links, 'link')] : []),
  ].join(' and ');
  const verb = bookmarks + links === 1 ? 'points' : 'point';
  const where = pages === 1 ? 'this page' : 'these pages';
  const after = bookmarks + links === 1 ? 'It will go nowhere.' : 'They will go nowhere.';
  return `${what} ${verb} to ${where}. ${after}`;
}

// Pages inserted (docs/specs/035-pdf-documents/organising-pages.md "Moving and duplicating", "Inserting", "Together"):
// a duplicate of each page named, a blank page, or pages of another PDF, put at a gap of the live order, each under a
// fresh page name with its rank and where it came from, as one change and one undo step. A duplicate's own changes are copied to its name in
// the same change: its marks, the deletions of the file's marks and links on it, its edits and its turn; its field
// copies take the document's next copy number. A PDF holds at most `PDF_MAX_PAGES` pages.
import {
  PDF_MAX_PAGES,
  PageCopy,
  PageOrder,
  PageSource,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  pageCopyChanges,
  type PageInfo,
  type PageName,
  type PdfChange as Change,
} from '@livedoc/pdf-documents';
import type { BlobKey } from '@livedoc/document';
import type * as Y from 'yjs';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { PDF_LOCAL_ORIGIN, type PdfUndo } from './pdf-undo';

export type PdfPagesInserting = {
  readonly doc: Y.Doc;
  readonly undo: PdfUndo | null;
  /** The stored file's pages, in its own order. */
  readonly storedPages: readonly PageName[];
  /** The pages in the live order. */
  readonly pages: readonly Pick<PageInfo, 'name' | 'width' | 'height'>[];
  /** A fresh id, for a page's name and a mark copied. */
  readonly freshId?: () => string;
};

/** What an insert came to: how many pages, the first's name and where it stands, by index; or why it was refused. */
export type PdfPagesInserted =
  | { readonly ok: true; readonly count: number; readonly name: PageName; readonly first: number }
  | { readonly ok: false; readonly refusal: string };

const fresh = () => crypto.randomUUID();

/** Puts `entries` at the gap `to` as one step made at `place`, logged as `op`; null where none is put. */
function insert(
  { doc, undo, storedPages, pages, freshId = fresh }: PdfPagesInserting,
  to: number,
  place: PageName,
  op: 'duplicate' | 'insert',
  entries: readonly { readonly from: PageSource; readonly copy?: number }[],
  copied: (target: PageName, at: number) => readonly Change[] = () => [],
): PdfPagesInserted | null {
  if (entries.length === 0) return null;
  if (pages.length + entries.length > PDF_MAX_PAGES) {
    debugLog('[pdf] pages-refused reason=too-many');
    return { ok: false, refusal: 'too-many' };
  }
  const places = PdfLiveChanges.pagePlaces(doc);
  const turns = PdfLiveChanges.pageTurns(doc);
  const boxes = PdfLiveChanges.pageBoxes(doc);
  const contents = PdfLiveChanges.pageContents(doc);
  const gap = Math.min(Math.max(Math.trunc(to), 0), pages.length);
  const { ranks, moved } = PageOrder.insertRanks(
    PageOrder.ranked(storedPages, places),
    entries.length,
    gap,
  );
  const names = entries.map((): PageName => `n:${freshId()}`);
  const changes: Change[] = entries.flatMap(({ from, copy }, at) => {
    const rotation = 'page' in from ? turns.get(from.page) : undefined;
    const boxed = 'page' in from ? boxes.get(from.page) : undefined;
    // organising-pages.md "Deleting, extracting and replacing": a duplicate of a replaced page takes its content.
    const content = 'page' in from ? contents.get(from.page) : undefined;
    return [
      PdfChange.insertPage(names[at]!, {
        rank: ranks[at]!,
        from,
        ...(copy !== undefined ? { copy } : {}),
        ...(rotation !== undefined ? { rotation } : {}),
        ...(boxed ? { boxes: boxed } : {}),
        ...(content ? { content } : {}),
      }),
      ...copied(names[at]!, at),
    ];
  });
  for (const [page, rank] of moved) {
    const change = PdfChange.movePage(page, PdfLiveChanges.pageEntry(doc, page), rank);
    if (change) changes.push(change);
  }
  const apply = () => PdfChangeset.apply(doc, changes, PDF_LOCAL_ORIGIN);
  const result = undo ? undo.step({ page: place }, apply) : apply();
  if (!result.ok) {
    debugLog(`[pdf] pages-refused reason=${result.refusal}`);
    return { ok: false, refusal: result.refusal };
  }
  debugLog(`[pdf] pages op=${op} count=${entries.length}`);
  return { ok: true, count: entries.length, name: names[0]!, first: gap };
}

/**
 * Duplicates the pages named that are shown, in their order, to the gap `to` of the live order (0 before the first
 * page), as one step; `fileNames` names the file's own marks and links on each, as the file shown has them.
 */
export function duplicatePdfPages(
  inserting: PdfPagesInserting,
  duplicating: readonly PageName[],
  to: number,
  fileNames: ReadonlyMap<PageName, readonly string[]>,
): PdfPagesInserted | null {
  const named = new Set(duplicating);
  const picked = inserting.pages.filter(({ name }) => named.has(name));
  if (picked.length === 0) return null;
  const copy = PageCopy.nextCopy(PdfLiveChanges.pagePlaces(inserting.doc));
  const inserted = insert(
    inserting,
    to,
    picked[0]!.name,
    'duplicate',
    picked.map(({ name }) => ({ from: { page: name }, copy })),
    (target, at) =>
      pageCopyChanges({
        doc: inserting.doc,
        source: picked[at]!.name,
        target,
        fileNames: fileNames.get(picked[at]!.name) ?? [],
        freshId: inserting.freshId ?? fresh,
      }),
  );
  if (inserted?.ok) track('Pdf', 'Changed', 'Pages.Duplicated');
  return inserted;
}

/** Where a blank page goes, beside the page in view or at an end. */
export type BlankPagePlace = 'after' | 'before' | 'start' | 'end';

/**
 * Inserts a blank page at `where` beside the page at `index` in the live order, as one step: of the size of the page
 * before it as shown, or of the first page's at the start (organising-pages.md "Inserting").
 */
export function insertBlankPdfPage(
  inserting: PdfPagesInserting,
  index: number,
  where: BlankPagePlace,
): PdfPagesInserted | null {
  const { pages } = inserting;
  const here = pages[index];
  if (!here) return null;
  const gap = { after: index + 1, before: index, start: 0, end: pages.length }[where];
  const like = pages[gap - 1] ?? pages[0]!;
  const inserted = insert(inserting, gap, here.name, 'insert', [
    { from: PageSource.blank(like.width, like.height) },
  ]);
  if (inserted?.ok) track('Pdf', 'Added', 'Pages.Blank');
  return inserted;
}

/**
 * Inserts the pages at `indexes` of the PDF kept as `file`, in that order, at `where` beside the page at `index` in the
 * live order, as one step; all of them take the document's next copy number (organising-pages.md "Inserting").
 */
export function insertPdfFilePages(
  inserting: PdfPagesInserting,
  index: number,
  where: BlankPagePlace,
  file: BlobKey,
  indexes: readonly number[],
  // Where the PDF came from, for telemetry: a file of the computer, or a LiveDoc document written as PDF.
  source: 'Pdf' | 'LiveDoc' = 'Pdf',
): PdfPagesInserted | null {
  const { pages } = inserting;
  const here = pages[index];
  if (!here) return null;
  const gap = { after: index + 1, before: index, start: 0, end: pages.length }[where];
  const copy = PageCopy.nextCopy(PdfLiveChanges.pagePlaces(inserting.doc));
  const inserted = insert(
    inserting,
    gap,
    here.name,
    'insert',
    indexes.map((at) => ({ from: { file, index: at }, copy })),
  );
  if (inserted?.ok && source === 'LiveDoc') track('Pdf', 'Added', 'Pages.LiveDoc');
  else if (inserted?.ok) track('Pdf', 'Added', 'Pages.Pdf');
  return inserted;
}

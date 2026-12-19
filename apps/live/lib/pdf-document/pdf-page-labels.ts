// Page labels on a PDF's surface (docs/specs/035-pdf-documents/organising-pages.md "Page labels"): the file's own
// ranges, held on the live document once read; the labels shown in the live order; the ranges a page operation passes
// on in the same step as it moves or deletes their first pages; and Page labels' Apply, one change and one undo step.
import {
  PageLabels,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  type PageLabelEntry,
  type PageLabelPlace,
  type PageLabelRange,
  type PageLabelStarts,
  type PageName,
  type PdfChange as Change,
} from '@livedoc/pdf-documents';
import type * as Y from 'yjs';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { PDF_LOCAL_ORIGIN, type PdfUndo } from './pdf-undo';

const held = new WeakMap<Y.Doc, PageLabelStarts>();

/** The file's own ranges by the stored page each starts at, held on a live document once they are read. */
export const PdfFileLabels = {
  /** Holds the file's ranges, `places` as the engine read them in the stored file's pages, `stored`. */
  hold: (doc: Y.Doc, stored: readonly PageName[], places: readonly PageLabelPlace[]): void => {
    held.set(doc, PageLabels.fileStarts(stored, places));
  },
  /** The file's ranges; null until they are read. */
  held: (doc: Y.Doc): PageLabelStarts | null => held.get(doc) ?? null,
} as const;

/** The labels of the pages in `order` as the ranges stand; null until the file's own ranges are read. */
export function pdfLabelsShown(doc: Y.Doc, order: readonly PageName[]): (string | null)[] | null {
  const file = PdfFileLabels.held(doc);
  return file
    ? PageLabels.labels(order, PageLabels.starts(file, PdfLiveChanges.pageLabels(doc)))
    : null;
}

/** The changes that make the ranges `wanted`, over the file's ranges `file` and the entries `entries`. */
function entriesFor(
  doc: Y.Doc,
  file: PageLabelStarts,
  entries: ReadonlyMap<PageName, PageLabelEntry>,
  wanted: PageLabelStarts,
): Change[] {
  return [...PageLabels.entryChanges(file, entries, wanted)].flatMap(([name, entry]) => {
    const change = PdfChange.labelPage(name, PdfLiveChanges.pageEntry(doc, name), entry);
    return change ? [change] : [];
  });
}

/**
 * Passes on the ranges whose first pages a page operation, `op`, just moved or deleted (`operated`), `before` the
 * order it was made on and `after` the order now: made within the operation's step, so an undo takes both back. Until
 * the file's own ranges are read, only those set here are passed on.
 */
export function passPdfLabelsOn(
  doc: Y.Doc,
  before: readonly PageName[],
  after: readonly PageName[],
  operated: readonly PageName[],
  op: string,
): void {
  const file = PdfFileLabels.held(doc);
  if (!file) debugLog(`[pdf] page-labels-unread op=${op}`);
  // Unread, the file's ranges are left as the entries say of them.
  const entries = new Map(
    [...PdfLiveChanges.pageLabels(doc)].filter(([, entry]) => file || entry !== false),
  );
  const starts = PageLabels.starts(file ?? new Map(), entries);
  const wanted = PageLabels.passedOn(before, after, starts, new Set(operated));
  const changes = entriesFor(doc, file ?? new Map(), entries, wanted);
  if (changes.length === 0) return;
  const result = PdfChangeset.apply(doc, changes, PDF_LOCAL_ORIGIN);
  debugLog(
    result.ok
      ? `[pdf] page-labels-passed count=${changes.length}`
      : `[pdf] pages-refused reason=${result.refusal}`,
  );
}

/** What Page labels applies: the pages by their indexes in the live order, and the range they take. */
export type PdfLabelsApplied = {
  readonly first: number;
  readonly last: number;
  readonly range: PageLabelRange;
};

/**
 * Page labels' Apply (organising-pages.md "Page labels"), as one step made at the first page: answers how many pages
 * took the range, 0 where nothing changed; null where it was refused, or the file's own ranges are not read yet.
 */
export function applyPdfPageLabels(
  { doc, undo, pages }: { doc: Y.Doc; undo: PdfUndo | null; pages: readonly PageName[] },
  { first, last, range }: PdfLabelsApplied,
): number | null {
  const file = PdfFileLabels.held(doc);
  if (!file) {
    debugLog('[pdf] page-labels-unread op=label');
    return null;
  }
  const entries = PdfLiveChanges.pageLabels(doc);
  const starts = PageLabels.starts(file, entries);
  const wanted = PageLabels.applied(pages, starts, first, last, range);
  const changes = entriesFor(doc, file, entries, wanted);
  const count = last - first + 1;
  if (changes.length === 0) return 0;
  const apply = () => PdfChangeset.apply(doc, changes, PDF_LOCAL_ORIGIN);
  const result = undo ? undo.step({ page: pages[first]! }, apply) : apply();
  if (!result.ok) {
    debugLog(`[pdf] pages-refused reason=${result.refusal}`);
    return null;
  }
  debugLog(`[pdf] pages op=label count=${count}`);
  track('Pdf', 'Changed', 'Pages.Labelled');
  return count;
}

/**
 * The pages given the labels `labels`, by place: the same pages, the same list where none changes; as they are where
 * `labels` is null, the file's own ranges not read yet.
 */
export function relabelled<Page extends { readonly label: string | null }>(
  pages: readonly Page[],
  labels: readonly (string | null)[] | null,
): readonly Page[] {
  if (!labels || pages.every(({ label }, at) => label === (labels[at] ?? null))) return pages;
  return pages.map((page, at) =>
    page.label === (labels[at] ?? null) ? page : { ...page, label: labels[at] ?? null },
  );
}

// Pages deleted (docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and replacing", "Together"):
// each page named marked deleted in its entry, with who deleted it, as one change and one undo step made at the first
// page deleted. What is on a page stays keyed by its name, so an undo brings it back whole. A PDF keeps at least one
// page: deleting every page shown is refused. A page label range whose first page goes passes to the page after it.
import {
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  type PageInfo,
  type PageName,
  type PdfChange as Change,
} from '@livedoc/pdf-documents';
import type * as Y from 'yjs';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { passPdfLabelsOn } from './pdf-page-labels';
import { PDF_LOCAL_ORIGIN, type PdfUndo } from './pdf-undo';

export type PdfPagesDeleting = {
  readonly doc: Y.Doc;
  readonly undo: PdfUndo | null;
  /** The pages in the live order. */
  readonly pages: readonly Pick<PageInfo, 'name'>[];
};

/**
 * What a delete came to: how many pages, where the first stood, by index, and the page the view goes to, the one that
 * followed the first page deleted or the last that stays; or why it was refused. Null where nothing was deleted.
 */
export type PdfPagesDeleted =
  | {
      readonly ok: true;
      readonly count: number;
      readonly first: number;
      readonly next: PageName;
    }
  | { readonly ok: false; readonly refusal: string }
  | null;

/** Deletes the pages named that are shown, as one step, `by` the display name of who deletes them. */
export function deletePdfPages(
  { doc, undo, pages }: PdfPagesDeleting,
  deleting: readonly PageName[],
  by: string,
): PdfPagesDeleted {
  const named = new Set(deleting);
  const picked = pages.filter(({ name }) => named.has(name));
  if (picked.length === 0) return null;
  if (picked.length === pages.length) {
    debugLog('[pdf] pages-refused reason=last-page');
    return { ok: false, refusal: 'last-page' };
  }
  // A page shown is never deleted already: each names a change.
  const changes = picked.flatMap(({ name }): Change[] => {
    const change = PdfChange.deletePage(name, PdfLiveChanges.pageEntry(doc, name), by);
    return change ? [change] : [];
  });
  const before = pages.map(({ name }) => name);
  const apply = () => {
    const made = PdfChangeset.apply(doc, changes, PDF_LOCAL_ORIGIN);
    const after = before.filter((name) => !named.has(name));
    if (made.ok) passPdfLabelsOn(doc, before, after, [...named], 'delete');
    return made;
  };
  const result = undo ? undo.step({ page: picked[0]!.name }, apply) : apply();
  if (!result.ok) {
    debugLog(`[pdf] pages-refused reason=${result.refusal}`);
    return { ok: false, refusal: result.refusal };
  }
  debugLog(`[pdf] pages op=delete count=${picked.length}`);
  track('Pdf', 'Deleted', 'Pages');
  const first = pages.findIndex(({ name }) => named.has(name));
  const staying = pages.filter(({ name }) => !named.has(name));
  // The pages before the first deleted all stay: the one now at its place followed it.
  const next = staying[Math.min(first, staying.length - 1)]!.name;
  return { ok: true, count: picked.length, first, next };
}

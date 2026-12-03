'use client';

// The comments panel's menu for a PDF (docs/specs/035-pdf-documents/comments.md "The comments panel": Resolve all,
// Delete all, Export comments, Print with comments, Download a summary; "Share roles", "Summary", "Export comments"):
// what this person may do to the threads the panel lists. Resolve all for anyone who may comment, where a listed
// thread is open and LiveDoc's; Delete all an Editor's, where a listed thread holds a comment of LiveDoc's. A thread
// only the file holds is the file's, and each leaves it as the file has it. Never an undo step. Print with comments
// and the summary's downloads are a copy out, every level's where the document's sharing lets them copy out; Export
// comments is a copy out too, for anyone who may comment; Import comments an Editor's.
import { useCallback } from 'react';
import type * as Y from 'yjs';
import { PdfThreads } from '@livedoc/pdf-documents';
import type { OfficeCommentsMenuItem } from '@/components/office/review/OfficeCommentsMenu';
import type { ReviewThreadRow } from '@/lib/office/review/comment-filters';
import type { OfficeCommenter } from '@/lib/office/review/office-commenter';
import { track } from '@/lib/telemetry';
import { debugLog } from '@/lib/debug-log';
import { PDF_THREADS_ORIGIN } from './pdf-comment';
import { stateGiven } from './pdf-thread-state';

export const RESOLVE_ALL = 'resolve-all';
export const DELETE_ALL = 'delete-all';
export const PRINT_WITH_COMMENTS = 'print-with-comments';
export const DOWNLOAD_SUMMARY_PDF_ITEM = 'download-summary-pdf';
export const DOWNLOAD_SUMMARY_TEXT_ITEM = 'download-summary-text';
export const IMPORT_COMMENTS = 'import-comments';
export const EXPORT_COMMENTS_XFDF = 'export-comments-xfdf';
export const EXPORT_COMMENTS_FDF = 'export-comments-fdf';

/**
 * What the summary's items need: whether this person may copy out, whether the PDF may be printed, and whether it holds
 * a thread to print.
 */
export type PdfSummaryOffer = {
  readonly copyOut: boolean;
  readonly printable: boolean;
  readonly threads: boolean;
};

/** What Delete all asks first (comments.md "The comments panel", (default) copy). */
export const deleteAllCopy = (count: number) => ({
  title: count === 1 ? 'Delete 1 comment thread?' : `Delete ${count} comment threads?`,
  message: `${count === 1 ? 'It and its replies are' : 'They and their replies are'} deleted for everyone. Comments from the file stay.`,
});

export function usePdfCommentActions(
  doc: Y.Doc | null,
  commenter: OfficeCommenter | null,
  summary: PdfSummaryOffer | null = null,
  /** Import comments can be offered: the surface reads a chosen file. */
  importable = false,
) {
  /** The listed threads LiveDoc holds a part of: the ones Resolve all and Delete all can change. */
  const livedocs = useCallback(
    (listed: readonly ReviewThreadRow[]) =>
      doc ? listed.filter((row) => PdfThreads.one(doc, row.id) !== null) : [],
    [doc],
  );

  const itemsFor = useCallback(
    (listed: readonly ReviewThreadRow[], exported = listed.length): OfficeCommentsMenuItem[] => {
      const none = !listed.some((row) => !row.bare);
      const summaries: OfficeCommentsMenuItem[] = summary?.copyOut
        ? [
            {
              id: PRINT_WITH_COMMENTS,
              label: 'Print with comments',
              disabled: !summary.printable || !summary.threads,
            },
            { id: DOWNLOAD_SUMMARY_PDF_ITEM, label: 'Download a summary as PDF', disabled: none },
            { id: DOWNLOAD_SUMMARY_TEXT_ITEM, label: 'Download a summary as text', disabled: none },
          ]
        : [];
      if (!commenter) return summaries;
      const ours = livedocs(listed);
      const open = ours.some((row) => !PdfThreads.one(doc!, row.id)!.resolved);
      const exports: OfficeCommentsMenuItem[] = summary?.copyOut
        ? [
            {
              id: EXPORT_COMMENTS_XFDF,
              label: 'Export comments as XFDF',
              disabled: exported === 0,
            },
            {
              id: EXPORT_COMMENTS_FDF,
              label: 'Export comments as FDF',
              disabled: exported === 0,
            },
          ]
        : [];
      return [
        { id: RESOLVE_ALL, label: 'Resolve all', disabled: !open },
        ...(commenter.mayDeleteAny
          ? [{ id: DELETE_ALL, label: 'Delete all', disabled: ours.length === 0 }]
          : []),
        ...(commenter.mayDeleteAny && importable
          ? [{ id: IMPORT_COMMENTS, label: 'Import comments…' }]
          : []),
        ...exports,
        ...summaries,
      ];
    },
    [doc, commenter, livedocs, summary, importable],
  );

  const resolveAll = useCallback(
    (listed: readonly ReviewThreadRow[]) => {
      if (!doc || !commenter) return;
      const count = PdfThreads.resolveAll(
        doc,
        listed.map((row) => row.id),
        () => stateGiven(commenter, 'Completed'),
        PDF_THREADS_ORIGIN,
      );
      if (count > 0) track('Comment', 'Resolved', 'PdfAll');
      debugLog(`[pdf] threads-resolved-all count=${count}`);
    },
    [doc, commenter],
  );

  const deleteAll = useCallback(
    (listed: readonly ReviewThreadRow[]) => {
      if (!doc || !commenter?.mayDeleteAny) return;
      const count = PdfThreads.removeAll(
        doc,
        listed.map((row) => row.id),
        PDF_THREADS_ORIGIN,
      );
      if (count > 0) track('Comment', 'Deleted', 'PdfAll');
      debugLog(`[pdf] threads-deleted-all count=${count}`);
    },
    [doc, commenter],
  );

  return { itemsFor, livedocs, resolveAll, deleteAll };
}

'use client';

// The comments panel's menu for a PDF (docs/specs/035-pdf-documents/comments.md "The comments panel": Resolve all,
// Delete all; "Share roles"): what this person may do to the threads the panel lists. Resolve all for anyone who may
// comment, where a listed thread is open and LiveDoc's; Delete all an Editor's, where a listed thread holds a comment
// of LiveDoc's. A thread only the file holds is the file's, and each leaves it as the file has it. Never an undo step.
import { useCallback } from 'react';
import type * as Y from 'yjs';
import { PdfThreads } from '@livedoc/pdf-documents';
import type { OfficeCommentsMenuItem } from '@/components/office/review/OfficeCommentsMenu';
import type { ReviewThreadRow } from '@/lib/office/review/comment-filters';
import type { OfficeCommenter } from '@/lib/office/review/office-commenter';
import { track } from '@/lib/telemetry';
import { debugLog } from '@/lib/debug-log';
import { PDF_THREADS_ORIGIN } from './pdf-comment';

export const RESOLVE_ALL = 'resolve-all';
export const DELETE_ALL = 'delete-all';

/** What Delete all asks first (comments.md "The comments panel", (default) copy). */
export const deleteAllCopy = (count: number) => ({
  title: count === 1 ? 'Delete 1 comment thread?' : `Delete ${count} comment threads?`,
  message: `${count === 1 ? 'It and its replies are' : 'They and their replies are'} deleted for everyone. Comments from the file stay.`,
});

export function usePdfCommentActions(doc: Y.Doc | null, commenter: OfficeCommenter | null) {
  /** The listed threads LiveDoc holds a part of: the ones Resolve all and Delete all can change. */
  const livedocs = useCallback(
    (listed: readonly ReviewThreadRow[]) =>
      doc ? listed.filter((row) => PdfThreads.one(doc, row.id) !== null) : [],
    [doc],
  );

  const itemsFor = useCallback(
    (listed: readonly ReviewThreadRow[]): OfficeCommentsMenuItem[] => {
      if (!commenter) return [];
      const ours = livedocs(listed);
      const open = ours.some((row) => !PdfThreads.one(doc!, row.id)!.resolved);
      return [
        { id: RESOLVE_ALL, label: 'Resolve all', disabled: !open },
        ...(commenter.mayDeleteAny
          ? [{ id: DELETE_ALL, label: 'Delete all', disabled: ours.length === 0 }]
          : []),
      ];
    },
    [doc, commenter, livedocs],
  );

  const resolveAll = useCallback(
    (listed: readonly ReviewThreadRow[]) => {
      if (!doc || !commenter) return;
      const count = PdfThreads.resolveAll(
        doc,
        listed.map((row) => row.id),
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

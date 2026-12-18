'use client';

// Someone else deleting the page shown (docs/specs/035-pdf-documents/organising-pages.md "Together", "Errors"): the
// view moves to the next page (usePdfPageFollow.ts) and this says who deleted it, by the name its entry holds.
import { useCallback, useMemo } from 'react';
import { PdfLiveChanges, type PageName } from '@livedoc/pdf-documents';
import type * as Y from 'yjs';
import { useToast } from '@/hooks/ui/useToast';
import { debugLog } from '@/lib/debug-log';

/** What is said `(default)`: who deleted the page, or that it was, where its entry names nobody. */
export const pdfDeletedHereCopy = (by: string | undefined): string =>
  by ? `${by} deleted this page.` : 'This page was deleted.';

export type PdfDeletedHere = {
  /** Whether a page stands deleted in the live changes. */
  readonly deleted: (name: PageName) => boolean;
  /** Says the page shown was deleted, and by whom. */
  readonly onGone: (name: PageName) => void;
};

export function usePdfDeletedHere(doc: Y.Doc | null): PdfDeletedHere {
  const toast = useToast();
  const deleted = useCallback(
    (name: PageName) => doc !== null && PdfLiveChanges.pagePlaces(doc).get(name)?.deleted === true,
    [doc],
  );
  const onGone = useCallback(
    (name: PageName) => {
      if (!doc) return;
      debugLog('[pdf] page-deleted-here');
      toast.info(pdfDeletedHereCopy(PdfLiveChanges.pagePlaces(doc).get(name)?.deletedBy));
    },
    [doc, toast],
  );
  return useMemo(() => ({ deleted, onGone }), [deleted, onGone]);
}

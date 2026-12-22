'use client';

// "Replacing the stored file" (docs/specs/035-pdf-documents/live-editing-and-storage.md): while a file is open, an
// Editor's idle surface replaces its stored file for the budget (pdf-budget-replacement.ts): through its room, or in
// This Browser through this browser's own store (pdf-local-stored-room.ts), as flattening there does.
import { useEffect } from 'react';
import type * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import type { PdfEngine, PdfStoredRoom } from '@livedoc/pdf-documents';
import type { ReadPicture } from './download-pdf';
import { watchPdfBudget } from './pdf-budget-replacement';

/** A ref to this session's level, as the surface keeps it. */
type Live = { readonly current: { readonly level: string } };

/** The open file as the watch reads it. */
type Open = {
  readonly binding: { readonly doc: Y.Doc; readonly isSaved: () => boolean };
  readonly storedFile: BlobKey;
  readonly pages: readonly unknown[];
  readonly engine: Pick<PdfEngine, 'bake'>;
};

/** Watches the open file through its room, or this browser's own store; `live` holds this session's level as it is now, read at each replacement. */
export function usePdfBudgetWatch(
  ready: Open | null,
  room: PdfStoredRoom | null,
  { tabId, readPicture, live }: { tabId: string; readPicture: ReadPicture; live: Live },
): void {
  useEffect(() => {
    if (!ready || !room) return undefined;
    const watch = watchPdfBudget({
      ...room,
      tabId,
      doc: ready.binding.doc,
      storedFile: ready.storedFile,
      pages: ready.pages.length,
      engine: ready.engine,
      readPicture,
      canReplace: () => live.current.level === 'edit',
      isSaved: ready.binding.isSaved,
    });
    return watch.stop;
  }, [ready, room, readPicture, tabId, live]);
}

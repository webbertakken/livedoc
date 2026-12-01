'use client';

// Import comments on a PDF's surface (docs/specs/035-pdf-documents/comments.md "Import comments", "Errors"): an
// Editor's XFDF or FDF file, read in this browser by the engine onto the open PDF's pages, its marks and threads put
// into the live changes as one change for everyone, never a step of anyone's undo. It says how it went.
import { useCallback } from 'react';
import type * as Y from 'yjs';
import {
  ImportedComments,
  PDF_IMPORT_COMMENTS_MAX_BYTES,
  type CommentsFileFormat,
  type CommentsImportRefusal,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { useToast } from '@/hooks/ui/useToast';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { PDF_THREADS_ORIGIN } from './pdf-comment';

/** What a file holding nothing LiveDoc can read says (comments.md "Errors"). */
export const NO_COMMENTS_COPY = 'That file holds no comments LiveDoc can read.';
/** What a file past the cap says (comments.md "Import comments", default). */
export const TOO_LARGE_COPY =
  'That file is too large: comments files of up to 8 MB can be imported.';
/** What a file whose every comment is here already says (comments.md "Import comments", default). */
export const ALREADY_HERE_COPY = 'Those comments are here already.';

/** How an import went: how many comments it added, and how many were for pages this PDF lacks. */
export function importedCopy(count: number, skippedPages: number): string {
  const imported = `${count} ${count === 1 ? 'comment' : 'comments'} imported.`;
  if (skippedPages === 0) return imported;
  const were =
    skippedPages === 1
      ? "1 was for a page this PDF doesn't have."
      : `${skippedPages} were for pages this PDF doesn't have.`;
  return `${imported} ${were}`;
}

/** The file's format by what it begins with: FDF's `%FDF-` header, else XFDF. */
export async function formatOf(file: Blob): Promise<CommentsFileFormat> {
  const head = new TextDecoder().decode(await file.slice(0, 1024).arrayBuffer());
  return head.trimStart().startsWith('%FDF-') ? 'fdf' : 'xfdf';
}

const REFUSED_COPY: Readonly<Record<CommentsImportRefusal, string>> = {
  format: NO_COMMENTS_COPY,
  empty: NO_COMMENTS_COPY,
  size: TOO_LARGE_COPY,
};

export function usePdfCommentsImport({
  engine,
  doc,
}: {
  engine: Pick<PdfEngine, 'importComments'> | null;
  doc: Y.Doc | null;
}) {
  const toast = useToast();
  return useCallback(
    async (file: File) => {
      if (!engine || !doc) return;
      const refuse = (reason: CommentsImportRefusal) => {
        debugLog(`[pdf] comments-import-refused reason=${reason}`);
        toast.error(REFUSED_COPY[reason]);
      };
      if (file.size > PDF_IMPORT_COMMENTS_MAX_BYTES) return refuse('size');
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const imported = await engine.importComments(bytes, await formatOf(file));
        if (!imported.ok) return refuse(imported.refusal);
        const nothing = imported.marks.length === 0 && imported.already === 0;
        if (nothing && imported.skippedPages === 0) return refuse('empty');
        const applied = ImportedComments.apply(doc, imported, PDF_THREADS_ORIGIN);
        const skipped =
          imported.skippedPages +
          imported.skipped +
          imported.already +
          applied.already +
          applied.refused;
        debugLog(`[pdf] comments-imported count=${applied.count} skipped=${skipped}`);
        if (applied.count === 0 && imported.skippedPages === 0)
          return toast.info(ALREADY_HERE_COPY);
        if (applied.count > 0) track('Pdf', 'Imported', 'Comments');
        toast.success(importedCopy(applied.count, imported.skippedPages));
      } catch (error) {
        debugLog('[pdf] comments-import-refused reason=format', String(error));
        toast.error(NO_COMMENTS_COPY);
      }
    },
    [engine, doc, toast],
  );
}

'use client';

// Export comments on a PDF's surface (docs/specs/035-pdf-documents/comments.md "Export comments"): the threads the
// comments panel lists, and the marks it lists without words, written as XFDF or FDF from a bake of the open PDF, made
// in this browser and downloaded under the document's name. One that cannot be made says so and downloads nothing.
import { useCallback } from 'react';
import type * as Y from 'yjs';
import { downloadFileName } from '@livedoc/office-packages';
import {
  COMMENTS_FILE_TYPES,
  type CommentsFileFormat,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import type { ReviewThreadRow } from '@/lib/office/review/comment-filters';
import { debugLog } from '@/lib/debug-log';
import { downloadBlob } from '@/lib/download-blob';
import { track } from '@/lib/telemetry';
import { bakeForDownload, type ReadPicture } from './download-pdf';
import { UNTITLED_PDF } from './open-pdf-file';

/** What an export that cannot be made says (comments.md "Errors"). */
export const EXPORT_FAILED_COPY = "The comments couldn't be exported.";

/** The open PDF, as an export reads it. */
export type PdfCommentsExportSource = {
  readonly engine: Pick<PdfEngine, 'bake' | 'exportComments'>;
  readonly doc: Y.Doc;
  readonly readStored: () => Promise<Uint8Array<ArrayBuffer>>;
  readonly readPicture: ReadPicture;
};

/** Writes the listed rows' marks and threads as a comments file and downloads it; false where it cannot be made. */
export async function exportPdfComments(
  listed: readonly ReviewThreadRow[],
  format: CommentsFileFormat,
  source: PdfCommentsExportSource,
  documentName: string,
): Promise<boolean> {
  try {
    const baked = await bakeForDownload({ ...source, documentName });
    if (!baked.ok) {
      debugLog('[pdf] comments-export-failed', `bake refused: ${baked.refusal}`);
      return false;
    }
    const marks = listed.map((row) => row.id);
    const exported = await source.engine.exportComments(baked.bytes, format, marks, baked.fileName);
    if (!exported) {
      debugLog('[pdf] comments-export-failed', 'unreadable');
      return false;
    }
    const type = COMMENTS_FILE_TYPES[format];
    downloadBlob(
      new Blob([exported.bytes], { type }),
      downloadFileName(documentName, format, UNTITLED_PDF),
    );
    debugLog(`[pdf] comments-exported as=${format} count=${exported.count}`);
    track('Pdf', 'Exported', 'Comments');
    return true;
  } catch (error) {
    debugLog('[pdf] comments-export-failed', String(error));
    return false;
  }
}

export function usePdfCommentsExport({
  source,
  documentName,
  onProblem,
}: {
  source: PdfCommentsExportSource | null;
  documentName: string;
  onProblem: (problem: string | null) => void;
}) {
  return useCallback(
    async (listed: readonly ReviewThreadRow[], format: CommentsFileFormat) => {
      if (!source) return;
      onProblem(null);
      if (!(await exportPdfComments(listed, format, source, documentName)))
        onProblem(EXPORT_FAILED_COPY);
    },
    [source, documentName, onProblem],
  );
}

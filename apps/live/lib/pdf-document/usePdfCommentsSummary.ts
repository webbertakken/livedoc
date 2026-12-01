'use client';

// The comments summary on a PDF's surface (docs/specs/035-pdf-documents/comments.md "Summary", files-print-and-sync.md
// "Downloading", "Printing"): File > Download > Comments summary writes every thread, the panel's menu the threads it
// lists, as `.txt` or as a PDF, made in this browser from the threads it holds; a print with comments takes the
// summary of the threads on the pages printed. The PDF writer is loaded only once a summary is asked for as a PDF.
import { useCallback, useMemo } from 'react';
import { CommentsSummary, type Mark, type PageInfo } from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import type { ReviewThreadRow } from '@/lib/office/review/comment-filters';
import { debugLog } from '@/lib/debug-log';
import { downloadBlob } from '@/lib/download-blob';
import { track } from '@/lib/telemetry';
import { DOWNLOAD_SUMMARY_PDF, DOWNLOAD_SUMMARY_TEXT } from './pdf-menus';
import {
  pdfCommentsSummary,
  SUMMARY_FAILED_COPY,
  summaryFileName,
  summaryRowsOn,
  summaryTime,
} from './pdf-comments-summary';

/** A summary's format: a PDF, or `.txt`. */
export type SummaryFormat = 'pdf' | 'txt';

/** The summary as a PDF, the writer loaded now; null where it cannot be made (logged). */
export async function writeSummaryPdf(
  summary: CommentsSummary,
): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    const { writeCommentsSummary, fetchMarkFace } = await import('@livedoc/pdf-documents/summary');
    const written = await writeCommentsSummary(summary, fetchMarkFace);
    if (written.ok) return written.bytes;
    debugLog('[pdf] download failed', `summary refused: ${written.refusal}`);
  } catch (error) {
    debugLog('[pdf] download failed', String(error));
  }
  return null;
}

export type PdfCommentsSummaryState = {
  /** File > Download > Comments summary's two items; dimmed with no thread in the PDF. */
  readonly actions: OfficeActions;
  /** The PDF holds a thread. */
  readonly any: boolean;
  /** Downloads the summary of `rows` (the panel's, or every thread) as `as`. */
  readonly download: (rows: readonly ReviewThreadRow[], as: SummaryFormat) => Promise<void>;
  /** A print's summary: the threads on the pages printed (by index; null for all), or null where there are none. */
  readonly forPrint: (printed: readonly number[] | null) => CommentsSummary | null;
};

export function usePdfCommentsSummary({
  documentName,
  rows,
  marks,
  pages,
  onProblem,
}: {
  documentName: string;
  /** Every thread, as the panel's rows are, in page order. */
  rows: readonly ReviewThreadRow[];
  /** The live marks, by id. */
  marks: ReadonlyMap<string, Mark>;
  pages: readonly PageInfo[];
  onProblem: (problem: string | null) => void;
}): PdfCommentsSummaryState {
  const summaryOf = useCallback(
    (of: readonly ReviewThreadRow[]) =>
      pdfCommentsSummary(of, { documentName, marks, pages, when: summaryTime }),
    [documentName, marks, pages],
  );

  const download = useCallback(
    async (of: readonly ReviewThreadRow[], as: SummaryFormat) => {
      const started = performance.now();
      onProblem(null);
      const summary = summaryOf(of);
      const bytes =
        as === 'txt'
          ? new TextEncoder().encode(CommentsSummary.text(summary))
          : await writeSummaryPdf(summary);
      if (!bytes) return onProblem(SUMMARY_FAILED_COPY);
      const type = as === 'txt' ? 'text/plain;charset=utf-8' : 'application/pdf';
      downloadBlob(new Blob([bytes], { type }), summaryFileName(documentName, as));
      debugLog(
        `[pdf] download as=comments-summary-${as} ms=${Math.round(performance.now() - started)}`,
      );
      track('Pdf', 'Exported', 'CommentsSummary');
    },
    [summaryOf, documentName, onProblem],
  );

  const threads = useMemo(() => rows.filter((row) => !row.bare), [rows]);
  const actions = useMemo<OfficeActions>(
    () => ({
      [DOWNLOAD_SUMMARY_PDF]: {
        run: () => void download(threads, 'pdf'),
        disabled: threads.length === 0,
      },
      [DOWNLOAD_SUMMARY_TEXT]: {
        run: () => void download(threads, 'txt'),
        disabled: threads.length === 0,
      },
    }),
    [threads, download],
  );

  const forPrint = useCallback(
    (printed: readonly number[] | null) => {
      const on = summaryRowsOn(threads, printed);
      return on.length === 0 ? null : summaryOf(on);
    },
    [threads, summaryOf],
  );

  return { actions, any: threads.length > 0, download, forPrint };
}

'use client';

// Print and the comments summary on a PDF's surface (docs/specs/035-pdf-documents/files-print-and-sync.md "Printing",
// comments.md "Summary", "The comments panel"): the print made from the open PDF with the summary it may end with, the
// summary's downloads, and what the comments panel's menu offers of them: a copy out, where the document's sharing
// lets this person copy out (copy-out.md).
import { useMemo } from 'react';
import type * as Y from 'yjs';
import type { PageInfo, PdfPermissions } from '@livedoc/pdf-documents';
import type { ReviewThreadRow } from '@/lib/office/review/comment-filters';
import type { ReadPicture } from './download-pdf';
import { marksOnPage, type PdfMarksStore } from './pdf-marks-store';
import type { PdfThreadsState } from './usePdfThreads';
import {
  usePdfCommentsSummary,
  writeSummaryPdf,
  type SummaryFormat,
} from './usePdfCommentsSummary';
import { usePdfPrint, type PdfPrintSource } from './usePdfPrint';

const NO_PAGES: readonly PageInfo[] = [];

/** The open PDF, as Print reads it; null while none is. */
type OpenPdf = {
  readonly engine: PdfPrintSource['engine'];
  readonly binding: { readonly doc: Y.Doc };
  readonly pages: readonly PageInfo[];
  readonly permissions: PdfPermissions;
} | null;

export function usePdfSurfacePrint({
  ready,
  marks,
  readStored,
  readPicture,
  threads,
  documentName,
  copyOut,
  onProblem,
}: {
  ready: OpenPdf;
  marks: PdfMarksStore | null;
  /** The stored file's bytes; null where there is none, and nothing prints. */
  readStored: (() => Promise<Uint8Array<ArrayBuffer>>) | null;
  readPicture: ReadPicture;
  threads: Pick<PdfThreadsState, 'rows' | 'marks'>;
  documentName: string;
  /** The document's sharing lets this person copy out. */
  copyOut: boolean;
  onProblem: (problem: string | null) => void;
}) {
  const summary = usePdfCommentsSummary({
    documentName,
    rows: threads.rows,
    marks: threads.marks,
    pages: ready?.pages ?? NO_PAGES,
    onProblem,
  });
  const source = useMemo<PdfPrintSource | null>(
    () =>
      ready && marks && readStored
        ? {
            engine: ready.engine,
            doc: ready.binding.doc,
            pages: ready.pages,
            permissions: ready.permissions,
            marksOn: (page) => marksOnPage(marks.get(), page.name),
            readStored,
            readPicture,
            summary: { offered: summary.any, of: summary.forPrint, write: writeSummaryPdf },
          }
        : null,
    [ready, marks, readStored, readPicture, summary.any, summary.forPrint],
  );
  const printing = usePdfPrint({ source, documentName, onProblem });
  const panelSummary = useMemo(
    () => ({
      offer: { copyOut, printable: printing.allowed, threads: summary.any },
      download: (listed: readonly ReviewThreadRow[], as: SummaryFormat) =>
        void summary.download(listed, as),
      print: printing.openWithSummary,
    }),
    [copyOut, printing.allowed, printing.openWithSummary, summary],
  );
  return { printing, summaryActions: summary.actions, panelSummary };
}

'use client';

// Download report in the compare view (docs/specs/035-pdf-documents/document-tools.md "The report"): the writer loaded
// only once a report is asked for, each row's pages drawn by their own engines and encoded as JPEG by this browser,
// the report laid out and downloaded. While it writes the button says so; one that cannot be written is said once.
import { useCallback, useState } from 'react';
import { debugLog } from '@/lib/debug-log';
import { downloadBlob } from '@/lib/download-blob';
import { track } from '@/lib/telemetry';
import { summaryTime } from './pdf-comments-summary';
import { compareReportFileName, compareReportOf, type ReportPageDraw } from './pdf-compare-report';
import type { PdfCompareShown } from './usePdfCompare';

/** (default) How finely the report's pictures keep their detail, as the canvas's JPEG quality. */
const REPORT_JPEG_QUALITY = 0.8;

/** A page drawn by its engine, as a JPEG by this browser's canvas. */
export const browserReportDraw: ReportPageDraw = async (engine, index, scale) => {
  const bitmap = await engine.drawPage(index, scale);
  if (!bitmap) return null;
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas
    .getContext('2d')
    ?.putImageData(new ImageData(bitmap.rgba, bitmap.width, bitmap.height), 0, 0);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', REPORT_JPEG_QUALITY),
  );
  return blob ? { jpeg: new Uint8Array(await blob.arrayBuffer()), bitmap } : null;
};

/** Where the report is: none asked, being written, or the last one failed. */
export type CompareReportState = 'idle' | 'writing' | 'failed';

export function usePdfCompareReport(
  shown: PdfCompareShown,
  draw: ReportPageDraw = browserReportDraw,
): { readonly state: CompareReportState; readonly download: () => Promise<void> } {
  const [state, setState] = useState<CompareReportState>('idle');
  const download = useCallback(async () => {
    const started = performance.now();
    setState('writing');
    try {
      const { writeCompareReport, reportFitScale, fetchMarkFace } =
        await import('@livedoc/pdf-documents/summary');
      const report = await compareReportOf(shown, summaryTime(Date.now()), reportFitScale, draw);
      const written = await writeCompareReport(report, fetchMarkFace);
      if (!written.ok) {
        debugLog(`[pdf] compare-report-failed reason=${written.refusal}`);
        return setState('failed');
      }
      downloadBlob(
        new Blob([written.bytes], { type: 'application/pdf' }),
        compareReportFileName(shown.documentName),
      );
      debugLog(
        `[pdf] compare-report sheets=${report.sheets.length} bytes=${written.bytes.length} ms=${Math.round(performance.now() - started)}`,
      );
      track('Pdf', 'Exported', 'CompareReport');
      setState('idle');
    } catch (error) {
      debugLog('[pdf] compare-report-failed reason=draw', String(error));
      setState('failed');
    }
  }, [shown, draw]);
  return { state, download };
}

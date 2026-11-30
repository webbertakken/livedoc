// A spreadsheet's print as a PDF (docs/specs/029-sheets/files-and-print.md "Print", "Download", D594): every page of
// the print drawn and handed to LiveDoc's one PDF writer, loaded only now; and the browser's measure the pages' text
// is placed by, on a canvas in the cell's own font.
import { debugLog } from '@/lib/debug-log';
import { printFaceSource } from '@/lib/text-document/print/print-faces';
import { facesOf, type PrintDocument } from './print-document';
import type { PrintMeasure } from './print-page-items';

/** The PDF, or that it could not be made (logged). */
export type SheetsPdf =
  { readonly ok: true; readonly bytes: Uint8Array<ArrayBuffer> } | { readonly ok: false };

export async function writeSheetsPdf(
  document: Extract<PrintDocument, { ok: true }>,
  title: string,
): Promise<SheetsPdf> {
  const started = performance.now();
  try {
    const pages = Array.from({ length: document.count }, (_, index) => document.page(index));
    const { writeLaidOutPages, fetchMarkFace } = await import('@livedoc/pdf-documents/laid-out');
    const written = await writeLaidOutPages(
      {
        title,
        created: new Date(),
        faces: facesOf(pages),
        pages: pages.map((drawn) => drawn.page),
        outline: [],
        tags: [],
      },
      printFaceSource((url) => fetch(url), fetchMarkFace),
    );
    if (!written.ok) {
      debugLog('[sheets-print] pdf failed', { refusal: written.refusal });
      return { ok: false };
    }
    debugLog('[sheets-print] pdf written', {
      pages: pages.length,
      bytes: written.bytes.byteLength,
      missing: written.missing,
      facesFailed: written.facesFailed,
      ms: Math.round(performance.now() - started),
    });
    return { ok: true, bytes: written.bytes };
  } catch (error) {
    debugLog('[sheets-print] pdf failed', { error: String(error) });
    return { ok: false };
  }
}

/** The browser's measure: a canvas's, in the font's CSS stack. */
export function canvasMeasure(): PrintMeasure {
  let context: CanvasRenderingContext2D | null | undefined;
  return (text, font) => {
    context ??= document.createElement('canvas').getContext('2d');
    if (!context) return [...text].length * font.px * 0.5;
    context.font = `${font.italic ? 'italic ' : ''}${font.bold ? '700 ' : ''}${font.px}px ${font.stack}`;
    return context.measureText(text).width;
  };
}

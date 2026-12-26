'use client';

// File > Open as a text document (docs/specs/035-pdf-documents/files-print-and-sync.md "Other kinds meeting a PDF"):
// the PDF as Download writes it, recognised words in, read by the text document's own import into a copy named as
// the PDF document, which opens in this browser tab. A PDF document kept in This Browser makes no copy. What reads
// the PDF as a text document loads with the first copy asked for.
import { useCallback, useMemo, useRef } from 'react';
import type * as Y from 'yjs';
import type { PdfEngine } from '@livedoc/pdf-documents';
import { useToast } from '@/hooks/ui/useToast';
import { assignAppLocation } from '@/lib/app-location';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import type { SaveLocationId } from '@/lib/save-locations';
import { track } from '@/lib/telemetry';
import type { ImportedPdf } from '@/lib/text-document/import-pdf-file';
import { BAKE_FAILED_COPY, bakeForDownload, bakeProblemOf, type ReadPicture } from './download-pdf';
import { UNTITLED_PDF } from '@livedoc/pdf-documents';
import { OPEN_AS_TEXT_DOCUMENT } from './pdf-menus';
import type { PdfHome } from './pdf-home';

/** (default) Said while the copy is read. */
export const OPENING_AS_TEXT = 'Opening a text document copy…';
/** (default) Said in a PDF document kept in This Browser, whose words would otherwise go to LiveDoc. */
export const AS_TEXT_IN_THIS_BROWSER =
  'A text document copy needs a PDF document stored on LiveDoc.';

/** The text document's import of a PDF file: the copy's id, or what to say. */
export type ImportAsText = (
  ownerId: string,
  file: File,
  name: string,
  where: SaveLocationId,
) => Promise<ImportedPdf>;

const importAsText: ImportAsText = async (ownerId, file, name, where) => {
  const [{ importPdfFile }, { startPdfEngineWorker }] = await Promise.all([
    import('@/lib/text-document/import-pdf-file'),
    import('./pdf-engine-client'),
  ]);
  return importPdfFile(ownerId, file, name, where, async () => startPdfEngineWorker());
};

export function usePdfOpenAsText({
  ownerId,
  home,
  engine,
  doc,
  documentName,
  readStored,
  readPicture,
  onProblem,
  read = importAsText,
  go = assignAppLocation,
}: {
  ownerId: string;
  home: PdfHome;
  // The open file's engine and live changes; null where none was read.
  engine: Pick<PdfEngine, 'bake'> | null;
  doc: Y.Doc | null;
  documentName: string;
  // The stored file's bytes; null where there is no stored file to read.
  readStored: (() => Promise<Uint8Array<ArrayBuffer>>) | null;
  readPicture?: ReadPicture;
  onProblem: (problem: string | null) => void;
  read?: ImportAsText;
  go?: (href: string) => void;
}): OfficeActions {
  const toast = useToast();
  // One copy at a time: a second press while one is read adds nothing.
  const running = useRef(false);

  const open = useCallback(async () => {
    if (!readStored || !engine || running.current) return;
    onProblem(null);
    if (home === 'this-browser') {
      debugLog('[pdf] opened-as-text ok=false ms=0');
      onProblem(AS_TEXT_IN_THIS_BROWSER);
      return;
    }
    running.current = true;
    const started = performance.now();
    const done = (ok: boolean) =>
      debugLog(`[pdf] opened-as-text ok=${ok} ms=${Math.round(performance.now() - started)}`);
    toast.info(OPENING_AS_TEXT);
    try {
      const baked = await bakeForDownload({
        engine,
        doc,
        documentName,
        readStored,
        recognised: true,
        ...(readPicture ? { readPicture } : {}),
      });
      if (!baked.ok) {
        done(false);
        onProblem(bakeProblemOf(baked));
        return;
      }
      const name = documentName.trim() || UNTITLED_PDF;
      const file = new File([baked.bytes], baked.fileName, { type: 'application/pdf' });
      const copy = await read(ownerId, file, name, home === 'room' ? 'livedoc' : 'browser');
      done(copy.ok);
      if (!copy.ok) {
        onProblem(copy.message);
        return;
      }
      track('Pdf', 'Exported', 'TextDocument');
      go(`/document/${copy.documentId}`);
    } catch (error) {
      done(false);
      debugLog('[pdf] download failed', String(error));
      onProblem(BAKE_FAILED_COPY);
    } finally {
      running.current = false;
    }
  }, [
    ownerId,
    home,
    engine,
    doc,
    documentName,
    readStored,
    readPicture,
    onProblem,
    read,
    go,
    toast,
  ]);

  return useMemo<OfficeActions>(
    () => (readStored ? { [OPEN_AS_TEXT_DOCUMENT]: { run: () => void open() } } : {}),
    [readStored, open],
  );
}

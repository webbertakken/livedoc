'use client';

// File > Download > PDF on a PDF's surface (docs/specs/035-pdf-documents/files-print-and-sync.md "Downloading"): the
// bake, or the stored file itself where nobody changed it (download-pdf.ts), saved under the document's name; PDF,
// flattened, a copy of it with marks and fields written into the page content (document-tools.md "Flattening"). A
// bake or flattening that cannot be made is said, and the person's changes stay safe.
import { useCallback } from 'react';
import type * as Y from 'yjs';
import type { PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { downloadBlob } from '@/lib/download-blob';
import { track } from '@/lib/telemetry';
import { BAKE_FAILED_COPY, bakeForDownload, bakeProblemOf, type ReadPicture } from './download-pdf';

type DownloadEngine = Pick<PdfEngine, 'bake' | 'flatten'>;

const NO_ENGINE: DownloadEngine = {
  bake: async () => ({ ok: false, refusal: 'unreadable' }),
  flatten: async () => null,
};

/** What a download is counted as, by what it saves. */
const EXPORTED = { pdf: 'Pdf', flattened: 'Flattened' } as const;

/** Download > PDF, or PDF, flattened. */
export type PdfDownloadAs = keyof typeof EXPORTED;

export function usePdfDownload({
  engine,
  doc,
  documentName,
  readStored,
  readPicture,
  onProblem,
}: {
  // The open file's engine and live changes; null where none was read.
  engine: DownloadEngine | null;
  doc: Y.Doc | null;
  documentName: string;
  // The stored file's bytes; null where there is no stored file to download.
  readStored: (() => Promise<Uint8Array<ArrayBuffer>>) | null;
  // A picture a mark names (a custom stamp's), read from where the document holds it.
  readPicture?: ReadPicture;
  onProblem: (problem: string | null) => void;
}): (as?: PdfDownloadAs, recognised?: boolean) => Promise<void> {
  return useCallback(
    // scans.md "Writing it into the file": the recognised words go in only where asked.
    async (as: PdfDownloadAs = 'pdf', recognised = false) => {
      if (!readStored) return;
      onProblem(null);
      try {
        const baked = await bakeForDownload({
          engine: engine ?? NO_ENGINE,
          doc,
          documentName,
          readStored,
          recognised,
          ...(readPicture ? { readPicture } : {}),
        });
        if (!baked.ok) return onProblem(bakeProblemOf(baked));
        const bytes =
          as === 'flattened'
            ? (await (engine ?? NO_ENGINE).flatten(baked.bytes, 'both'))?.bytes
            : baked.bytes;
        if (!bytes) {
          debugLog('[pdf] download failed', 'flatten');
          return onProblem(BAKE_FAILED_COPY);
        }
        downloadBlob(new Blob([bytes], { type: 'application/pdf' }), baked.fileName);
        track('Pdf', 'Exported', EXPORTED[as]);
      } catch (error) {
        debugLog('[pdf] download failed', String(error));
        onProblem(BAKE_FAILED_COPY);
      }
    },
    [engine, doc, documentName, readStored, readPicture, onProblem],
  );
}

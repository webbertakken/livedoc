'use client';

// File > Download's PDFs on a PDF's surface (docs/specs/035-pdf-documents/files-print-and-sync.md "Downloading"): the
// bake, or the stored file itself where nobody changed it (download-pdf.ts), saved under the document's name; and a
// copy of the bake: PDF, flattened, its layers merged as the person sees them and marks and fields written into the
// page content (document-tools.md "Flattening"); PDF without comments, its comments taken out ("PDF without comments"); and PDF, pages…, the pages
// chosen kept as a new PDF ("PDF, pages"). A bake or a copy that cannot be made is said, and the person's changes stay
// safe.
import { useCallback } from 'react';
import type * as Y from 'yjs';
import { COMMENTS_LEFT, type CommentsLeft, type PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { downloadBlob } from '@/lib/download-blob';
import { track } from '@/lib/telemetry';
import {
  BAKE_FAILED_COPY,
  bakeForDownload,
  bakeProblemOf,
  COMMENTS_LEFT_COPY,
  type ReadPicture,
} from './download-pdf';

type DownloadEngine = Pick<
  PdfEngine,
  'bake' | 'flatten' | 'mergeLayers' | 'withoutComments' | 'keepPages'
>;

const NO_ENGINE: DownloadEngine = {
  bake: async () => ({ ok: false, refusal: 'unreadable' }),
  flatten: async () => null,
  mergeLayers: async () => null,
  withoutComments: async () => null,
  keepPages: async () => null,
};

/** Download > PDF; PDF, flattened; PDF without comments; or PDF, pages…. */
export type PdfDownloadAs = 'pdf' | 'flattened' | 'without-comments' | 'pages';

/** The PDF a download saves, made from the bake: itself, or a copy of it. */
async function copyOf(
  engine: DownloadEngine,
  baked: Uint8Array<ArrayBuffer>,
  as: PdfDownloadAs,
  pages: readonly number[],
  layersHidden: readonly string[] | null,
): Promise<Uint8Array<ArrayBuffer> | CommentsLeft | null> {
  if (as === 'flattened') {
    const merged = await engine.mergeLayers(baked, layersHidden);
    const flattened = merged && (await engine.flatten(merged, 'both'));
    if (!flattened || flattened === COMMENTS_LEFT) return flattened;
    // A redaction not yet applied is still a mark, and its comment leaves too.
    return engine.withoutComments(flattened.bytes);
  }
  if (as === 'without-comments') return engine.withoutComments(baked);
  if (as === 'pages') return engine.keepPages(baked, pages);
  return baked;
}

/** Counted by what it saves, each call written out so the telemetry scan reads it. */
function counted(as: PdfDownloadAs) {
  if (as === 'flattened') track('Pdf', 'Exported', 'Flattened');
  else if (as === 'without-comments') track('Pdf', 'Exported', 'WithoutComments');
  else if (as === 'pages') track('Pdf', 'Exported', 'Pages');
  else track('Pdf', 'Exported', 'Pdf');
}

/** Downloads as asked; `recognised`: the recognised words written in; `pages`: PDF, pages…' pages, by index. */
export type PdfDownloadRun = (
  as?: PdfDownloadAs,
  recognised?: boolean,
  pages?: readonly number[],
) => Promise<void>;

export function usePdfDownload({
  engine,
  doc,
  documentName,
  readStored,
  readPicture,
  layersHidden = null,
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
  // The PDF layers hidden for this person (usePdfLayerView.ts), merged so in PDF, flattened; null: as the file sets them.
  layersHidden?: readonly string[] | null;
  onProblem: (problem: string | null) => void;
}): PdfDownloadRun {
  return useCallback(
    // scans.md "Writing it into the file": the recognised words go in only where asked.
    async (as: PdfDownloadAs = 'pdf', recognised = false, pages: readonly number[] = []) => {
      if (!readStored) return;
      onProblem(null);
      const started = performance.now();
      const using = engine ?? NO_ENGINE;
      try {
        const baked = await bakeForDownload({
          engine: using,
          doc,
          documentName,
          readStored,
          recognised,
          ...(readPicture ? { readPicture } : {}),
        });
        if (!baked.ok) return onProblem(bakeProblemOf(baked));
        const bytes = await copyOf(using, baked.bytes, as, pages, layersHidden);
        if (!bytes || bytes === COMMENTS_LEFT) {
          debugLog('[pdf] download failed', as);
          return onProblem(bytes === COMMENTS_LEFT ? COMMENTS_LEFT_COPY : BAKE_FAILED_COPY);
        }
        downloadBlob(new Blob([bytes], { type: 'application/pdf' }), baked.fileName);
        debugLog(`[pdf] download as=${as} ms=${Math.round(performance.now() - started)}`);
        counted(as);
      } catch (error) {
        debugLog('[pdf] download failed', String(error));
        onProblem(BAKE_FAILED_COPY);
      }
    },
    [engine, doc, documentName, readStored, readPicture, layersHidden, onProblem],
  );
}

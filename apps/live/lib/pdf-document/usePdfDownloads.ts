'use client';

// File > Download on a PDF's surface (docs/specs/035-pdf-documents/files-print-and-sync.md "Downloading"): the PDFs
// (usePdfDownload.ts), asked about recognised words first where pages hold some (usePdfDownloadRecognised.ts); PDF,
// pages… and Pages as pictures… through their dialogs; and Text at once. Pictures and Text read the pages as they
// stand: drawn with every live mark over them, and read as Find reads them, recognised words and all.
import { useCallback, useMemo, useState } from 'react';
import type * as Y from 'yjs';
import type { PageInfo, PdfEngine } from '@livedoc/pdf-documents';
import { downloadFileName } from '@livedoc/office-packages';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { debugLog } from '@/lib/debug-log';
import { downloadBlob } from '@/lib/download-blob';
import { track } from '@/lib/telemetry';
import { recognisedPagesOf, type ReadPicture } from './download-pdf';
import { UNTITLED_PDF } from '@livedoc/pdf-documents';
import {
  DOWNLOAD_PDF,
  DOWNLOAD_PDF_FLATTENED,
  DOWNLOAD_PDF_PAGES,
  DOWNLOAD_PDF_WITHOUT_COMMENTS,
  DOWNLOAD_PICTURES,
  DOWNLOAD_TEXT,
} from './pdf-menus';
import { marksOnPage, type PdfMarksStore } from './pdf-marks-store';
import { makePagePictures, type PicturesChoice } from './pdf-page-pictures';
import { readPagesText } from './pdf-pages-text';
import { encodePdfThumbnail } from './pdf-thumbnail-canvas';
import { usePdfDownload, type PdfDownloadRun } from './usePdfDownload';
import { usePdfDownloadRecognised, type PdfDownloadRecognised } from './usePdfDownloadRecognised';

/** Said where Pages as pictures or Text cannot be made (files-print-and-sync.md "Errors"). */
export const DOWNLOAD_FAILED_COPY = "This download couldn't be made. Your changes are safe.";

type DownloadsEngine = Parameters<typeof usePdfDownload>[0]['engine'] & Pick<PdfEngine, 'drawPage'>;

/** The pages as they stand: drawn by the open engine, read by the reading one (recognised words in). */
type ShownPages = {
  readonly pages: readonly PageInfo[];
  readonly reading: Pick<PdfEngine, 'pageText'>;
};

/** A dialog's asking: PDF, pages… or Pages as pictures…; null where neither is open. */
type Asking = 'pages' | 'pictures' | null;

export type PdfDownloads = {
  readonly actions: OfficeActions;
  /** Download > PDF, asked about recognised words where pages hold some. */
  readonly download: PdfDownloadRun;
  readonly recognised: PdfDownloadRecognised;
  readonly pages: {
    readonly open: boolean;
    /** Pages hold recognised words: Include recognised text is offered. */
    readonly recognisedOffered: boolean;
    readonly onClose: () => void;
    readonly onDownload: (pages: readonly number[] | null, recognised: boolean) => void;
  };
  readonly pictures: {
    readonly open: boolean;
    readonly onClose: () => void;
    readonly onDownload: (choice: PicturesChoice) => void;
  };
};

export function usePdfDownloads({
  engine,
  doc,
  shown,
  marks,
  documentName,
  readStored,
  readPicture,
  layersHidden = null,
  onProblem,
}: {
  // The open file's engine and live changes; null where none was read.
  engine: DownloadsEngine | null;
  doc: Y.Doc | null;
  // The pages as they stand; null until they are ready.
  shown: ShownPages | null;
  marks: PdfMarksStore | null;
  documentName: string;
  // The stored file's bytes; null where there is no stored file, and nothing downloads.
  readStored: (() => Promise<Uint8Array<ArrayBuffer>>) | null;
  readPicture?: ReadPicture;
  // The PDF layers hidden for this person: PDF, flattened merges them as shown.
  layersHidden?: readonly string[] | null;
  onProblem: (problem: string | null) => void;
}): PdfDownloads {
  const download = usePdfDownload({
    engine,
    doc,
    documentName,
    readStored,
    ...(readPicture ? { readPicture } : {}),
    layersHidden,
    onProblem,
  });
  // scans.md "Writing it into the file": a download asks first where pages hold recognised words.
  const recognised = usePdfDownloadRecognised({ doc, download });
  const [asking, setAsking] = useState<Asking>(null);
  const close = useCallback(() => setAsking(null), []);

  const downloadPages = useCallback(
    (pages: readonly number[] | null, include: boolean) => {
      setAsking(null);
      const all = shown?.pages.map((_, index) => index) ?? [];
      void download('pages', include, pages ?? all);
    },
    [download, shown],
  );

  const downloadPictures = useCallback(
    async (choice: PicturesChoice) => {
      setAsking(null);
      if (!engine || !shown || !marks) return;
      onProblem(null);
      const started = performance.now();
      const made = await makePagePictures(choice, {
        engine,
        pages: shown.pages,
        marksOn: (page) => marksOnPage(marks.get(), page.name),
        documentName,
        encode: encodePdfThumbnail,
      }).catch((error: unknown) => {
        debugLog('[pdf] download failed', String(error));
        return { ok: false } as const;
      });
      if (!made.ok) {
        debugLog('[pdf] download failed', 'pictures');
        return onProblem(DOWNLOAD_FAILED_COPY);
      }
      downloadBlob(new Blob([made.bytes], { type: made.type }), made.fileName);
      debugLog(`[pdf] download as=pictures ms=${Math.round(performance.now() - started)}`);
      track('Pdf', 'Exported', 'Pictures');
    },
    [engine, shown, marks, documentName, onProblem],
  );

  const downloadText = useCallback(async () => {
    if (!shown) return;
    onProblem(null);
    const started = performance.now();
    try {
      const text = await readPagesText(shown.reading, shown.pages);
      downloadBlob(
        new Blob([text], { type: 'text/plain;charset=utf-8' }),
        downloadFileName(documentName, 'txt', UNTITLED_PDF),
      );
      debugLog(`[pdf] download as=text ms=${Math.round(performance.now() - started)}`);
      track('Pdf', 'Exported', 'Text');
    } catch (error) {
      debugLog('[pdf] download failed', String(error));
      onProblem(DOWNLOAD_FAILED_COPY);
    }
  }, [shown, documentName, onProblem]);

  const start = recognised.download;
  const actions = useMemo<OfficeActions>(
    () =>
      readStored
        ? {
            [DOWNLOAD_PDF]: { run: () => start() },
            [DOWNLOAD_PDF_FLATTENED]: { run: () => start('flattened') },
            [DOWNLOAD_PDF_WITHOUT_COMMENTS]: { run: () => start('without-comments') },
            ...(shown
              ? {
                  [DOWNLOAD_PDF_PAGES]: { run: () => setAsking('pages') },
                  [DOWNLOAD_PICTURES]: { run: () => setAsking('pictures') },
                  [DOWNLOAD_TEXT]: { run: () => void downloadText() },
                }
              : {}),
          }
        : {},
    [readStored, shown, start, downloadText],
  );

  return {
    actions,
    download,
    recognised,
    pages: {
      open: asking === 'pages',
      recognisedOffered: asking === 'pages' && recognisedPagesOf(doc) > 0,
      onClose: close,
      onDownload: downloadPages,
    },
    pictures: {
      open: asking === 'pictures',
      onClose: close,
      onDownload: (choice) => void downloadPictures(choice),
    },
  };
}

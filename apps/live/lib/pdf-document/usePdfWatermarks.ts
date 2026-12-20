'use client';

// Watermarks on a PDF's surface (docs/specs/035-pdf-documents/document-tools.md "Watermarks"): the page artifacts of
// `usePdfPageArtifacts.ts` whose fields are one watermark's source, turn, opacity, place and pages. Insert >
// Watermark ▸ Add… opens them with the defaults, Update… on one, Remove takes one out. The pictures and PDFs they draw
// are read from the document and handed to the engine with them, each read once; a picture or PDF is chosen in the
// dialog where the deployment keeps files (usePdfWatermarkSource.ts).
import { useCallback, useMemo, useRef } from 'react';
import type { BlobKey } from '@livedoc/document';
import {
  PDF_WATERMARKS_MAX,
  PdfChange,
  PdfLiveChanges,
  WATERMARK_OTHERS,
  Watermark,
  type WatermarkSet,
} from '@livedoc/pdf-documents';
import { readUserPreferences } from '@/lib/user-preferences';
import type { PictureDrawing } from './custom-stamp-picture';
import type { ReadPicture } from './download-pdf';
import { readBlobBytes } from './pdf-blob-bytes';
import type { FieldPictureSend } from './pdf-field-picture';
import { pdfDefaultFont } from './pdf-default-font';
import {
  INSERT_WATERMARK_ADD,
  INSERT_WATERMARK_REMOVE,
  INSERT_WATERMARK_UPDATE,
} from './pdf-menus';
import { PdfWatermarkCopy, PdfWatermarkForm } from './pdf-watermark';
import {
  usePdfPageArtifacts,
  type PdfArtifactKind,
  type PdfArtifactView,
  type PdfPageArtifacts,
} from './usePdfPageArtifacts';
import type { PdfDocumentOpen } from './usePdfDocument';
import { usePdfWatermarkSource, type PdfWatermarkSourcePicker } from './usePdfWatermarkSource';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

// The fields open with nothing beside them.
type Opened = Record<never, never>;

/** What the dialogs show: closed, which watermark to update or remove, or a watermark's fields. */
export type PdfWatermarkView = PdfArtifactView<PdfWatermarkForm, Opened>;

export type PdfWatermarks = PdfPageArtifacts<WatermarkSet, PdfWatermarkForm, Opened> & {
  /** Choosing a picture or a PDF; null where the deployment keeps no files, so only words are offered. */
  readonly source: PdfWatermarkSourcePicker | null;
};

const KIND: PdfArtifactKind<WatermarkSet, PdfWatermarkForm, Opened> = {
  others: WATERMARK_OTHERS,
  found: 'watermarks',
  max: PDF_WATERMARKS_MAX,
  menu: {
    add: INSERT_WATERMARK_ADD,
    update: INSERT_WATERMARK_UPDATE,
    remove: INSERT_WATERMARK_REMOVE,
  },
  track: 'Watermark',
  log: 'watermark',
  count: 'count',
  copy: PdfWatermarkCopy,
  fileSets: (engine) => engine.watermarks(),
  readFailed: '[pdf] watermarks-read-failed',
  entries: PdfLiveChanges.watermarks,
  shown: Watermark.shown,
  show: (engine, shown, hidden) => engine.showWatermarks(shown, hidden),
  put: PdfChange.watermark,
  remove: PdfChange.removeWatermark,
  fresh: Watermark.fresh,
  open: (set) => ({
    form: PdfWatermarkForm.of(set, pdfDefaultFont(readUserPreferences())),
    opened: {},
  }),
  read: (form, pages, kept) => PdfWatermarkForm.read(form, pages, kept?.added ?? Date.now()),
};

export function usePdfWatermarks({
  ready,
  editing,
  readPicture,
  send = null,
  drawing,
}: {
  ready: Ready | null;
  // An Editor in Editing.
  editing: boolean;
  // Reads a picture or PDF the watermarks draw from the document.
  readPicture?: ReadPicture;
  // Keeps a picture or PDF chosen as a blob of the document; null where the deployment keeps no files.
  send?: FieldPictureSend | null;
  drawing?: PictureDrawing<unknown>;
}): PdfWatermarks {
  // Each blob read once a document; and the blobs last handed to each engine, so the same are not handed again.
  const cache = useRef(new Map<string, Promise<Uint8Array | null>>());
  const handed = useRef<{ engine: unknown; keys: string }>({ engine: null, keys: '' });
  const kind = useMemo<typeof KIND>(
    () => ({
      ...KIND,
      show: async (engine, shown, hidden) => {
        const keys = [
          ...new Set(
            shown.flatMap(({ set }): BlobKey[] => {
              const key = Watermark.blobOf(set);
              return key ? [key] : [];
            }),
          ),
        ].sort();
        const named = keys.join(',');
        if (handed.current.engine === engine && handed.current.keys === named)
          return engine.showWatermarks(shown, hidden);
        const sources = await readBlobBytes(keys, readPicture, cache.current);
        // Handed whole, the same are not handed again; with one missing, they are read again next time.
        if (sources.size === keys.length) handed.current = { engine, keys: named };
        return engine.showWatermarks(shown, hidden, sources);
      },
    }),
    [readPicture],
  );
  const artifacts = usePdfPageArtifacts(kind, { ready, editing });
  // A file kept in the dialog is drawn from its own bytes: no change names its blob yet.
  const onKept = useCallback((key: BlobKey, bytes: Uint8Array<ArrayBuffer>) => {
    cache.current.set(key, Promise.resolve(bytes));
  }, []);
  const source = usePdfWatermarkSource({
    engine: ready?.engine ?? null,
    send,
    open: artifacts.view.phase === 'editing',
    amend: artifacts.amend,
    onKept,
    drawing,
  });
  return { ...artifacts, source: send ? source : null };
}

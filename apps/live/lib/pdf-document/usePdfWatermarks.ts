'use client';

// Watermarks on a PDF's surface (docs/specs/035-pdf-documents/document-tools.md "Watermarks"): the page artifacts of
// `usePdfPageArtifacts.ts` whose fields are one watermark's source, turn, opacity, place and pages. Insert >
// Watermark ▸ Add… opens them with the defaults, Update… on one, Remove takes one out. The pictures and PDFs they draw
// are read from the document and handed to the engine with them, each read once; a picture or PDF is chosen in the
// dialog where the deployment keeps files (usePdfWatermarkSource.ts).
import {
  PDF_WATERMARKS_MAX,
  PdfChange,
  PdfLiveChanges,
  WATERMARK_OTHERS,
  Watermark,
  type PdfEngine,
  type ShownWatermark,
  type WatermarkSet,
} from '@livedoc/pdf-documents';
import { readUserPreferences } from '@/lib/user-preferences';
import { pdfDefaultFont } from './pdf-default-font';
import {
  INSERT_WATERMARK_ADD,
  INSERT_WATERMARK_REMOVE,
  INSERT_WATERMARK_UPDATE,
} from './pdf-menus';
import { PdfWatermarkCopy, PdfWatermarkForm } from './pdf-watermark';
import type { PdfArtifactKind, PdfArtifactView } from './usePdfPageArtifacts';
import { usePdfSourcedArtifacts, type PdfSourcedArtifacts } from './usePdfSourcedArtifacts';

// The fields open with nothing beside them.
type Opened = Record<never, never>;

/** What the dialogs show: closed, which watermark to update or remove, or a watermark's fields. */
export type PdfWatermarkView = PdfArtifactView<PdfWatermarkForm, Opened>;

/** The watermarks, with the picture or PDF chosen; no source where the deployment keeps no files, so only words. */
export type PdfWatermarks = PdfSourcedArtifacts<WatermarkSet, PdfWatermarkForm, Opened>;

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
  refused: 'watermark-refused',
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

const SOURCED = {
  blobOf: Watermark.blobOf,
  showWith: (
    engine: PdfEngine,
    shown: readonly ShownWatermark[],
    hidden: string[],
    sources?: ReadonlyMap<string, Uint8Array>,
  ) => engine.showWatermarks(shown, hidden, sources),
};

export function usePdfWatermarks(
  deps: Parameters<typeof usePdfSourcedArtifacts>[2],
): PdfWatermarks {
  return usePdfSourcedArtifacts(KIND, SOURCED, deps);
}

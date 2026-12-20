'use client';

// Watermarks on a PDF's surface (docs/specs/035-pdf-documents/document-tools.md "Watermarks"): the page artifacts of
// `usePdfPageArtifacts.ts` whose fields are one watermark's words, look, turn, opacity, place and pages. Insert >
// Watermark ▸ Add… opens them with the defaults, Update… on one, Remove takes one out.
import {
  PDF_WATERMARKS_MAX,
  PdfChange,
  PdfLiveChanges,
  WATERMARK_OTHERS,
  Watermark,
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
import {
  usePdfPageArtifacts,
  type PdfArtifactKind,
  type PdfArtifactView,
  type PdfPageArtifacts,
} from './usePdfPageArtifacts';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

// The fields open with nothing beside them.
type Opened = Record<never, never>;

/** What the dialogs show: closed, which watermark to update or remove, or a watermark's fields. */
export type PdfWatermarkView = PdfArtifactView<PdfWatermarkForm, Opened>;

export type PdfWatermarks = PdfPageArtifacts<WatermarkSet, PdfWatermarkForm, Opened>;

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
}: {
  ready: Ready | null;
  // An Editor in Editing.
  editing: boolean;
}): PdfWatermarks {
  return usePdfPageArtifacts(KIND, { ready, editing });
}

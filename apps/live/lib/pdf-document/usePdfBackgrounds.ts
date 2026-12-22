'use client';

// The background on a PDF's surface (docs/specs/035-pdf-documents/document-tools.md "Backgrounds"): the page artifacts
// of `usePdfSourcedArtifacts.ts` whose fields are one background's source, turn, opacity, place and pages, at most one
// standing. Insert > Background ▸ Add… opens them with the defaults while none stands; Update… opens them on it, and
// Remove takes it out; another program's is one more, removed or replaced.
import {
  BACKGROUND_OTHERS,
  Background,
  PdfChange,
  PdfLiveChanges,
  type BackgroundSet,
  type PdfEngine,
  type ShownBackground,
} from '@livedoc/pdf-documents';
import { PdfBackgroundCopy, PdfBackgroundForm } from './pdf-background';
import {
  INSERT_BACKGROUND_ADD,
  INSERT_BACKGROUND_REMOVE,
  INSERT_BACKGROUND_UPDATE,
} from './pdf-menus';
import type { PdfArtifactKind, PdfArtifactView } from './usePdfPageArtifacts';
import { usePdfSourcedArtifacts, type PdfSourcedArtifacts } from './usePdfSourcedArtifacts';

// The fields open with nothing beside them.
type Opened = Record<never, never>;

/** What the dialogs show: closed, which background to update or remove, or a background's fields. */
export type PdfBackgroundView = PdfArtifactView<PdfBackgroundForm, Opened>;

export type PdfBackgrounds = PdfSourcedArtifacts<BackgroundSet, PdfBackgroundForm, Opened>;

const KIND: PdfArtifactKind<BackgroundSet, PdfBackgroundForm, Opened> = {
  others: BACKGROUND_OTHERS,
  found: 'backgrounds',
  max: 1,
  single: true,
  menu: {
    add: INSERT_BACKGROUND_ADD,
    update: INSERT_BACKGROUND_UPDATE,
    remove: INSERT_BACKGROUND_REMOVE,
  },
  track: 'Background',
  log: 'background',
  refused: 'background-refused',
  count: 'count',
  copy: PdfBackgroundCopy,
  fileSets: (engine) => engine.backgrounds(),
  readFailed: '[pdf] backgrounds-read-failed',
  entries: PdfLiveChanges.backgrounds,
  shown: Background.shown,
  show: (engine, shown, hidden) => engine.showBackgrounds(shown, hidden),
  put: PdfChange.background,
  remove: PdfChange.removeBackground,
  fresh: Background.fresh,
  open: (set) => ({ form: PdfBackgroundForm.of(set), opened: {} }),
  read: (form, pages, kept) => PdfBackgroundForm.read(form, pages, kept?.added ?? Date.now()),
};

const SOURCED = {
  blobOf: Background.blobOf,
  showWith: (
    engine: PdfEngine,
    shown: readonly ShownBackground[],
    hidden: string[],
    sources?: ReadonlyMap<string, Uint8Array>,
  ) => engine.showBackgrounds(shown, hidden, sources),
};

export function usePdfBackgrounds(
  deps: Parameters<typeof usePdfSourcedArtifacts>[2],
): PdfBackgrounds {
  return usePdfSourcedArtifacts(KIND, SOURCED, deps);
}

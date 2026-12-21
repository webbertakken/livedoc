// Tools > Include recognised text (docs/specs/035-pdf-documents/scans.md "Writing it into the file"): the bake, which
// writes every page's recognised words as invisible text, made the stored file, for everyone (saving.md "When the
// stored file is replaced"), on the live changes the bake holds.
import type * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import {
  PdfLiveChanges,
  replaceHearingRefusal,
  untilSaved,
  type PdfEngine,
  type PdfStoredRoom,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { bakePictures, recognisedPagesOf, type ReadPicture } from './download-pdf';
import { FLATTEN_SAVE_STEP_MS, FLATTEN_SAVE_WAIT_MS } from './pdf-flatten';

/** The dialog's title, its sentence, and what its primary says while it runs (default). */
export const INCLUDE_RECOGNISED_TITLE = 'Include recognised text';
export const INCLUDE_RECOGNISED_COPY =
  "The recognised words are written into this PDF as invisible text, for everyone who opens it. Undo can't take this back.";
export const INCLUDING_COPY = 'Including…';

/** The item's note where no page holds recognised words (default). */
export const NO_RECOGNISED_TEXT = 'No page has recognised text.';

/** The room refused because the document changed meanwhile (default). */
export const INCLUDE_RECOGNISED_CHANGED =
  'This PDF changed while its recognised text was being included. Try again.';

export type PdfIncludeRecognisedDeps = PdfStoredRoom & {
  tabId: string;
  doc: Y.Doc;
  storedFile: BlobKey;
  pages: number;
  engine: Pick<PdfEngine, 'bake'>;
  readPicture?: ReadPicture;
  /** Whether the room holds every change made here. */
  isSaved: () => boolean;
  /** The waits, Flattening's unless a test sizes them. */
  saveWaitMs?: number;
  saveStepMs?: number;
};

export type IncludeRecognisedOutcome = 'included' | 'none' | 'changed' | 'failed';

/** Bakes the live changes, recognised words included, and asks the room to make the bake the stored file. */
export async function includeRecognisedText(
  deps: PdfIncludeRecognisedDeps,
): Promise<IncludeRecognisedOutcome> {
  const { doc, tabId } = deps;
  const failed = (why: string): IncludeRecognisedOutcome => {
    debugLog('[pdf] recognised-include-failed', why);
    return 'failed';
  };
  if (
    !(await untilSaved(
      deps.isSaved,
      deps.saveWaitMs ?? FLATTEN_SAVE_WAIT_MS,
      deps.saveStepMs ?? FLATTEN_SAVE_STEP_MS,
    ))
  )
    return failed('unsaved');
  const pages = recognisedPagesOf(doc);
  if (pages === 0) return 'none';
  const update = PdfLiveChanges.encode(doc);
  // Read with the update, before anything else can change the document: the changes the bake holds.
  const at = await PdfLiveChanges.fingerprint(doc);
  const baked = await deps.engine.bake(update, await bakePictures(update, deps.readPicture));
  if (!baked.ok) return failed(`bake ${baked.refusal}`);
  const replaced = await replaceHearingRefusal(deps, {
    tabId,
    storedFile: deps.storedFile,
    pages: deps.pages,
    reason: 'recognised',
    bytes: baked.bytes,
    at,
  });
  if (replaced.outcome === 'stored') {
    debugLog(`[pdf] recognised-included pages=${pages}`);
    return 'included';
  }
  if (replaced.outcome !== 'refused') return failed(replaced.outcome);
  debugLog(`[pdf] recognised-include-refused name=${replaced.refusal ?? 'unknown'} tab=${tabId}`);
  return replaced.refusal === 'live_changes_moved' || replaced.refusal === 'stored_file_changed'
    ? 'changed'
    : 'failed';
}

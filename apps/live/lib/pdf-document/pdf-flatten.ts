// Tools > Flatten (docs/specs/035-pdf-documents/document-tools.md "Flattening"): marks, fields or both written into
// the page content of the stored file itself. Everything made here is saved first; the bake is flattened in the
// engine; the threads of the marks that leave are marked as on flattened content; then the room is asked to make the
// flattened file the stored file, for everyone (saving.md "When the stored file is replaced").
import type * as Y from 'yjs';
import type { PdfReplacementRefusalName } from '@livedoc/api-schema';
import type { BlobKey } from '@livedoc/document';
import {
  PdfLiveChanges,
  PdfThreads,
  type FlattenOptions,
  type FlattenTarget,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { bakePictures, type ReadPicture } from './download-pdf';
import { replaceStoredFile, type PdfStoredRoom } from './pdf-stored-replacement';

/** The dialog's title, by what is flattened (default). */
export const FLATTEN_TITLES: Readonly<Record<FlattenTarget, string>> = {
  marks: 'Flatten marks',
  fields: 'Flatten fields',
  both: 'Flatten marks and fields',
};

/** What the dialog says before anything is flattened in This Browser, which keeps no previous version (default). */
export const FLATTEN_WARNING_HERE = "They become part of the pages and can't be changed after.";

/** What the dialog says before anything is flattened (default). */
export const FLATTEN_WARNING = `${FLATTEN_WARNING_HERE} Version history brings them back.`;

/** What the surface says while a flattening is under way (default). */
export const FLATTENING_COPY = 'Flattening…';

/** Nothing on the pages chosen to flatten (default). */
export const NOTHING_TO_FLATTEN = "There's nothing to flatten on these pages.";

/** The room refused because the document changed meanwhile (default). */
export const FLATTEN_CHANGED = 'This PDF changed while it was being flattened. Try again.';

/** The origin the flattened threads are marked with: sent as any change is, and no step of anyone's undo. */
export const PDF_FLATTEN_ORIGIN = 'pdf-flattening';

/** (default) How long a flattening waits for what was made here to be saved: a few round trips to the room. */
export const FLATTEN_SAVE_WAIT_MS = 10_000;
/** (default) How often it looks. */
export const FLATTEN_SAVE_STEP_MS = 100;

export type FlattenOutcome = 'flattened' | 'nothing' | 'failed' | 'changed';

export type PdfFlattenDeps = PdfStoredRoom & {
  tabId: string;
  doc: Y.Doc;
  storedFile: BlobKey;
  pages: number;
  engine: Pick<PdfEngine, 'bake' | 'flatten'>;
  readPicture?: ReadPicture;
  /** Whether the room holds every change made here. */
  isSaved: () => boolean;
  /** The waits, the defaults' unless a test sizes them. */
  saveWaitMs?: number;
  saveStepMs?: number;
};

/** Settles true once `isSaved` holds, false when it has not within `waitMs`. */
async function untilSaved(isSaved: () => boolean, waitMs: number, stepMs: number) {
  for (let waited = 0; !isSaved(); waited += stepMs) {
    if (waited >= waitMs) return false;
    await new Promise((resolve) => setTimeout(resolve, stepMs));
  }
  return true;
}

/** Flattens `target` on the pages asked into the stored file; says how it went. */
export async function flattenStoredFile(
  deps: PdfFlattenDeps,
  target: FlattenTarget,
  options: FlattenOptions = {},
): Promise<FlattenOutcome> {
  const { doc, tabId } = deps;
  const waitMs = deps.saveWaitMs ?? FLATTEN_SAVE_WAIT_MS;
  const stepMs = deps.saveStepMs ?? FLATTEN_SAVE_STEP_MS;
  const failed = (why: string): FlattenOutcome => {
    debugLog(`[pdf] flatten-failed`, why);
    return 'failed';
  };
  if (!(await untilSaved(deps.isSaved, waitMs, stepMs))) return failed('unsaved');
  const baked = await deps.engine.bake(
    PdfLiveChanges.encode(doc),
    await bakePictures(doc, deps.readPicture),
  );
  if (!baked.ok) return failed(`bake ${baked.refusal}`);
  const flattened = await deps.engine.flatten(baked.bytes, target, options);
  if (!flattened) return failed('engine');
  if (flattened.marks === 0 && flattened.fields === 0 && flattened.markIds.length === 0)
    return 'nothing';
  PdfThreads.markFlattened(doc, flattened.markIds, PDF_FLATTEN_ORIGIN);
  if (!(await untilSaved(deps.isSaved, waitMs, stepMs))) return failed('unsaved');
  // A refusal is told on its own, and the ask is never confirmed: heard, it settles the ask.
  let refusal: PdfReplacementRefusalName | null = null;
  let heard: () => void = () => {};
  const refused = new Promise<false>((resolve) => {
    heard = () => resolve(false);
  });
  const offRefused = deps.onRefused((name) => {
    refusal = name;
    heard();
  });
  const room = {
    store: deps.store,
    ask: (asking: Parameters<PdfStoredRoom['ask']>[0]) => Promise.race([deps.ask(asking), refused]),
  };
  try {
    const replaced = await replaceStoredFile(room, {
      tabId,
      storedFile: deps.storedFile,
      pages: deps.pages,
      reason: 'flattened',
      bytes: flattened.bytes,
      at: await PdfLiveChanges.fingerprint(doc),
    });
    if (replaced.outcome !== 'asked') return failed(replaced.outcome);
    if (replaced.stored) return 'flattened';
  } finally {
    offRefused();
  }
  debugLog(`[pdf] flatten-refused name=${refusal ?? 'unknown'} tab=${tabId}`);
  return refusal === 'live_changes_moved' || refusal === 'stored_file_changed'
    ? 'changed'
    : 'failed';
}

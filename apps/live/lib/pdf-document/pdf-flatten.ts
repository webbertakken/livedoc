// Tools > Flatten (docs/specs/035-pdf-documents/document-tools.md "Flattening"): marks, fields or both written into
// the page content of the stored file itself. Everything made here is saved first; the bake is flattened in the
// engine; the threads of the marks that leave are marked as on flattened content; then the room is asked to make the
// flattened file the stored file, for everyone (saving.md "When the stored file is replaced").
import {
  COMMENTS_LEFT,
  PdfLiveChanges,
  PdfThreads,
  type CommentsLeft,
} from '@livedoc/pdf-documents';
import type { FlattenOptions, FlattenTarget, PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { bakeSaved, savedHere, storeRewrite, type PdfRewriteDeps } from './pdf-rewrite';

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

export type FlattenOutcome = 'flattened' | 'nothing' | 'failed' | 'changed' | CommentsLeft;

export type PdfFlattenDeps = PdfRewriteDeps & { engine: Pick<PdfEngine, 'bake' | 'flatten'> };

/** Flattens `target` on the pages asked into the stored file; says how it went. */
export async function flattenStoredFile(
  deps: PdfFlattenDeps,
  target: FlattenTarget,
  options: FlattenOptions = {},
): Promise<FlattenOutcome> {
  const failed = (why: string): FlattenOutcome => {
    debugLog(`[pdf] flatten-failed`, why);
    return 'failed';
  };
  const baked = await bakeSaved(deps);
  if (!baked.ok) return failed(baked.why);
  const flattened = await deps.engine.flatten(baked.bytes, target, options);
  if (!flattened) return failed('engine');
  if (flattened === COMMENTS_LEFT) {
    debugLog('[pdf] flatten-failed', flattened);
    return flattened;
  }
  if (flattened.marks === 0 && flattened.fields === 0 && flattened.markIds.length === 0)
    return 'nothing';
  PdfThreads.markFlattened(deps.doc, flattened.markIds, PDF_FLATTEN_ORIGIN);
  if (!(await savedHere(deps))) return failed('unsaved');
  const stored = await storeRewrite(deps, {
    reason: 'flattened',
    bytes: flattened.bytes,
    at: await PdfLiveChanges.fingerprint(deps.doc),
  });
  if (stored.outcome === 'stored') return 'flattened';
  if (!stored.refused) return failed(stored.why);
  debugLog(`[pdf] flatten-refused name=${stored.why} tab=${deps.tabId}`);
  return stored.outcome;
}

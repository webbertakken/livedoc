// A rewrite of a PDF's stored file made by a person's act (docs/specs/035-pdf-documents/saving.md "When the stored file
// is replaced"): everything made here is saved first, the live changes are baked in, what the act does is done to the
// bake, and the room, or This Browser's own store, is asked to make the result the stored file for everyone. What every
// such act shares; what each says and logs is its own.
import type * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import {
  PdfLiveChanges,
  replaceHearingRefusal,
  untilSaved,
  type PdfEngine,
  type PdfReplacement,
  type PdfStoredRoom,
} from '@livedoc/pdf-documents';
import { bakePictures, type ReadPicture } from './download-pdf';

/** (default) How long a rewrite waits for what was made here to be saved, in milliseconds. Safe range: 1,000 to
 *  60,000. */
export const PDF_REWRITE_SAVE_WAIT_MS = 10_000;
/** (default) How often it looks. */
export const PDF_REWRITE_SAVE_STEP_MS = 100;

/** What a rewrite acts on: the room or This Browser's store, the document open here, and its engine. */
export type PdfRewriteDeps = PdfStoredRoom & {
  tabId: string;
  doc: Y.Doc;
  storedFile: BlobKey;
  pages: number;
  engine: Pick<PdfEngine, 'bake'>;
  readPicture?: ReadPicture;
  /** Whether the room holds every change made here. */
  isSaved: () => boolean;
  /** The waits, the defaults' unless a test sizes them. */
  saveWaitMs?: number;
  saveStepMs?: number;
};

/** Settles true once everything made here is saved, false when it is not within the wait. */
export const savedHere = (
  deps: Pick<PdfRewriteDeps, 'isSaved' | 'saveWaitMs' | 'saveStepMs'>,
): Promise<boolean> =>
  untilSaved(
    deps.isSaved,
    deps.saveWaitMs ?? PDF_REWRITE_SAVE_WAIT_MS,
    deps.saveStepMs ?? PDF_REWRITE_SAVE_STEP_MS,
  );

/** The bake of everything made here once it is saved, and the fingerprint of the live changes it holds; or why not. */
export async function bakeSaved(
  deps: PdfRewriteDeps,
): Promise<
  | { readonly ok: true; readonly bytes: Uint8Array<ArrayBuffer>; readonly at: string }
  | { readonly ok: false; readonly why: string }
> {
  if (!(await savedHere(deps))) return { ok: false, why: 'unsaved' };
  const update = PdfLiveChanges.encode(deps.doc);
  // Read with the update, before anything else can change the document: the changes the bake holds.
  const at = await PdfLiveChanges.fingerprint(deps.doc);
  const baked = await deps.engine.bake(update, await bakePictures(update, deps.readPicture));
  return baked.ok
    ? { ok: true, bytes: baked.bytes, at }
    : { ok: false, why: `bake-${baked.refusal}` };
}

/**
 * How the room answered: stored; the document changed since the bake, so the act may be tried again; or not, and why.
 * `refused` where the room said why, rather than never being asked.
 */
export type PdfRewriteStored =
  | { readonly outcome: 'stored' }
  | { readonly outcome: 'changed' | 'failed'; readonly why: string; readonly refused: boolean };

/** Asks that `bytes`, which hold the live changes of fingerprint `at`, be made the stored file. */
export async function storeRewrite(
  deps: PdfRewriteDeps,
  { reason, bytes, at }: Pick<PdfReplacement, 'reason' | 'bytes' | 'at'>,
): Promise<PdfRewriteStored> {
  const { tabId, storedFile, pages } = deps;
  const replaced = await replaceHearingRefusal(deps, {
    tabId,
    storedFile,
    pages,
    reason,
    bytes,
    at,
  });
  if (replaced.outcome === 'stored') return { outcome: 'stored' };
  if (replaced.outcome !== 'refused')
    return { outcome: 'failed', why: replaced.outcome, refused: false };
  const why = replaced.refusal ?? 'unknown';
  const changed = why === 'live_changes_moved' || why === 'stored_file_changed';
  return { outcome: changed ? 'changed' : 'failed', why, refused: true };
}

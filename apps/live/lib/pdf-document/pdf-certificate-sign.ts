// Signing with a certificate (docs/specs/035-pdf-documents/signing.md "Certificate signatures"): what is signed is the
// bake, the stored file with every live change written in, once the room holds what was made here; the signature is
// appended to it, and the room is asked to make the signed file the stored file, for everyone (saving.md "When the
// stored file is replaced"). A Participant's signed file must be an addition to the stored file, which the room
// checks too; a file that cannot take an addition is not signed.
import type * as Y from 'yjs';
import type { BlobKey } from '@livedoc/document';
import { PdfLiveChanges, type PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { bakePictures, type ReadPicture } from './download-pdf';
import { replaceHearingRefusal, untilSaved, type PdfStoredRoom } from './pdf-stored-replacement';

/** How a signing went: signed, or why not (signing.md "Errors"). */
export type SignOutcome = 'signed' | 'damaged' | 'changed' | 'not_an_addition' | 'failed';

/** The signature appended to the bake: its bytes, or why there are none. */
export type SignBaked = (
  baked: Uint8Array<ArrayBuffer>,
) => Promise<
  | { readonly ok: true; readonly bytes: Uint8Array<ArrayBuffer> }
  | { readonly ok: false; readonly reason: 'damaged' | 'failed' }
>;

/** (default) How long a signing waits for what was made here to be saved, and how often it looks: as flattening. */
export const SIGN_SAVE_WAIT_MS = 10_000;
export const SIGN_SAVE_STEP_MS = 100;

/** The level signed at: B-B, the signer's own clock (signing.md "Levels"). */
export const SIGNED_LEVEL = 'B-B';

export type PdfSigningDeps = PdfStoredRoom & {
  tabId: string;
  doc: Y.Doc;
  storedFile: BlobKey;
  pages: number;
  engine: Pick<PdfEngine, 'bake'>;
  readPicture?: ReadPicture;
  /** Whether the room holds every change made here. */
  isSaved: () => boolean;
  /** Whether the signer is a Participant, whose signed file must be an addition to the stored file. */
  participant: boolean;
  saveWaitMs?: number;
  saveStepMs?: number;
};

/** Signs the bake with `sign` and makes it the stored file; says how it went. */
export async function signStoredFile(deps: PdfSigningDeps, sign: SignBaked): Promise<SignOutcome> {
  const { doc, tabId } = deps;
  const started = Date.now();
  const refused = (reason: Exclude<SignOutcome, 'signed'>, why: string = reason): SignOutcome => {
    debugLog(`[pdf] sign-refused reason=${reason}`, why);
    return reason;
  };
  const saved = () =>
    untilSaved(
      deps.isSaved,
      deps.saveWaitMs ?? SIGN_SAVE_WAIT_MS,
      deps.saveStepMs ?? SIGN_SAVE_STEP_MS,
    );
  if (!(await saved())) return refused('failed', 'unsaved');
  const update = PdfLiveChanges.encode(doc);
  const baked = await deps.engine.bake(update, await bakePictures(doc, deps.readPicture));
  if (!baked.ok)
    return refused(baked.refusal === 'cannot-append' ? 'damaged' : 'failed', baked.refusal);
  if (deps.participant && baked.kind !== 'addition') return refused('not_an_addition');
  const signed = await sign(baked.bytes);
  if (!signed.ok) return refused(signed.reason);
  const replaced = await replaceHearingRefusal(deps, {
    tabId,
    storedFile: deps.storedFile,
    pages: deps.pages,
    reason: 'signed',
    bytes: signed.bytes,
    at: await PdfLiveChanges.fingerprint(PdfLiveChanges.load([update])),
  });
  if (replaced.outcome === 'stored') {
    debugLog(
      `[pdf] signed level=${SIGNED_LEVEL} bytes=${signed.bytes.byteLength} ms=${Date.now() - started}`,
    );
    return 'signed';
  }
  if (replaced.outcome !== 'refused') return refused('failed', replaced.outcome);
  const { refusal } = replaced;
  if (refusal === 'live_changes_moved' || refusal === 'stored_file_changed')
    return refused('changed', refusal);
  if (refusal === 'not_an_addition') return refused('not_an_addition');
  return refused('failed', refusal ?? 'unknown');
}

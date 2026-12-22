// Signing with a certificate (docs/specs/035-pdf-documents/signing.md "Certificate signatures"): what is signed is the
// bake, the stored file with every live change written in, once the room holds what was made here; the signature is
// appended to it, and the room is asked to make the signed file the stored file, for everyone (saving.md "When the
// stored file is replaced"). A Participant's signed file must be an addition to the stored file, and the room bakes the
// live changes itself to check it ("The signed file is checked by the room"): the mark faces the bake reads are stored
// for the document first, by their keys. A file that cannot take an addition is not signed.
import type * as Y from 'yjs';
import { isBlobKey, type BlobKey } from '@livedoc/document';
import {
  PdfLiveChanges,
  replaceHearingRefusal,
  untilSaved,
  type PdfEngine,
  type PdfStoredRoom,
} from '@livedoc/pdf-documents';
import type { MarkFaceSource } from '@livedoc/pdf-documents/mark-face-files';
import type { Signed } from '@livedoc/pdf-documents/signing';
import { debugLog } from '@/lib/debug-log';
import { bakePictures, type ReadPicture } from './download-pdf';

/** How a signing went: signed, or why not (signing.md "Errors"). */
export type SignOutcome =
  | 'signed'
  | 'damaged'
  | 'no_answer'
  | 'no_revocation'
  | 'changed'
  | 'not_an_addition'
  | 'not_the_bake'
  | 'not_a_signature'
  | 'cannot_check_size'
  | 'cannot_check_protected'
  | 'cannot_check_calculated'
  | 'failed';

/** The room's refusals a signing says by name; any other is a failure. */
const NAMED_REFUSALS = [
  'not_an_addition',
  'not_the_bake',
  'not_a_signature',
  'cannot_check_size',
  'cannot_check_protected',
  'cannot_check_calculated',
] as const satisfies readonly SignOutcome[];

const loadFaceFiles = () => import('@livedoc/pdf-documents/mark-face-files');

/** The signature appended to the bake: its bytes, or why there are none. */
export type SignBaked = (baked: Uint8Array<ArrayBuffer>) => Promise<Signed>;

/** (default) How long a signing waits for what was made here to be saved, and how often it looks: as flattening. */
export const SIGN_SAVE_WAIT_MS = 10_000;
export const SIGN_SAVE_STEP_MS = 100;

export type PdfSigningDeps = PdfStoredRoom & {
  tabId: string;
  doc: Y.Doc;
  storedFile: BlobKey;
  pages: number;
  engine: Pick<PdfEngine, 'bake'>;
  readPicture?: ReadPicture;
  /** Whether the room holds every change made here. */
  isSaved: () => boolean;
  /** Whether the signer is a Participant, whose signed file must begin with the bake the room makes too. */
  participant: boolean;
  /** A mark face's file, for the room; the app's own asset unless a test hands another. */
  readFace?: MarkFaceSource;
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
  // A signature changes the file: one nobody else changed is baked claiming no conformance (saving.md "Conformance
  // claims"), as the room bakes it to check.
  const baked = await deps.engine.bake(update, await bakePictures(update, deps.readPicture), {
    unclaimed: true,
  });
  if (!baked.ok)
    return refused(baked.refusal === 'cannot-append' ? 'damaged' : 'failed', baked.refusal);
  // A rewrite the live changes ask for (a page turned, a text box edited) the room bakes too, and compares; any other
  // is a file only an Editor may write anew (signing.md "The signed file is checked by the room").
  if (deps.participant && baked.kind === 'rewrite' && !PdfLiveChanges.rewrites(doc))
    return refused('not_an_addition');
  if (deps.participant && !(await storeFaces(deps, update, baked.boxFaces)))
    return refused('failed', 'faces');
  const signed = await sign(baked.bytes);
  if (!signed.ok) {
    // Verification information after signing with none to add: nothing is replaced, and it is said as missing.
    if (signed.reason === 'no_revocation') {
      debugLog(`[pdf] verification-missing count=${signed.missing}`);
      return 'no_revocation';
    }
    // The authority not answering is said as a time stamp's failure: Sign without it is the person's to choose.
    if (signed.reason !== 'no_answer') return refused(signed.reason);
    debugLog('[pdf] time-stamp-failed reason=no_answer');
    return 'no_answer';
  }
  const replaced = await replaceHearingRefusal(deps, {
    tabId,
    storedFile: deps.storedFile,
    pages: deps.pages,
    reason: 'signed',
    bytes: signed.bytes,
    at: await PdfLiveChanges.fingerprint(PdfLiveChanges.load([update])),
  });
  if (replaced.outcome === 'stored') {
    const bytesAndTime = `bytes=${signed.bytes.byteLength} ms=${Date.now() - started}`;
    // A time stamp alone is said as one (signing.md "Telemetry and observability"), a signature by its level.
    // Verification information after signing is said by what it added alone.
    if (signed.level !== 'verification')
      debugLog(
        signed.level === 'time-stamp'
          ? `[pdf] time-stamped ${bytesAndTime}`
          : `[pdf] signed level=${signed.level} ${bytesAndTime}`,
      );
    // Verification information, where it was asked for (signing.md "Fingerprints of time stamps").
    const gathered = signed.verification;
    if (gathered && gathered.ocsp + gathered.crls > 0)
      debugLog(`[pdf] verification-added ocsp=${gathered.ocsp} crls=${gathered.crls}`);
    else if (gathered) debugLog(`[pdf] verification-missing count=${gathered.missing}`);
    return 'signed';
  }
  if (replaced.outcome !== 'refused') return refused('failed', replaced.outcome);
  const { refusal } = replaced;
  if (refusal === 'live_changes_moved' || refusal === 'stored_file_changed')
    return refused('changed', refusal);
  const named = NAMED_REFUSALS.find((name) => name === refusal);
  return named ? refused(named) : refused('failed', refusal ?? 'unknown');
}

/**
 * Stores, for the document, each face file a bake of the live changes reads (its marks', and those its text boxes
 * were set in, `boxFaces`), under the key the room takes it by (signing.md "The signed file is checked by the room");
 * false where one could not be.
 */
async function storeFaces(
  deps: PdfSigningDeps,
  update: Uint8Array,
  boxFaces: readonly string[],
): Promise<boolean> {
  const { MARK_FACE_HASHES, fetchMarkFace, markFaceFilesOfMarks } = await loadFaceFiles();
  const marked = await markFaceFilesOfMarks(PdfLiveChanges.marks(PdfLiveChanges.load([update])));
  if (!marked) return false;
  const files = [...new Set([...marked, ...boxFaces])];
  const read = deps.readFace ?? fetchMarkFace;
  try {
    for (const file of files) {
      const key = MARK_FACE_HASHES[file];
      if (!key || !isBlobKey(key)) return false;
      await deps.store(key, await read(file));
    }
  } catch (error) {
    debugLog('[pdf] sign-faces-failed', error instanceof Error ? error.name : 'unknown');
    return false;
  }
  if (files.length > 0) debugLog(`[pdf] sign-faces-stored count=${files.length}`);
  return true;
}

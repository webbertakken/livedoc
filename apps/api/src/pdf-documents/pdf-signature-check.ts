// The check of a Participant's signed file (docs/specs/035-pdf-documents/signing.md "The signed file is checked by the
// room"; live-editing-and-storage.md "Replacing the stored file"): the live changes the room holds are baked over the
// stored file, as the browser does, from the document's own blobs; the signed file must begin with that bake byte for
// byte, and what follows it must be a signature and nothing else. The PDF reader bakes and judges (pdf-reader/).
import type { BlobKey } from '@livedoc/document';
import { PDF_PARTICIPANT_SIGNING_MAX_BYTES, PdfLiveChanges } from '@livedoc/pdf-documents';
import { documentOwnerBlob } from '../db/blobs';
import { askPdfReader, objectOfBlob } from '../pdf-reader/ask-reader';
import type { PdfAsker } from '../pdf-reader/reader-time';
import type { DocumentEnv } from '../types';

/** Why the room refused a Participant's signed file (live-editing-and-storage.md "Replacing the stored file"). */
export type SignatureCheckRefusal =
  | 'not_the_bake'
  | 'not_a_signature'
  /** Too large, or too much for the PDF reader in another way. */
  | 'cannot_check_size'
  | 'cannot_check_protected'
  | 'cannot_check_calculated';

export type SignatureChecked =
  | { readonly ok: true }
  | { readonly ok: false; readonly refusal: SignatureCheckRefusal; readonly found: string };

export type SignatureCheckAsked = {
  readonly env: DocumentEnv;
  readonly documentId: string;
  /** The stored file, as the tab's row names it. */
  readonly stored: { readonly blob: BlobKey; readonly size: number };
  /** The signed file, as the document's owner holds it. */
  readonly signed: { readonly object: string; readonly size: number };
  /** The live changes the room holds. */
  readonly liveChanges: ReturnType<typeof PdfLiveChanges.load>;
  /** Who signs, whom the check's time is counted for. */
  readonly asker: PdfAsker;
};

const JUDGED = new Set<string>([
  'not_the_bake',
  'not_a_signature',
  'cannot_check_protected',
  'cannot_check_calculated',
]);
const isJudged = (refusal: string): refusal is SignatureCheckRefusal => JUDGED.has(refusal);

/** Checks a Participant's signed file against the bake; says why not, and what was found, by name. */
export async function checkParticipantSignature(
  asked: SignatureCheckAsked,
): Promise<SignatureChecked> {
  const { env, documentId, stored, signed } = asked;
  const started = Date.now();
  const refused = (refusal: SignatureCheckRefusal, found: string): SignatureChecked => {
    console.warn(`[pdf] signature-check-refused reason=${refusal} found=${found}`);
    return { ok: false, refusal, found };
  };
  if (stored.size > PDF_PARTICIPANT_SIGNING_MAX_BYTES)
    return refused('cannot_check_size', `bytes-${stored.size}`);
  const held = await documentOwnerBlob(env, documentId, stored.blob);
  if (!held) return refused('not_the_bake', 'stored-file-missing');
  const files = {
    stored: { blob: stored.blob, object: held.object },
    state: PdfLiveChanges.encode(asked.liveChanges),
    objectOf: objectOfBlob(env, documentId),
  };
  const judged = await askPdfReader(
    env,
    { blob: stored.blob, asker: asked.asker, work: 'read' },
    (reader) => reader.signature(files, signed),
  );
  if (!judged.ok)
    return isJudged(judged.refusal)
      ? refused(judged.refusal, judged.found)
      : refused('cannot_check_size', judged.refusal);
  console.log(`[pdf] signature-checked bytes=${signed.size} ms=${Date.now() - started}`);
  return { ok: true };
}

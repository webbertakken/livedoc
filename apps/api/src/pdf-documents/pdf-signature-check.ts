// The room's check of a Participant's signed file (docs/specs/035-pdf-documents/signing.md "The signed file is checked
// by the room"; live-editing-and-storage.md "Replacing the stored file"): the room bakes the live changes it holds
// over the stored file, as the browser does, from the document's own blobs; the signed file must begin with that bake
// byte for byte, and what follows it must be a signature and nothing else. The engine's writer, its typesetter and
// the judge load only here, on the signing path.
import { blobKeyOf, type BlobKey } from '@livedoc/document';
import {
  PDF_PARTICIPANT_SIGNING_MAX_BYTES,
  PDF_SIGNATURE_ADDITION_MAX_BYTES,
  type PdfLiveChanges,
} from '@livedoc/pdf-documents';
import { readBlob } from '../blob-store/blob-store';
import type { DocumentEnv } from '../types';
import { isAdditionTo } from './pdf-addition';
import { bakeInRoom, documentBlobBytes } from './pdf-room-bake';

/** Why the room refused a Participant's signed file (live-editing-and-storage.md "Replacing the stored file"). */
export type SignatureCheckRefusal =
  | 'not_the_bake'
  | 'not_a_signature'
  | 'cannot_check_size'
  | 'cannot_check_protected'
  | 'cannot_check_calculated';

export type SignatureChecked =
  | { readonly ok: true }
  | { readonly ok: false; readonly refusal: SignatureCheckRefusal; readonly found: string };

export type SignatureCheckAsked = {
  readonly env: DocumentEnv & { readonly FILES: R2Bucket };
  readonly documentId: string;
  /** The stored file, as the tab's row names it. */
  readonly stored: { readonly blob: BlobKey; readonly size: number };
  /** The signed file, as the document's owner holds it. */
  readonly signed: { readonly object: string; readonly size: number };
  /** The live changes the room holds. */
  readonly liveChanges: ReturnType<typeof PdfLiveChanges.load>;
};

/** Checks a Participant's signed file against the room's own bake; says why not, and what was found, by name. */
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
  const storedBytes = await documentBlobBytes(env, documentId, stored.blob);
  if (!storedBytes) return refused('not_the_bake', 'stored-file-missing');
  const baked = await bakeInRoom(env, documentId, storedBytes, asked.liveChanges, {
    unclaimed: true,
  });
  const { judgeSignatureTail } = await import('@livedoc/pdf-documents/room');
  if (!baked.ok) {
    if (baked.refusal === 'protected') return refused('cannot_check_protected', 'encrypt');
    if (baked.refusal === 'calculated') return refused('cannot_check_calculated', 'reckons');
    return refused('not_the_bake', baked.refusal);
  }
  const bake = baked.bytes;
  const head = { blob: await blobKeyOf(bake), size: bake.byteLength };
  if (!(await isAdditionTo(env.FILES, signed, head))) return refused('not_the_bake', 'prefix');
  const tailSize = signed.size - bake.byteLength;
  if (tailSize > PDF_SIGNATURE_ADDITION_MAX_BYTES) return refused('not_a_signature', 'too-large');
  const tailBody = await readBlob(env.FILES, signed.object, {
    offset: bake.byteLength,
    length: tailSize,
  });
  if (!tailBody) return refused('not_a_signature', 'tail-missing');
  const judged = await judgeSignatureTail(
    bake,
    new Uint8Array(await new Response(tailBody).arrayBuffer()),
  );
  if (!judged.ok) return refused('not_a_signature', judged.found);
  console.log(`[pdf] signature-checked bytes=${signed.size} ms=${Date.now() - started}`);
  return { ok: true };
}

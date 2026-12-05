// The room's check of a Participant's signed file (docs/specs/035-pdf-documents/signing.md "The signed file is checked
// by the room"; live-editing-and-storage.md "Replacing the stored file"): the room bakes the live changes it holds
// over the stored file, as the browser does, from the document's own blobs; the signed file must begin with that bake
// byte for byte, and what follows it must be a signature and nothing else. The engine's writer, its typesetter and
// the judge load only here, on the signing path.
import { blobKeyOf, type BlobKey } from '@livedoc/document';
import {
  PDF_PARTICIPANT_SIGNING_MAX_BYTES,
  PDF_SIGNATURE_ADDITION_MAX_BYTES,
  pdfDigest,
  PdfLiveChanges,
} from '@livedoc/pdf-documents';
import { readBlob } from '../blob-store/blob-store';
import { documentOwnerBlob } from '../db/blobs';
import type { DocumentEnv } from '../types';
import { isAdditionTo } from './pdf-addition';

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

async function bytesOf(
  env: SignatureCheckAsked['env'],
  documentId: string,
  key: string,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const held = await documentOwnerBlob(env, documentId, key as BlobKey);
  const body = held ? await readBlob(env.FILES, held.object, null) : null;
  return body ? new Uint8Array(await new Response(body).arrayBuffer()) : null;
}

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
  const storedBytes = await bytesOf(env, documentId, stored.blob);
  if (!storedBytes) return refused('not_the_bake', 'stored-file-missing');
  const pictures = new Map<string, Uint8Array>();
  for (const key of pdfDigest(asked.liveChanges).blobKeys) {
    const bytes = await bytesOf(env, documentId, key);
    if (bytes) pictures.set(key, bytes);
  }
  const { roomBake, judgeSignatureTail, roomFaces } = await import('@livedoc/pdf-documents/room');
  // A face is taken only where LiveDoc ships it: its key is its SHA-256, which the blob store holds it to.
  const faces = roomFaces((key) => bytesOf(env, documentId, key));
  // The shaper as a Worker loads it, its binary handed to it; where it is none (Node), its own way.
  const { workerHarfBuzz: harfbuzz } = await import('@livedoc/pdf-documents/worker-harfbuzz');
  // The reader as a Worker starts it, started only by a bake that holds an edited text box (editing-text.md "In the
  // file"); under Node's tests, the reader from the dependency (src/test-worker-reader.ts).
  const { workerReader: reader } = await import('@livedoc/pdf-documents/worker-reader');
  const baked = await roomBake({
    stored: storedBytes,
    liveChanges: PdfLiveChanges.encode(asked.liveChanges),
    pictures,
    faces,
    harfbuzz,
    reader,
    log: (line) => console.log(line),
  });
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

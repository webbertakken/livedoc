// The room's own bake of a PDF tab's live changes over its stored file, as the browser makes it (docs/specs/035-pdf-
// documents/signing.md "The signed file is checked by the room"; agents.md "What a view reads"): the pictures and the
// mark faces from the document's own blobs, the shaper and the reader as a Worker starts them. Loaded on the paths
// that bake: a Participant's signature checked, an agent's view.
import type { BlobKey } from '@livedoc/document';
import { pdfDigest, PdfLiveChanges } from '@livedoc/pdf-documents';
import type { RoomBake } from '@livedoc/pdf-documents/room';
import { readBlob } from '../blob-store/blob-store';
import { documentOwnerBlob } from '../db/blobs';
import type { DocumentEnv } from '../types';

export type FilesEnv = DocumentEnv & { readonly FILES: R2Bucket };

/** A blob the document's owner holds, its bytes whole; null where none is held. */
export async function documentBlobBytes(
  env: FilesEnv,
  documentId: string,
  key: string,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const held = await documentOwnerBlob(env, documentId, key as BlobKey);
  const body = held ? await readBlob(env.FILES, held.object, null) : null;
  return body ? new Uint8Array(await new Response(body).arrayBuffer()) : null;
}

/** The room's bake of `liveChanges` over `stored`, refused by name where it cannot be made here. */
export async function bakeInRoom(
  env: FilesEnv,
  documentId: string,
  stored: Uint8Array<ArrayBuffer>,
  liveChanges: ReturnType<typeof PdfLiveChanges.load>,
  /** For a signature: a file nobody changed is baked claiming no conformance (saving.md "Conformance claims"). */
  { unclaimed = false }: { readonly unclaimed?: boolean } = {},
): Promise<RoomBake> {
  const pictures = new Map<string, Uint8Array>();
  for (const key of pdfDigest(liveChanges).blobKeys) {
    const bytes = await documentBlobBytes(env, documentId, key);
    if (bytes) pictures.set(key, bytes);
  }
  const { roomBake, roomFaces } = await import('@livedoc/pdf-documents/room');
  // A face is taken only where LiveDoc ships it: its key is its SHA-256, which the blob store holds it to.
  const faces = roomFaces((key) => documentBlobBytes(env, documentId, key));
  // The shaper as a Worker loads it, its binary handed to it; where it is none (Node), its own way.
  const { workerHarfBuzz: harfbuzz } = await import('@livedoc/pdf-documents/worker-harfbuzz');
  // The reader as a Worker starts it, started only by a bake that holds an edited text box (editing-text.md "In the
  // file"); under Node's tests, the reader from the dependency (src/test-worker-reader.ts).
  const { workerReader: reader } = await import('@livedoc/pdf-documents/worker-reader');
  return roomBake({
    stored,
    liveChanges: PdfLiveChanges.encode(liveChanges),
    pictures,
    faces,
    harfbuzz,
    reader,
    unclaimed,
    log: (line) => console.log(line),
  });
}

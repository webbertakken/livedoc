// A PDF document's file as the command line writes it (docs/specs/035-pdf-documents/files-print-and-sync.md
// "Repository sync"): its live changes and the revision they hold, read together, the stored file they stand on, and
// the room's own bake of the two on this machine, so it writes the bytes a browser writes, its mark faces from the
// document's blobs or LiveDoc's own host. Unchanged, the stored file itself; a bake the command line cannot make
// (protected, a form that reckons, a picture the document's blobs or a face the host do not hold), the stored file,
// saying how many changes it lacks.

import type { VerbContext } from '@livedoc/agent-verbs';
import { ApiError } from '@livedoc/api-client';
import { PDF_STORED_FILE_HEADER, revOfEtag } from '@livedoc/api-schema';
import { blobKeyOf, isBlobKey, type BlobKey } from '@livedoc/document';
import { pdfDigest, PdfLiveChanges } from '@livedoc/pdf-documents';
import type { NativeTabRef } from './native-adapter';

/** What was written: the bake, the stored file unchanged, or the stored file lacking `lacks` changes. */
export type PdfBakeRead = {
  kind: 'baked' | 'unchanged' | 'unbaked';
  bytes: Uint8Array<ArrayBuffer>;
  rev: number;
  /** The stored file the live changes stand on, as the tab names it, and its bytes. */
  stored: BlobKey;
  storedBytes: Uint8Array<ArrayBuffer>;
  /** The live changes as one update, read at `rev`. */
  state: Uint8Array;
  /** How many changes in LiveDoc the bytes do not hold (0 but where `unbaked`). */
  lacks: number;
  /** Why the bake was not made, where `unbaked`; else null. */
  refusal: string | null;
};

const documentPath = ({ documentId }: NativeTabRef) =>
  `/documents/${encodeURIComponent(documentId)}`;

// A read that cannot be recorded, or stands on a file the tab no longer names: a failure of this read, never a guess.
function failed(ctx: VerbContext, ref: NativeTabRef, error: string, status = 502): never {
  ctx.log(`native-${error.replace(/_/g, '-')} ${ref.documentId}`);
  throw new ApiError(status, JSON.stringify({ error }));
}

/** A blob the document holds, or null where it holds none by that key. */
async function blobOf(
  ctx: VerbContext,
  ref: NativeTabRef,
  key: string,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const res = await ctx.api.fetch(`${documentPath(ref)}/files/${key}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new ApiError(res.status, await res.text());
  return new Uint8Array(await res.arrayBuffer());
}

/**
 * A mark face by its key, from LiveDoc's own host (files-print-and-sync.md "Repository sync", The mark faces), kept
 * only when its bytes hash to its key; null where the host does not answer it, or answers other bytes.
 */
async function hostFace(ctx: VerbContext, key: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const res = await ctx.api.fetch(`/pdf/faces/${key}`);
  if (!res.ok) {
    ctx.log(`pdf-face-unanswered ${key.slice(0, 8)} status=${res.status}`);
    return null;
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  if ((await blobKeyOf(bytes)) === key) return bytes;
  ctx.log(`pdf-face-mismatch ${key.slice(0, 8)}`);
  return null;
}

/** How many changes the live changes hold (default): marks, field values, pages removed, pages turned and text boxes
 *  edited. */
export function changeCountOf(state: Uint8Array): number {
  const doc = PdfLiveChanges.load([state]);
  return (
    PdfLiveChanges.marks(doc).length +
    PdfLiveChanges.fieldValues(doc).length +
    PdfLiveChanges.removed(doc).size +
    PdfLiveChanges.pageTurns(doc).size +
    PdfLiveChanges.textBoxEdits(doc).length
  );
}

/** The tab's live changes and their revision, read together, and the stored file they stand on. */
export async function readPdfState(ctx: VerbContext, ref: NativeTabRef) {
  const res = await ctx.api.fetch(
    `${documentPath(ref)}/pdf-documents/${encodeURIComponent(ref.tabId)}/state`,
  );
  if (!res.ok) throw new ApiError(res.status, await res.text());
  const rev = revOfEtag(res.headers.get('ETag'));
  if (rev === null) return failed(ctx, ref, 'native_no_revision');
  const stored = res.headers.get(PDF_STORED_FILE_HEADER);
  if (!isBlobKey(stored)) return failed(ctx, ref, 'native_no_stored_file');
  const state = new Uint8Array(await res.arrayBuffer());
  // The state names the file it stands on once a change was made: a replacement between the two reads moved it.
  const on = PdfLiveChanges.stored(PdfLiveChanges.load([state]));
  if (on && on.blob !== stored) return failed(ctx, ref, 'native_state_moved', 409);
  return { rev, stored, state };
}

/** The bytes the tab's file holds now, as the command line writes them. */
export async function readPdfBake(ctx: VerbContext, ref: NativeTabRef): Promise<PdfBakeRead> {
  const { rev, stored, state } = await readPdfState(ctx, ref);
  const storedBytes = await blobOf(ctx, ref, stored);
  if (!storedBytes) return failed(ctx, ref, 'native_stored_file_missing');
  const read = { rev, stored, storedBytes, state };
  const changes = PdfLiveChanges.load([state]);
  if (PdfLiveChanges.isEmpty(changes))
    return { kind: 'unchanged', bytes: storedBytes, ...read, lacks: 0, refusal: null };
  const pictures = new Map<string, Uint8Array>();
  for (const key of pdfDigest(changes).blobKeys) {
    const bytes = await blobOf(ctx, ref, key);
    if (bytes) pictures.set(key, bytes);
  }
  const { roomBake, roomFaces } = await import('@livedoc/pdf-documents/room');
  // The reader from the package's own dependency, started only for an edited text box (CLI54).
  const { nodeReader } = await import('@livedoc/pdf-documents/node-reader');
  const started = Date.now();
  const baked = await roomBake({
    stored: storedBytes,
    liveChanges: state,
    pictures,
    // A face the document's blobs hold first, else the host's (the keys MARK_FACE_HASHES names alone).
    faces: roomFaces(async (key) => (await blobOf(ctx, ref, key)) ?? hostFace(ctx, key)),
    reader: nodeReader,
    log: ctx.log,
  });
  if (!baked.ok) {
    const lacks = changeCountOf(state);
    ctx.log(`pdf-bake-refused ${ref.documentId} reason=${baked.refusal} lacks=${lacks}`);
    return { kind: 'unbaked', bytes: storedBytes, ...read, lacks, refusal: baked.refusal };
  }
  ctx.log(`pdf-baked ${ref.documentId} bytes=${baked.bytes.byteLength} ms=${Date.now() - started}`);
  return { kind: 'baked', bytes: baked.bytes, ...read, lacks: 0, refusal: null };
}

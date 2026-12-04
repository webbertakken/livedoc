// Whether a signed file is an addition to the stored file (docs/specs/035-pdf-documents/signing.md "Certificate
// signatures": the signed file is checked by the room; live-editing-and-storage.md "Replacing the stored file":
// `not_an_addition`): its first bytes are the stored file's, byte for byte. A blob's key is the SHA-256 of its bytes,
// so the new file's first `size` bytes hash to the stored file's key. Read as a stream, never held whole.
import type { BlobKey } from '@livedoc/document';
import { readBlob } from '../blob-store/blob-store';

/** A digest taken as bytes are written to it: the Workers runtime's `crypto.DigestStream`. */
export type DigestWriter = WritableStream<ArrayBufferView | ArrayBuffer> & {
  readonly digest: Promise<ArrayBuffer>;
};
export type DigestStreamMaker = new (algorithm: 'SHA-256') => DigestWriter;

const hex = (bytes: ArrayBuffer): string =>
  Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');

/** The runtime's digest stream, where it has one (Workers); absent in Node, where the bytes are read whole. */
const runtimeDigestStream = (): DigestStreamMaker | undefined =>
  (crypto as unknown as { DigestStream?: DigestStreamMaker }).DigestStream;

async function sha256Of(body: ReadableStream, Digest = runtimeDigestStream()): Promise<string> {
  if (!Digest)
    return hex(await crypto.subtle.digest('SHA-256', await new Response(body).arrayBuffer()));
  const digest = new Digest('SHA-256');
  await body.pipeTo(digest);
  return hex(await digest.digest);
}

/** Whether the object `signed` (of `signedSize` bytes) begins with the stored file `stored`. */
export async function isAdditionTo(
  bucket: R2Bucket,
  signed: { readonly object: string; readonly size: number },
  stored: { readonly blob: BlobKey; readonly size: number },
  Digest?: DigestStreamMaker,
): Promise<boolean> {
  if (signed.size <= stored.size) return false;
  const head = await readBlob(bucket, signed.object, { offset: 0, length: stored.size });
  if (!head) return false;
  return (await sha256Of(head, Digest ?? runtimeDigestStream())) === stored.blob;
}

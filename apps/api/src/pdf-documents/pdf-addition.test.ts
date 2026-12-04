// signing.md "Certificate signatures": the room checks a Participant's signed file is an addition to the stored file
// (live-editing-and-storage.md "Replacing the stored file": `not_an_addition`), reading its first bytes as a stream,
// through the runtime's digest stream where it has one.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { blobKeyOf, type BlobKey } from '@livedoc/document';
import { testFilesBucket } from '../blob-store/test-files-bucket';
import { isAdditionTo, type DigestWriter } from './pdf-addition';

const bytesOf = (text: string) => Uint8Array.from(new TextEncoder().encode(text));
const STORED = bytesOf('%PDF-1.7\nas it came\n%%EOF\n');
const SIGNED = bytesOf('%PDF-1.7\nas it came\n%%EOF\nsigned\n%%EOF\n');
const OTHER = bytesOf('%PDF-1.7\nwritten anew, as long\n%%EOF\n');

/** A digest stream as the Workers runtime has it, over Node's hash. */
class NodeDigestStream
  extends WritableStream<ArrayBufferView | ArrayBuffer>
  implements DigestWriter
{
  readonly digest: Promise<ArrayBuffer>;
  constructor(_algorithm: 'SHA-256') {
    const hash = createHash('sha256');
    let done: (digest: ArrayBuffer) => void = () => {};
    const digest = new Promise<ArrayBuffer>((resolve) => {
      done = resolve;
    });
    super({
      write: (chunk) =>
        void hash.update(
          chunk instanceof ArrayBuffer ? new Uint8Array(chunk) : (chunk as Uint8Array),
        ),
      close: () => done(new Uint8Array(hash.digest()).buffer),
    });
    this.digest = digest;
  }
}

async function held(bytes: Uint8Array<ArrayBuffer>, bucket: R2Bucket) {
  const key = await blobKeyOf(bytes);
  await bucket.put(key, bytes, { sha256: key });
  return { object: key, size: bytes.byteLength, key };
}

describe('isAdditionTo', () => {
  it.each([
    ['read whole', undefined],
    ['through a digest stream', NodeDigestStream],
  ])('tells an addition from a file written anew, %s', async (_how, Digest) => {
    const bucket = testFilesBucket();
    const stored = { blob: (await blobKeyOf(STORED)) as BlobKey, size: STORED.byteLength };
    const signed = await held(SIGNED, bucket);
    const other = await held(OTHER, bucket);
    expect(await isAdditionTo(bucket, signed, stored, Digest)).toBe(true);
    expect(await isAdditionTo(bucket, other, stored, Digest)).toBe(false);
    // No longer than the stored file, or not there at all, is no addition.
    expect(
      await isAdditionTo(
        bucket,
        { object: signed.object, size: STORED.byteLength },
        stored,
        Digest,
      ),
    ).toBe(false);
    expect(
      await isAdditionTo(bucket, { object: 'gone', size: SIGNED.byteLength }, stored, Digest),
    ).toBe(false);
  });
});

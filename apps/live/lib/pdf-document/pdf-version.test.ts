// docs/specs/035-pdf-documents/signing.md "The signatures panel": View signed version reads the stored file's first
// bytes, as many as the signature covers, in this browser; nothing of now reaches it, and nothing is sent.
import { describe, expect, it } from 'vitest';
import { blobKeyOf } from '@livedoc/document';
import { PdfLiveChanges, type FileSignature } from '@livedoc/pdf-documents';
import { pdfVersionOf, signedVersionBytes } from './pdf-version';

const SCOPE = { ownerId: 'owner', documentId: 'doc', tabId: 'tab', shareCode: null };
const signature = (signedBytes: number | null): FileSignature =>
  ({ signedBytes, covers: signedBytes === null ? 'unknown' : 'earlier-state' }) as FileSignature;

describe('a signed version’s bytes', () => {
  const stored = Uint8Array.from([1, 2, 3, 4, 5, 6]);

  it('are the stored file’s first bytes, as many as the signature covers, copied', () => {
    const bytes = signedVersionBytes(stored, signature(4));
    expect(bytes).toEqual(Uint8Array.from([1, 2, 3, 4]));
    bytes![0] = 9;
    expect(stored[0]).toBe(1);
  });

  it('are the whole stored file for a signature that covers it all', () => {
    expect(signedVersionBytes(stored, signature(6))).toEqual(stored);
  });

  it('are none where the covering cannot be said, or passes the stored file', () => {
    expect(signedVersionBytes(stored, signature(null))).toBeNull();
    expect(signedVersionBytes(stored, signature(7))).toBeNull();
    expect(signedVersionBytes(stored, signature(0))).toBeNull();
  });
});

describe('a version a surface reads', () => {
  const bytes = Uint8Array.from([37, 80, 68, 70]);

  it('names a stored file of the bytes’ digest, with no live changes', async () => {
    const version = pdfVersionOf(bytes);
    const read = await version.deps.loadState(SCOPE);
    expect(read.storedFile).toBe(await blobKeyOf(bytes.slice()));
    const doc = PdfLiveChanges.load([read.update]);
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
    expect(read.stateVector).toEqual(PdfLiveChanges.stateVectorOf(read.update));
  });

  it('reads a fresh copy of its bytes each time, whatever key is asked', async () => {
    const version = pdfVersionOf(bytes);
    const read = await version.deps.loadState(SCOPE);
    const first = await version.deps.readBlob(SCOPE, read.storedFile);
    const second = await version.deps.readBlob(SCOPE, read.storedFile);
    expect(first).toEqual(bytes);
    expect(first).not.toBe(second);
    expect(first.buffer).not.toBe(bytes.buffer);
  });

  it('binds to nothing: what is changed in it stays in its surface, and it is saved', async () => {
    const version = pdfVersionOf(bytes);
    const bound = await version.bind(await version.deps.loadState(SCOPE));
    expect(bound.saveStatus).toBeNull();
    expect(bound.isSaved()).toBe(true);
    expect(bound.unconfirmed()).toEqual([]);
  });
});

// Bytes kept for an owner (docs/specs/006-document/blob-store.md "Getting bytes in"): the key claimed before the first
// byte, the bytes stored against it, and the claim marked held. A row held meanwhile (the same bytes sent twice, or a
// row given with a copy) keeps its own object, and these bytes are then no row's and go.
import type { BlobKey } from '@livedoc/document';
import { claimBlob, markBlobStored } from '../db';
import { filesAllowance } from './allowance';
import { deleteUnnamedObjects } from './blob-retention';
import { storeBlob } from './blob-store';
import type { Env } from '../types';

export type BlobKeeping = {
  readonly env: Pick<Env, 'DB' | 'FILE_MAX_BYTES_PER_OWNER' | 'FILE_MAX_BYTES_PER_GUEST'>;
  readonly bucket: R2Bucket;
  readonly ownerId: string;
  readonly key: BlobKey;
  /** The document the bytes come for, for the log; null where none. */
  readonly documentId: string | null;
};

/**
 * What keeping the bytes came to: stored now, held already by a row that ended first, no room for them, or refused by
 * storage.
 */
export type BlobKept = 'stored' | 'held' | 'usage_exceeded' | 'key_mismatch' | 'store_failed';

/** Keeps `size` bytes read from `body` as the owner's blob named `key`. */
export async function keepBlob(
  { env, bucket, ownerId, key, documentId }: BlobKeeping,
  size: number,
  body: ReadableStream,
): Promise<BlobKept> {
  const allowance = filesAllowance(env, ownerId);
  const object = await claimBlob(env, ownerId, key, size, allowance, Date.now());
  if (object === null) return 'usage_exceeded';
  const outcome = await storeBlob(bucket, object, key, body);
  if (outcome !== 'stored') return outcome;
  if (!(await markBlobStored(env, ownerId, key, size, Date.now()))) {
    await deleteUnnamedObjects({ DB: env.DB, FILES: bucket }, bucket, [object]);
    console.info(
      `[blob-store] upload-superseded document=${documentId ?? '-'} key=${key.slice(0, 8)}`,
    );
    return 'held';
  }
  return 'stored';
}

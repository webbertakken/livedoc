// What an owner holds in the blob store (docs/specs/006-document/blob-store.md "Where the bytes live"): a row per
// owner and key, naming the object. A row is a claim until storage has taken and checked the bytes; only a stored
// row is held. The object is named when the row is made and never renamed, so rows move between owners, not bytes.
import type { BlobKey } from '@livedoc/document';
import type { Env } from '../types';

type Db = Pick<Env, 'DB'>;

/** A blob an owner holds: its size and the object its bytes are. */
export type HeldBlob = { readonly size: number; readonly object: string };

/**
 * The object a blob is stored as when an owner claims its key: the owner's id, the key, and a mark of the claim's
 * own. A key claimed again after its blob was swept is therefore another object, never the one being deleted.
 */
export const blobObjectName = (ownerId: string, key: BlobKey, mark: string): string =>
  `${ownerId}/${key}.${mark}`;

const claimMark = (): string => crypto.randomUUID().slice(0, 8);

/** The blob the owner holds under the key, or null: what an upload begins by asking. */
export async function heldBlob(env: Db, ownerId: string, key: BlobKey): Promise<HeldBlob | null> {
  return env.DB.prepare(
    'SELECT size, object FROM blobs WHERE owner_id = ? AND key = ? AND stored_at IS NOT NULL',
  )
    .bind(ownerId, key)
    .first<HeldBlob>();
}

/**
 * The blob a document's owner holds under the key, or null: what a tab of that document may name. One read, whoever
 * the owner is by now (a guest who signed up took their rows with them).
 */
export async function documentOwnerBlob(
  env: Db,
  documentId: string,
  key: BlobKey,
): Promise<HeldBlob | null> {
  return env.DB.prepare(
    `SELECT b.size, b.object FROM documents d JOIN blobs b ON b.owner_id = d.owner_id
      WHERE d.id = ? AND b.key = ? AND b.stored_at IS NOT NULL`,
  )
    .bind(documentId, key)
    .first<HeldBlob>();
}

/** The size of the blob a document's owner holds under the key, or null. */
export async function documentOwnerBlobSize(
  env: Db,
  documentId: string,
  key: BlobKey,
): Promise<number | null> {
  return (await documentOwnerBlob(env, documentId, key))?.size ?? null;
}

const HOUR_MS = 3_600_000;

// What an owner's allowance counts, as SQL on their rows in `blobs`: files held, and files on their way. A claim with no
// upload in parts behind it is one request's, over within the hour, whether its bytes came or not.
const COUNTED = (now: string) => `(stored_at IS NOT NULL OR claimed_at > ${now} - ${HOUR_MS}
    OR EXISTS (SELECT 1 FROM blob_uploads u WHERE u.owner_id = blobs.owner_id AND u.key = blobs.key))`;

/** The bytes an owner's files count now, those on their way too, and `except` left out. */
export async function claimedBlobBytes(
  env: Db,
  ownerId: string,
  except: BlobKey | null,
  now: number,
): Promise<number> {
  const row = await env.DB.prepare(
    `SELECT COALESCE(SUM(size), 0) AS bytes FROM blobs
      WHERE owner_id = ?1 AND key IS NOT ?2 AND ${COUNTED('?3')}`,
  )
    .bind(ownerId, except, now)
    .first<{ bytes: number }>();
  return row!.bytes;
}

/**
 * Claims the key for the owner before the first byte, and answers the object the bytes go to, or null where the size
 * would pass `allowance` (null: none). The claim is counted in the statement that makes it, so files sent at the same
 * moment share what is left. A claim made again (an upload tried again) is the same row, its day renewed and its size
 * never lowered; a key already held keeps its row untouched.
 */
export async function claimBlob(
  env: Db,
  ownerId: string,
  key: BlobKey,
  size: number,
  allowance: number | null,
  now: number,
): Promise<string | null> {
  const [, row] = await env.DB.batch<{ object: string }>([
    env.DB.prepare(
      `INSERT INTO blobs (owner_id, key, size, object, claimed_at)
       SELECT ?1, ?2, ?3, ?4, ?5
        WHERE ?6 IS NULL OR ?3 + (SELECT COALESCE(SUM(size), 0) FROM blobs
                                   WHERE owner_id = ?1 AND key <> ?2 AND ${COUNTED('?5')}) <= ?6
       ON CONFLICT (owner_id, key) DO UPDATE
          SET size = MAX(blobs.size, excluded.size), claimed_at = excluded.claimed_at
        WHERE blobs.stored_at IS NULL`,
    ).bind(ownerId, key, size, blobObjectName(ownerId, key, claimMark()), now, allowance),
    env.DB.prepare(
      `SELECT object FROM blobs
        WHERE owner_id = ?1 AND key = ?2 AND (stored_at IS NOT NULL OR (claimed_at = ?3 AND size >= ?4))`,
    ).bind(ownerId, key, now, size),
  ]);
  return row!.results[0]?.object ?? null;
}

/**
 * The claim is held from now on: storage took the bytes and checked them against the key. False when the row was
 * held already, by an upload that ended first or as a row given meanwhile (blob-gives.ts).
 */
export async function markBlobStored(
  env: Db,
  ownerId: string,
  key: BlobKey,
  size: number,
  now: number,
): Promise<boolean> {
  const res = await env.DB.prepare(
    `UPDATE blobs SET size = ?3, stored_at = ?4
      WHERE owner_id = ?1 AND key = ?2 AND stored_at IS NULL`,
  )
    .bind(ownerId, key, size, now)
    .run();
  return res.meta.changes > 0;
}

/** What an owner is shown of their files ("Usage"): each distinct key once, those on their way never. */
export async function blobUsage(
  env: Db,
  ownerId: string,
): Promise<{ bytes: number; blobs: number }> {
  // An aggregate always answers a row.
  return (await env.DB.prepare(
    `SELECT COALESCE(SUM(size), 0) AS bytes, COUNT(*) AS blobs
       FROM blobs WHERE owner_id = ? AND stored_at IS NOT NULL`,
  )
    .bind(ownerId)
    .first<{ bytes: number; blobs: number }>())!;
}

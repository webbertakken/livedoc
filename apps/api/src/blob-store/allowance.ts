// How many bytes one owner's blobs may count (docs/specs/006-document/blob-store.md "Getting bytes in": "Usage is
// checked before the first byte"). The deployment's, set as the gallery's caps are; unset, there is none.
import { isAccountIdShape } from '@livedoc/api-schema';
import type { BlobKey } from '@livedoc/document';
import { claimedBlobBytes } from '../db/blobs';
import { parsePositiveCap } from '../positive-cap';
import type { Env } from '../types';

type AllowanceVars = Pick<Env, 'FILE_MAX_BYTES_PER_OWNER' | 'FILE_MAX_BYTES_PER_GUEST'>;

/** The owner's allowance, or null where the deployment sets none. A guest's is its own where one is set. */
export function filesAllowance(env: AllowanceVars, ownerId: string): number | null {
  const forOwner = parsePositiveCap(env.FILE_MAX_BYTES_PER_OWNER);
  if (isAccountIdShape(ownerId)) return forOwner;
  return parsePositiveCap(env.FILE_MAX_BYTES_PER_GUEST) ?? forOwner;
}

/**
 * What is left of the owner's allowance, never under zero; null where there is no allowance. Files on their way count
 * too, but for `except`: the file being asked about, which an upload tried again has claimed already.
 */
export async function allowanceLeft(
  env: Pick<Env, 'DB'> & AllowanceVars,
  ownerId: string,
  except: BlobKey | null = null,
): Promise<number | null> {
  const allowance = filesAllowance(env, ownerId);
  if (allowance === null) return null;
  return Math.max(0, allowance - (await claimedBlobBytes(env, ownerId, except, Date.now())));
}

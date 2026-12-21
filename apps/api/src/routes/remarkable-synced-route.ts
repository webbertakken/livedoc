// `GET /api/documents?remarkable=synced` (docs/specs/020-import-export/remarkable-import.md "Folders that sync to the
// tablet"): the caller's own documents of the folders set to sync to the tablet.

import { REMARKABLE_QUERY, REMARKABLE_SYNCED } from '@livedoc/api-schema';
import { listRemarkableSyncedDocuments } from '../db';
import { json } from '../responses';
import type { RouteContext } from './context';

export const REMARKABLE_QUERY_INVALID = 'invalid_remarkable_query';

/** The listing, or null when the request asks no such thing. One read of D1; no document's room is asked. */
export async function answerRemarkableSyncedListing(
  ctx: RouteContext,
  owner: string,
): Promise<Response | null> {
  const asked = ctx.url.searchParams.get(REMARKABLE_QUERY);
  if (asked === null) return null;
  if (asked !== REMARKABLE_SYNCED) {
    console.warn('[remarkable-sync] refused listing', { asked });
    return json({ error: REMARKABLE_QUERY_INVALID }, { status: 400 });
  }
  const listing = await listRemarkableSyncedDocuments(ctx.env, owner);
  console.info(
    `[remarkable-sync] listed documents=${listing.synced.length} truncated=${listing.truncated ? 1 : 0}`,
  );
  return json(listing);
}

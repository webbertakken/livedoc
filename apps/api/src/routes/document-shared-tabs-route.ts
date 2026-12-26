// /api/documents/<id>/shared-tabs — the delete and Take Offline confirmations'
// read (docs/specs/006-document/tab-document-many-to-many.md, "Shared-tab
// notice"): how many of the document's tabs are also in other documents, and how
// many documents, so the user hears that those tabs stay before they act. The
// owner also gets where somebody else can open one of them ("Who else can open a
// tab"), which the Share dialog and the visibility legend say; a teammate does
// not, since it names documents that are the owner's private ones.

import { getDocumentMeta } from '../db';
import { sharedTabsReach, sharedTabsSummary } from '../document-room/shared-tabs-summary';
import { forbidden, json } from '../responses';
import {
  mayDeleteDocument,
  missingDocument,
  ownsDocument,
  requireOwner,
  type DocumentRouteContext,
} from './context';

// Returns null when the request isn't this route.
export async function handleDocumentSharedTabs(
  ctx: DocumentRouteContext,
): Promise<Response | null> {
  const { request, env, segments } = ctx;
  if (segments.length !== 4 || segments[3] !== 'shared-tabs' || request.method !== 'GET') {
    return null;
  }
  // Answered for exactly who may delete the document, in the DELETE's order:
  // 400 with no caller, 404 when missing, 403 without a claim.
  const owner = requireOwner(ctx);
  if (owner instanceof Response) return owner;
  const existing = await getDocumentMeta(env, segments[2]!);
  if (!existing) return missingDocument(ctx, segments[2]!);
  if (!(await mayDeleteDocument(ctx, existing))) return forbidden();
  const sharedTabs = (await ownsDocument(ctx, existing))
    ? await sharedTabsReach(env, existing.id, Date.now())
    : await sharedTabsSummary(env, existing.id);
  return json({ sharedTabs });
}

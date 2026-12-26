// A tab removed from its document, with everything that goes with it: the links scoped to it (their holders leave as
// on a revoke), its comments' words in the document's feed, and its form link, a form it fed pausing. The tab DELETE's,
// a spreadsheet's sheet delete's (docs/specs/029-sheets/sheet-store.md "Changing the workbook") and a restore's, whose
// batch removes the tab row itself (workbook-version-restore.ts).
import { broadcastShareOp } from '../room-client';
import { deleteFormLinksForTab, deleteShareLinksForTab, deleteTabRow, isTabLocked } from '../db';
import { pauseFormsFeeding } from '../forms/form-tab';
import { tabLockedResponse } from '../tab-lock';
import { retractTabComments } from '../timeline';
import type { DocumentRouteContext } from './context';

/**
 * Removes the tab and then `drawings`, the drawing tabs that belong to it. A locked tab is not removed, for no caller
 * (docs/specs/006-document/locked-tabs.md "Deleting"): the refusal to answer, else null. No Trash holds a tab.
 */
export async function removeDocumentTab(
  ctx: DocumentRouteContext,
  documentId: string,
  tabId: string,
  drawings: readonly string[] = [],
): Promise<Response | null> {
  if (await isTabLocked(ctx.env, documentId, tabId))
    return tabLockedResponse({ documentId, tabId }, 'delete');
  for (const id of [tabId, ...drawings]) await removeTab(ctx, documentId, id);
  if (drawings.length > 0)
    console.log(
      `[tab-removal] drawing tabs removed id=${documentId} tab=${tabId} count=${drawings.length}`,
    );
  return null;
}

async function removeTab(
  ctx: DocumentRouteContext,
  documentId: string,
  tabId: string,
): Promise<void> {
  const { env } = ctx;
  // The links scoped to it die with it (docs/specs/013-workspace/tab-scoped-share-links.md), before it, so no
  // request finds a live link to a tab that has gone; their holders leave the editor as on a revoke.
  const revoked = await deleteShareLinksForTab(env, documentId, tabId);
  const removed = await deleteTabRow(env, documentId, tabId);
  await settleRemovedTab(ctx, documentId, tabId, removed, revoked);
}

/** What follows a tab row's removal: its comments' words leave the feed, its revoked links' holders are told, and its
 *  form link goes. `removed` is the tab's data as the removal answered it; `revoked` the links already deleted. */
export async function settleRemovedTab(
  ctx: DocumentRouteContext,
  documentId: string,
  tabId: string,
  removed: string | null,
  revoked: readonly string[],
): Promise<void> {
  const { env } = ctx;
  // Its comments' words leave this document's feed with it (docs/specs/013-workspace/timeline.md §4.3).
  if (removed) ctx.waitUntil?.(retractTabComments(env, documentId, removed));
  for (const code of revoked) {
    ctx.waitUntil?.(broadcastShareOp(env, documentId, { kind: 'share-revoked', code }));
  }
  // A Form tab's link goes with it, and a form whose board or sheet it was stops taking responses (its link kept)
  // (docs/specs/030-forms/forms.md "Publishing and the form link").
  await deleteFormLinksForTab(env, documentId, tabId);
  await pauseFormsFeeding(env, documentId, tabId);
}

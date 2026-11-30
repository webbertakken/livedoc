// /api/documents — document metadata, per-tab content, copy, folder
// assignment, tab linking, comments, share links, the realtime WS
// upgrade. The largest resource: every sub-path
// under a document id lives here.

import { protectedRefusal, protectionCallerOf, sheetDeleteRefusal } from './sheet-protection';
import { getDocument, getDocumentForSave, getDocumentMeta, listSheetHeads } from '../db';
import { conflict, forbidden, json, noContent, notFound } from '../responses';
import { tabEtag } from '@livedoc/api-schema';
import { drawingTabIdsOf, listedTabs } from '@livedoc/document';
import { grantedTab, recordTabRead } from './granted-tab';
import { handleDocumentShareRoutes } from './document-share-routes';
import { handleQaBoardRoute } from './qa-board-routes';
import { handleFormLinkRoutes } from './form-link-routes';
import { handleCommentPicturesRoute } from './comment-pictures-routes';
import { handleTabPut, refuseTokenTabPut } from './tab-put-route';
import { handleTabLink } from './tab-link-route';
import { handleTabRename } from './tab-name-route';
import { handleTabForm } from './tab-form-route';
import { handleTabPages } from './tab-pages-route';
import { handleStormExport } from './storm-export-route';
import { handleTextDocumentPagePreviews } from './text-document-page-previews-route';
import { handleChangesetRoutes } from './changesets';
import { handleCommentRoutes } from './comment-routes';
import { handleAgentPresenceRoute } from './agent-presence-routes';
import { handleTabRender } from './tab-render-route';
import { handleItemRoutes } from './item-routes';
import { handleSheetRoutes } from './sheet-routes';
import { handleTextDocumentRoutes } from './text-document-routes';
import { handleTextDocumentNoticeRoutes } from './text-document-notice-routes';
import { handleSheetNotificationRules } from './sheet-notification-rules-route';
import { handleTextDocumentVersionRoutes } from './text-document-version-routes';
import { handlePdfDocumentRoutes } from './pdf-document-routes';
import { handleDocumentFileRoutes } from './document-file-routes';
import { handleWorkbookRoutes } from './workbook-routes';
import { handleSheetCellHistory, handleWorkbookVersionRoutes } from './workbook-versions-route';
import { handleWorkbookActivityRoute } from './workbook-activity-route';
import { handleItemTypeRoutes } from './item-type-routes';
import { handlePlanRoute } from './plan-route';
import {
  deniedOnTab,
  gateEdit,
  gateGrant,
  missingDocument,
  requireOwner,
  tabScopeOf,
  type DocumentRouteContext,
} from './context';
import { answerTabView, parseViewQuery } from './document-views-route';
import { removeDocumentTab } from './tab-removal';
import { isTabInScope } from '../tab-scope';

// Tab-content sub-resource routes for /api/documents/<id>/...,
// split out of documents.ts. Returns a Response when it handles the path, or
// null to let the main dispatcher fall through to the remaining routes.
export async function handleDocumentSubresources(
  ctx: DocumentRouteContext,
): Promise<Response | null> {
  const { request, env, segments } = ctx;
  // Agent changesets (docs/specs/024-agents/agent-changesets.md).
  const changesets = await handleChangesetRoutes(ctx);
  if (changesets) return changesets;
  // /api/documents/<id>/tabs/<tabId>/qa — a Q&A board action (docs/specs/012-collaboration/qa-board.md).
  const qa = await handleQaBoardRoute(ctx);
  if (qa) return qa;
  // /api/documents/<id>/tabs/<tabId>/form-link and form-seen (docs/specs/030-forms/forms.md).
  const formLink = await handleFormLinkRoutes(ctx);
  if (formLink) return formLink;
  // /api/documents/<id>/tabs/<tabId>/comment-pictures (docs/specs/014-identity/profile-picture.md §6).
  const commentPictures = await handleCommentPicturesRoute(ctx);
  if (commentPictures) return commentPictures;
  // /api/documents/<id>/tabs/<tabId>
  //   GET    — full tab payload. READ access: owner or ANY valid
  //            share code (view OR edit) for this document, so
  //            view-only visitors can load tab content (docs/specs/014-identity/auth-and-guest-access.md +
  //            docs/specs/006-document/per-tab-storage.md). This is a viewer's only path to content:
  //            the share resolve returns summaries, and the
  //            realtime room relays ops, not snapshots.
  //   PUT    — upsert one tab. Body is a Tab. orderIndex falls
  //            through the existing row, or appends when new.
  //   DELETE — remove one tab.
  //   PUT / DELETE are writes: owner or edit-role only.
  // /api/documents/<id>/tabs/<tabId>/name: a tab rename (docs/specs/024-agents/agent-changesets.md).
  if (
    segments.length === 6 &&
    segments[3] === 'tabs' &&
    // `illustrate`: the address before Illustrate mode became Pages mode, still sent by older
    // CLI and MCP builds (docs/specs/024-agents/pages-for-agents.md).
    (segments[5] === 'pages' || segments[5] === 'illustrate') &&
    ctx.request.method === 'POST'
  ) {
    return handleTabPages(ctx, segments[2]!, segments[4]!);
  }
  // /api/documents/<id>/tabs/<tabId>/page-previews: a text document's pages drawn for agents
  // (docs/specs/034-text-documents/agents-and-sync.md "Page previews").
  const previews = await handleTextDocumentPagePreviews(ctx);
  if (previews) return previews;
  // /api/documents/<id>/tabs/<tabId>/storm-export: an Event Storming board's domain export
  // (docs/specs/021-event-storming/domain-export.md "The zip").
  if (segments.length === 6 && segments[3] === 'tabs' && segments[5] === 'storm-export') {
    return handleStormExport(ctx, segments[2]!, segments[4]!);
  }
  // /api/documents/<id>/tabs/<tabId>/form: an agent's form write (docs/specs/030-forms/forms.md "Agents").
  if (
    segments.length === 6 &&
    segments[3] === 'tabs' &&
    segments[5] === 'form' &&
    ctx.request.method === 'POST'
  ) {
    return handleTabForm(ctx, segments[2]!, segments[4]!);
  }
  if (
    segments.length === 6 &&
    segments[3] === 'tabs' &&
    segments[5] === 'name' &&
    request.method === 'PUT'
  ) {
    return handleTabRename(ctx, segments[2]!, segments[4]!);
  }
  if (segments.length === 5 && segments[3] === 'tabs') {
    const id = segments[2]!;
    const tabId = segments[4]!;
    if (request.method === 'PUT') {
      const refused = refuseTokenTabPut(ctx, id, tabId);
      if (refused) return refused;
    }
    const owner = requireOwner(ctx);
    if (owner instanceof Response) return owner;
    // A save reads only what it needs of the document, in one query (getDocumentForSave): it runs on
    // every autosave.
    if (request.method === 'PUT') {
      const saving = await getDocumentForSave(env, id);
      if (!saving) return missingDocument(ctx, id);
      // Owner or edit-role share visitor only, and a tab-scoped visitor on their own tab only.
      const allowed = await gateEdit(ctx, id, saving.ownerId, saving.teamId, tabId);
      if (!allowed) return forbidden();
      return handleTabPut(ctx, saving, tabId, owner, await tabScopeOf(ctx, saving));
    }
    if (request.method === 'GET') {
      // A document view (docs/specs/024-agents/document-views.md): checked before any read, rendered
      // after the same gate and redaction as the plain tab. The plain tab, which the editor reads on every open
      // and tab switch, needs only the document's gate row; a view renders from the whole document.
      const view = parseViewQuery(new URL(request.url), 'tab');
      const viewing = view !== null && !(view instanceof Response);
      const document = viewing ? await getDocument(env, id) : null;
      const existing = viewing ? document : await getDocumentMeta(env, id);
      if (!existing) return missingDocument(ctx, id);
      if (view instanceof Response) return view;
      // Naming the tab confines a tab-scoped link to its own tab
      // (docs/specs/013-workspace/tab-scoped-share-links.md). Every other tab reads as missing: 404, no
      // existence leak.
      const grant = await gateGrant(ctx, id, existing.ownerId, existing.teamId);
      if (!grant || !(await isTabInScope(env, id, grant.tabScope, tabId))) {
        return deniedOnTab(ctx, existing);
      }
      const safe = await grantedTab(ctx, existing, tabId, owner);
      if (!safe) return notFound();
      if (view && document) return answerTabView(ctx, view, document, safe, owner, grant);
      recordTabRead(ctx, existing, grant, owner);
      // The revision as a weak ETag too (docs/specs/024-agents/agent-changesets.md "The tab
      // revision", CS5): what an agent read, for its changeset base.
      return json({ tab: safe }, { headers: { ETag: tabEtag(safe.rev) } });
    }

    const existing = await getDocument(env, id);
    if (!existing) return missingDocument(ctx, id);

    // Writes below: owner or edit-role share visitor only, and a tab-scoped
    // visitor on their own tab only.
    const allowed = await gateEdit(ctx, id, existing.ownerId, existing.teamId, tabId);
    if (!allowed) return forbidden();
    if (request.method === 'DELETE') {
      // A tab-scoped link can't delete the tab it is scoped to: that would
      // end its own link, and the document's structure isn't the visitor's.
      const grant = await gateGrant(ctx, id, existing.ownerId, existing.teamId);
      if (grant?.tabScope !== null) return forbidden();
      // A tab this document does not have deletes nothing: said, not answered as done.
      if (!existing.tabs.some((t) => t.id === tabId)) return notFound();
      // An agent or the CLI (a token) may not delete the last tab (docs/specs/015-api/mcp-server.md
      // §4.17). The editor is let through: its saves and deletes race, so adding a tab and deleting
      // the other in one save can reach here first.
      // A text document's drawing tabs are never counted (docs/specs/034-text-documents/objects.md "Never counted").
      if (ctx.token && listedTabs(existing.tabs).length <= 1) return conflict('last_tab');
      // A spreadsheet's protected sheet goes only by one its protection admits (data-tools.md "Protected ranges").
      if (existing.workbook) {
        const [sheet] = await listSheetHeads(env, id, tabId);
        const owner = requireOwner(ctx);
        const guarded =
          sheet && typeof owner === 'string'
            ? sheetDeleteRefusal(
                sheet.layout,
                await protectionCallerOf(
                  ctx,
                  { documentId: id, ownerId: existing.ownerId, teamId: existing.teamId },
                  owner,
                ),
              )
            : null;
        if (guarded) return protectedRefusal(guarded, id);
      }
      await removeDocumentTab(ctx, id, tabId);
      // Its drawing tabs go with a text document tab (objects.md "Deleting"); an editor's own later delete of each
      // is a 404 its client lets through.
      const drawings = drawingTabIdsOf(existing.tabs, tabId);
      for (const drawing of drawings) await removeDocumentTab(ctx, id, drawing);
      if (drawings.length > 0)
        console.log(
          `[tab-removal] drawing tabs removed id=${id} tab=${tabId} count=${drawings.length}`,
        );
      return noContent();
    }
  }

  // The comment endpoints (docs/specs/024-agents/agent-presence.md "Comments").
  const comments = await handleCommentRoutes(ctx);
  if (comments) return comments;
  // Agent presence (docs/specs/024-agents/agent-presence.md "Presence").
  const presence = await handleAgentPresenceRoute(ctx);
  if (presence) return presence;
  // One tab drawn by the shared renderer (docs/specs/015-api/api.md).
  const rendered = await handleTabRender(ctx);
  if (rendered) return rendered;

  // The item store (docs/specs/026-plan/items.md).
  const items = await handleItemRoutes(ctx);
  if (items) return items;
  // The sheet store (docs/specs/029-sheets/sheet-store.md).
  // A spreadsheet cell's edit history (docs/specs/029-sheets/review.md "A cell's edit history").
  const cellHistory = await handleSheetCellHistory(ctx);
  if (cellHistory) return cellHistory;
  const sheets = await handleSheetRoutes(ctx);
  if (sheets) return sheets;
  // A person's notification rules for a spreadsheet (settings.md "Notification rules").
  const rules = await handleSheetNotificationRules(ctx);
  if (rules) return rules;
  // A text document's live state and file (docs/specs/034-text-documents/live-editing-and-storage.md).
  const textDocument = await handleTextDocumentRoutes(ctx);
  if (textDocument) return textDocument;
  // Its versions (live-editing-and-storage.md "Versions").
  const versions = await handleTextDocumentVersionRoutes(ctx);
  if (versions) return versions;
  // A person's notification setting (review.md "Notifications").
  const notices = await handleTextDocumentNoticeRoutes(ctx);
  if (notices) return notices;
  // A PDF document's live changes (docs/specs/035-pdf-documents/live-editing-and-storage.md "Storage").
  const pdfDocument = await handlePdfDocumentRoutes(ctx);
  if (pdfDocument) return pdfDocument;
  // A blob the document holds (docs/specs/006-document/blob-store.md "Getting bytes out").
  const file = await handleDocumentFileRoutes(ctx);
  if (file) return file;
  // A spreadsheet's workbook and its file (docs/specs/029-sheets/files-and-print.md).
  // Its versions (docs/specs/029-sheets/sheet-store.md "The history's api").
  const workbookVersions = await handleWorkbookVersionRoutes(ctx);
  if (workbookVersions) return workbookVersions;
  // Who edited it (settings.md "Activity Dashboard").
  const workbookActivity = await handleWorkbookActivityRoute(ctx);
  if (workbookActivity) return workbookActivity;
  const workbook = await handleWorkbookRoutes(ctx);
  if (workbook) return workbook;
  // The document's type catalogue (docs/specs/026-plan/item-types.md).
  const itemTypes = await handleItemTypeRoutes(ctx);
  if (itemTypes) return itemTypes;
  // The document's plan for agents (docs/specs/026-plan/plan-agents.md).
  const plan = await handlePlanRoute(ctx);
  if (plan) return plan;

  // /api/documents/<id>/tabs/<tabId>/link — share a tab from another of the caller's documents into this one.
  const linked = await handleTabLink(ctx);
  if (linked) return linked;

  // /api/documents/<id>/share* — the share-link family lives in
  // document-share-routes.ts.
  {
    const shareResp = await handleDocumentShareRoutes(ctx);
    if (shareResp) return shareResp;
  }

  return null;
}

// A refused per-tab request. A caller holding SOME grant on the document was
// refused this tab because their link is scoped to another one
// (docs/specs/013-workspace/tab-scoped-share-links.md): the tab reads as missing, 404, so its existence
// doesn't leak. Anyone else gets the usual 403.

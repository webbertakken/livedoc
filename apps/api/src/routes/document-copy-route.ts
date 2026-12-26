// /api/documents/:id/copy (docs/specs/006-document/document-storage.md, Copy): answered in
// the worker, which moves the content from the source's room into the copy's.

// /api/documents — document metadata, per-tab content, copy, folder
// assignment, tab linking, comments, share links, the realtime WS
// upgrade. The largest resource: every sub-path
// under a document id lives here.

import { refuseCopyOut } from './copy-out-gate';
import type { CopiedReviewChoice } from '@livedoc/text-documents';
import { levelAtLeast, parseStoredLevel } from '@livedoc/api-schema';
import { sharePasswordOk } from '../auth/share-access';
import { roomUnavailable } from '../document-room/document-route';
import { capStoredName } from '../names';
import {} from '../comments';
import { refusedBlob } from './blob-door';
import { mayNameCardsDocument } from './cards-document-gate';
import {
  copyDocument,
  CopyUsageExceeded,
  getDocument,
  getFolder,
  getParticipant,
  listSharedWith,
  shareCopyLikeSource,
} from '../db';
import { badRequest, forbidden, json, notFound } from '../responses';
import { recordDocumentDuplicated, recordVisitorCopied } from '../timeline';
import {
  gateGrant,
  missingDocument,
  requireOwner,
  shareCodeOf,
  sharePasswordOf,
  type RouteContext,
} from './context';

/** The Copy document dialog's choices (docs/specs/034-text-documents/files-and-print.md "Make a copy"). */
type CopyChoices = {
  folderId: string | null;
  review: CopiedReviewChoice | null;
  // Share it with the same people: the owner's alone.
  share: boolean;
};

const optionalBoolean = (value: unknown): value is boolean | undefined =>
  value === undefined || typeof value === 'boolean';

// The body's folder and review choices, or null for one of the wrong type. Neither review choice: the whole review,
// as every copy before the dialog; one alone: the other kept.
function copyChoices(body: Record<string, unknown>): CopyChoices | null {
  const { folderId, comments, resolved, share } = body;
  if (folderId !== undefined && folderId !== null && typeof folderId !== 'string') return null;
  if (!optionalBoolean(comments) || !optionalBoolean(resolved) || !optionalBoolean(share))
    return null;
  const review =
    comments === undefined && resolved === undefined
      ? null
      : { comments: comments ?? true, resolved: resolved ?? true };
  return { folderId: folderId ?? null, review, share: share ?? false };
}

export async function handleDocumentCopy(ctx: RouteContext): Promise<Response> {
  const { request, env, segments } = ctx;
  // /api/documents/<id>/copy — duplicate this document into the
  // caller's own files. Accepted from (a) the owner — same as
  // any other "duplicate" path; (b) a visitor with an active
  // `shared_with` row for the source; (c) a visitor providing
  // a valid X-Share-Code for the source. Skips share_links on the
  // copy by design (docs/specs/014-identity/auth-and-guest-access.md) so
  // the new document reads as the visitor's own clean workspace.
  if (segments.length === 4 && segments[3] === 'copy') {
    const id = segments[2]!;
    if (request.method === 'POST') {
      const owner = requireOwner(ctx);
      if (owner instanceof Response) return owner;
      const source = await getDocument(env, id);
      if (!source) return missingDocument(ctx, id);
      // Authorisation: any of (a) owner, (b) holder of any
      // share code (view or edit) for this document, (c)
      // visitor with an active shared_with row for the source.
      // The owner + share-code legs are exactly canReadDocument
      // (view-role visitors can fork their own copy, so this
      // is a read check, not an edit check). The third leg is
      // copy-specific so it stays inline.
      //
      // Either way a tab-scoped visitor (docs/specs/013-workspace/tab-scoped-share-links.md) copies their tab
      // only: the share-code leg carries the link's scope, the shared_with
      // leg the scope recorded on their last visit.
      // What the copier reaches the source at: a Viewer copies a text document without its comments or authors.
      let scope: { tabScope: string | null; role: string } | null = await gateGrant(
        ctx,
        id,
        source.ownerId,
        source.teamId,
      );
      if (!scope) {
        const sharedRow = (await listSharedWith(env, owner)).find((s) => s.id === id);
        // A past visit is no way round the document's share password
        // (docs/specs/013-workspace/share-password.md): it must be given here as on every share-link read.
        if (sharedRow && (await sharePasswordOk(env, id, sharePasswordOf(request))))
          scope = { tabScope: sharedRow.tabId, role: sharedRow.role };
      }
      if (!scope) return forbidden();
      // Make a copy is copying out (copy-out.md): refused below Editor while the setting is off.
      // The setting came with the document read: absent (an older row shape) is the default, on.
      const refused = await refuseCopyOut(
        ctx,
        { ...source, viewersCopyOut: source.viewersCopyOut !== false },
        'document-copy',
        {
          role: parseStoredLevel(scope.role),
        },
      );
      if (refused) return refused;
      // A body is optional here, and a JSON `null` is as good as none.
      const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
      const chosen = copyChoices(body);
      if (!chosen) return badRequest('invalid copy options');
      // Only the owner shares their document again (files-and-print.md "Make a copy").
      if (chosen.share && owner !== source.ownerId) {
        console.info('[documents] copy share refused', { documentId: id, role: scope.role });
        return forbidden();
      }
      // The copier's own folder, never another's (files-and-print.md "Make a copy").
      if (chosen.folderId !== null) {
        const folder = await getFolder(env, chosen.folderId);
        if (!folder || folder.teamId !== null || folder.ownerId !== owner) return notFound();
      }
      const newId = crypto.randomUUID();
      // The copy's name meets the name cap (docs/specs/006-document/name-length.md),
      // including the default, which a long source name pushes past it.
      const requested =
        typeof body.name === 'string' ? capStoredName(body.name, null, 'document') : '';
      const newName = requested || capStoredName(`Copy of ${source.name}`, null, 'document');
      let copy: Awaited<ReturnType<typeof copyDocument>>;
      try {
        copy = await copyDocument(
          env,
          id,
          newId,
          owner,
          newName,
          scope.tabScope,
          // Anyone but the owner copies the comments as the tab read serves them to them.
          owner === source.ownerId ? null : owner,
          parseStoredLevel(scope.role) === 'view',
          {
            folderId: chosen.folderId,
            review: chosen.review,
            keepsClosed: levelAtLeast(parseStoredLevel(scope.role), 'edit'),
          },
          (cardsDocument) => mayNameCardsDocument(ctx, cardsDocument),
        );
      } catch (error) {
        // The files the copy would hold do not fit what is left of the copier's file storage
        // (docs/specs/035-pdf-documents/live-editing-and-storage.md "Copies, the Trash and versions").
        if (error instanceof CopyUsageExceeded)
          return refusedBlob('usage_exceeded', { documentId: id }, { leftBytes: error.leftBytes });
        // A room out of reach (the source's export or the copy's import); the source is untouched.
        return roomUnavailable(request, error);
      }
      if (!copy) return notFound();
      // A sharing that fails leaves the copy made and private, and says so (files-and-print.md "Make a copy").
      let shared: boolean | undefined;
      if (chosen.share) {
        try {
          await shareCopyLikeSource(env, {
            sourceId: id,
            copyId: copy.id,
            copier: owner,
            sourceTabIds: source.tabs.map((t) => t.id),
            copyTabIds: copy.tabs.map((t) => t.id),
          });
          shared = true;
        } catch (error) {
          console.error('[documents] copy share failed', { documentId: id, error: String(error) });
          shared = false;
        }
      }
      // A copy is one document made on purpose: always a use (docs/specs/015-api/api.md "Marking a
      // document used").
      ctx.waitUntil?.(recordDocumentDuplicated(env, copy, source.name, owner, { markUsed: true }));
      // A copy taken by someone who came in through a share link is news the
      // owner wants: their shared document was worth forking.
      //
      // Same gate as the visitor-open event, for the same reason: the copy
      // route's read check admits joined team members, who present no share
      // code, and telling an owner that a teammate duplicating a team-library
      // document was "copied by a visitor" is simply untrue.
      // A visitor is someone the grant admitted through a link, never merely a request carrying a share header.
      if (owner !== source.ownerId && shareCodeOf(request) !== null) {
        ctx.waitUntil?.(
          gateGrant(ctx, source.id, source.ownerId, source.teamId).then(async (grant) => {
            if (!grant?.shareCode) return;
            const p = await getParticipant(env, owner);
            await recordVisitorCopied(env, source, owner, p?.name ?? null);
          }),
        );
      }
      return json(shared === undefined ? { document: copy } : { document: copy, shared }, {
        status: 201,
      });
    }
  }
  return notFound();
}

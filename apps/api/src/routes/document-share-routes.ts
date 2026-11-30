// /api/documents/<id>/share* — the share-link family (docs/specs/014-identity/auth-and-guest-access.md + docs/specs/013-workspace/share-password.md
// + docs/specs/013-workspace/share-link-expiry.md), split out of document-subresource-routes.ts the same way
// the placement route owns document-placement-route.ts: list / mint /
// bulk-revoke, the share password, revoking one code (with the room
// broadcast so hydrated visitors hard-redirect), and re-arming an
// expiring link.

import {
  DEFAULT_LINK_LEVEL,
  isAccessLevel,
  isShareLinkExpiry,
  SHARE_PASSWORD_MIN,
} from '@livedoc/api-schema';
import { MAX_PASSWORD_LEN } from '../limits';
import {
  createShareLink,
  deleteShareLink,
  dropDocumentVisits,
  extendShareLink,
  generateShareCode,
  getDocumentSharePassword,
  getShareLinkIncludingExpired,
  listShareLinks,
  readViewersCopyOut,
  rescopeShareLink,
  retractTimelineWarning,
  setDocumentShare,
  setDocumentSharePassword,
  setViewersCopyOut,
} from '../db';
import { emailEnabled } from '../email/client';
import { notifyFirstShare } from '../email/notifications';
import { badRequest, json, methodNotAllowed, noContent, notFound } from '../responses';
import type { ShareRole } from '../types';
import { hashSharePassword, verifySharePassword } from '../auth/share-password-hash';
import { closeShareCodeSessions } from '../room-access-client';
import { broadcastShareOp } from '../room-client';
import { recordShareLinkCreated } from '../timeline';
import { readOptionalBody, requireManagedDocument, type DocumentRouteContext } from './context';

// Returns null when the request isn't a share route.
export async function handleDocumentShareRoutes(
  ctx: DocumentRouteContext,
): Promise<Response | null> {
  const { request, env, segments } = ctx;
  // /api/documents/<id>/share: the owner, or a joined member of the document's team.
  //   GET     : list every share link for this document.
  //   POST    : mint a new link. Body: { role: 'edit' | 'participate' | 'view' }
  //   DELETE  : revoke every link (back-compat with the
  //             single-code era).
  if (segments.length === 4 && segments[3] === 'share') {
    const id = segments[2]!;
    const access = await requireManagedDocument(ctx, id);
    if (access instanceof Response) return access;

    if (request.method === 'GET') {
      // Whether a password is in force, never the password: the column holds
      // only its hash (docs/specs/013-workspace/share-password.md).
      const links = await listShareLinks(env, id);
      const passwordSet = (await getDocumentSharePassword(env, id)) !== null;
      // Copy out (docs/specs/013-workspace/copy-out.md), the dialog's switch.
      const viewersCopyOut = await readViewersCopyOut(env, id);
      return json({ links, passwordSet, viewersCopyOut });
    }
    if (request.method === 'POST') {
      const read = await readOptionalBody(request);
      if (read instanceof Response) return read;
      const body = read as { role?: unknown; expiry?: unknown; tabId?: unknown };
      // Reject a garbage role rather than silently granting edit (the prior
      // `=== 'view' ? 'view' : 'edit'` turned any typo into an edit link).
      // An OMITTED role still defaults to 'edit', the documented behaviour; the three levels are
      // docs/specs/013-workspace/share-roles.md's.
      if (body.role !== undefined && !isAccessLevel(body.role)) {
        console.warn('[access-levels] invalid role', {
          value: typeof body.role === 'string' ? body.role.slice(0, 40) : typeof body.role,
        });
        return badRequest('invalid role');
      }
      const role: ShareRole = body.role ?? DEFAULT_LINK_LEVEL;
      // Expiry (docs/specs/013-workspace/share-link-expiry.md): left out, a link that works until revoked. A
      // present expiry it does not know is refused like a bad role: read as never, it would mint more reach than
      // was asked for.
      const expiry = body.expiry === undefined ? 'never' : body.expiry;
      if (!isShareLinkExpiry(expiry)) {
        console.warn('[share-links] invalid expiry', {
          value: typeof expiry === 'string' ? expiry.slice(0, 40) : typeof expiry,
        });
        return badRequest('invalid expiry');
      }
      // Scope (docs/specs/013-workspace/tab-scoped-share-links.md): one of this document's tabs, or All tabs.
      const tabId = parseScope(body.tabId, access.tabs);
      if (tabId === INVALID_SCOPE) return badRequest('invalid tab');
      const code = generateShareCode();
      const link = await createShareLink(env, id, code, role, expiry, tabId);
      // docs/specs/013-workspace/timeline.md §4.3: owner-only. Who a document is shared with is the
      // owner's business — a team member seeing "a link was created"
      // learns nothing they can act on.
      // The one who shared: on a team document a joined member as often as its owner.
      const sharer = ctx.verifiedAccountId ?? access.ownerId;
      ctx.waitUntil?.(recordShareLinkCreated(env, access, role, sharer));
      // docs/specs/014-identity/transactional-email.md (#6): a first-ever share link is a milestone. Best-effort,
      // off the response path; claimFirstShare dedups so it fires only once.
      if (emailEnabled(env)) {
        ctx.waitUntil?.(notifyFirstShare(env, sharer));
      }
      return json({ link }, { status: 201 });
    }
    if (request.method === 'DELETE') {
      // Bulk-revoke: drop every link AND flip legacy shareable
      // off so the live app stops opening the room.
      const links = await listShareLinks(env, id);
      for (const link of links) await deleteShareLink(env, link.code);
      await setDocumentShare(env, id, false);
      // Every link is gone, so the pending "expires soon" warning has
      // nothing left to warn about. It's keyed on the DOCUMENT (one warning
      // per document, not per link), so retracting it here is exact.
      await retractTimelineWarning(env, 'document', id, 'share_link_expiring');
      // Same as the single revoke below: connected holders of each code are
      // sent out of the room, or they would keep reading and editing live.
      for (const link of links)
        await broadcastShareOp(env, id, { kind: 'share-revoked', code: link.code });

      return json({ shareable: false, shareCode: null });
    }
  }

  // /api/documents/<id>/share-password — owner (or team member) get/set of the
  // document's optional share password (docs/specs/013-workspace/share-password.md). PUT body
  // { password: string | null }; null / empty clears it.
  if (segments.length === 4 && segments[3] === 'share-password') {
    const id = segments[2]!;
    const access = await requireManagedDocument(ctx, id);
    if (access instanceof Response) return access;

    if (request.method === 'PUT') {
      const read = await readOptionalBody(request);
      if (read instanceof Response) return read;
      const body = read as { password?: unknown };
      const password = typeof body.password === 'string' ? body.password : null;
      if (password !== null && password.length > MAX_PASSWORD_LEN) {
        return badRequest('password too long');
      }
      // Whitespace-only clears, so a stray space can't lock a document in a way
      // the owner can't see. Anything else is stored as the hash of its trimmed
      // value: the visitor's gate trims what is typed, so an untrimmed hash
      // could never be matched.
      const trimmed = password?.trim() ?? '';
      // A new one is at least SHARE_PASSWORD_MIN long; one stored before the rule keeps working (the gate never asks).
      if (trimmed && trimmed.length < SHARE_PASSWORD_MIN) {
        console.info('[share-password] too short', { documentId: id });
        return json(
          {
            error: 'password_too_short',
            message: `a share password is at least ${SHARE_PASSWORD_MIN} characters`,
          },
          { status: 400 },
        );
      }
      if (trimmed) {
        // Saved unchanged: nothing to write, and nobody is sent away (a new hash would void every grant).
        const current = await getDocumentSharePassword(env, id);
        if (current && (await verifySharePassword(current, trimmed)).ok) {
          console.info('[share-password] unchanged', { documentId: id });
          return json({ passwordSet: true });
        }
      }
      const stored = trimmed ? await hashSharePassword(trimmed) : null;
      await setDocumentSharePassword(env, id, stored);
      // A new or changed password holds for everyone a share code admitted before it
      // (docs/specs/013-workspace/share-password.md "Existing viewers"): their visits go, so the document leaves
      // Shared With Me until they enter it, and the room closes their sessions so they meet the gate again.
      // Clearing it widens access, so it drops and closes nothing.
      if (stored !== null) {
        await dropDocumentVisits(env, id);
        ctx.waitUntil?.(closeShareCodeSessions(env, id));
        console.info('[share-password] set; earlier visitors cut off', { documentId: id });
      }
      return json({ passwordSet: stored !== null });
    }
  }

  // /api/documents/<id>/share-copy-out — whoever may share the document turns copying out on or off for its Viewers and
  // Participants (docs/specs/013-workspace/copy-out.md). PUT body { open: boolean }.
  if (segments.length === 4 && segments[3] === 'share-copy-out') {
    const id = segments[2]!;
    const access = await requireManagedDocument(ctx, id);
    if (access instanceof Response) return access;
    if (request.method !== 'PUT') return methodNotAllowed();
    const read = await readOptionalBody(request);
    if (read instanceof Response) return read;
    const open = (read as { open?: unknown }).open;
    if (typeof open !== 'boolean') {
      console.info(`[copy-out] invalid documentId=${id}`);
      return badRequest('invalid open');
    }
    await setViewersCopyOut(env, id, open);
    console.info(`[copy-out] set documentId=${id} open=${open}`);
    return json({ viewersCopyOut: open });
  }

  // /api/documents/<id>/share/<code> — revoke one specific link.
  if (segments.length === 5 && segments[3] === 'share') {
    const id = segments[2]!;
    const code = segments[4]!;
    const access = await requireManagedDocument(ctx, id);
    if (access instanceof Response) return access;

    if (request.method === 'DELETE') {
      // The access check above is on the URL's document; the delete is by
      // code alone. Without this, managing ANY document let you revoke any link
      // whose code you had seen. Same guard as /extend below.
      const existing = await getShareLinkIncludingExpired(env, code);
      if (!existing || existing.documentId !== id) {
        return notFound();
      }
      await deleteShareLink(env, code);
      // Same retraction as the bulk revoke above. Deliberately not conditional
      // on this being the document's LAST expiring link: the warning is per
      // document, and the daily expiry sweep re-emits whatever is still inside
      // its window, so the worst case is a day of silence rather than a
      // deadline the owner has already dealt with.
      await retractTimelineWarning(env, 'document', id, 'share_link_expiring');
      // Tell every connected peer in this document's room that the code just
      // got revoked: its holders hard-redirect out, and the room closes their
      // sockets. The persistence above is the authoritative revoke.
      await broadcastShareOp(env, id, { kind: 'share-revoked', code });
      return noContent();
    }
    // PUT: rescope the link (docs/specs/013-workspace/tab-scoped-share-links.md). Body { tabId: string | null };
    // the code stays, and its holders reload into the new scope.
    if (request.method === 'PUT') {
      const existing = await getShareLinkIncludingExpired(env, code);
      if (!existing || existing.documentId !== id) {
        return notFound();
      }
      const body = await readOptionalBody(request);
      if (body instanceof Response) return body;
      if (!('tabId' in body)) return badRequest('invalid tab');
      const tabId = parseScope(body.tabId, access.tabs);
      if (tabId === INVALID_SCOPE) return badRequest('invalid tab');
      const link = await rescopeShareLink(env, code, tabId);
      if (!link) return notFound();
      ctx.waitUntil?.(broadcastShareOp(env, id, { kind: 'share-rescoped', code }));
      return json({ link });
    }
  }

  // /api/documents/<id>/share/<code>/extend — re-arm an expiring link
  // for another round of its creation-time duration (docs/specs/013-workspace/share-link-expiry.md).
  // Owner or team member; works whether the link is currently active or expired
  // (extending an active link pushes the deadline out from now); 400
  // on a never-expiring link (nothing to extend).
  if (segments.length === 6 && segments[3] === 'share' && segments[5] === 'extend') {
    const id = segments[2]!;
    const code = segments[4]!;
    const access = await requireManagedDocument(ctx, id);
    if (access instanceof Response) return access;

    if (request.method === 'POST') {
      const existing = await getShareLinkIncludingExpired(env, code);
      if (!existing || existing.documentId !== id) return notFound();
      const link = await extendShareLink(env, code);
      if (!link) return badRequest('link never expires');
      // The deadline moved out, so the standing warning quotes a date that is
      // no longer true. Retract rather than re-date it: emitTimelineEvent
      // resolves a conflict with occurred_at = MAX(old, new), which can only
      // push a warning later, and the new deadline may be outside the sweep's
      // window entirely (in which case there should be no warning at all).
      await retractTimelineWarning(env, 'document', id, 'share_link_expiring');
      return json({ link });
    }
  }
  return null;
}

// A link's scope from a request body (docs/specs/013-workspace/tab-scoped-share-links.md): null or absent
// is All tabs; a string must name one of the document's own tabs. Anything
// else is INVALID_SCOPE, which the routes answer with 400 invalid tab.
const INVALID_SCOPE = Symbol('invalid scope');

function parseScope(
  value: unknown,
  tabs: readonly { id: string }[],
): string | null | typeof INVALID_SCOPE {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') return INVALID_SCOPE;
  return tabs.some((t) => t.id === value) ? value : INVALID_SCOPE;
}

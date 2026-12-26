// What a document DTO holds back from the person it is handed to. `redactDocumentForReader` is the one door: every
// route that answers with a document passes it the caller's grant, so no route picks which of the rules applies.
//
//   - Anyone but the owner: the owner's credentials, their id and the document's primary share code.
//   - A link to one tab: everything about the other tabs, and the slide deck.
//   - Below Editor: the private parts of the slide deck.

import { levelAtLeast } from '@livedoc/api-schema';
import { presentationForAudience } from '@livedoc/document';
import type { DocumentGrant } from './auth/document-access';
import { withoutShareCodes } from './auth/read-only-caller';
import type { RouteContext } from './routes/context';
import type { DocumentDTO } from './types';

type Caller = Pick<RouteContext, 'resolveOwner' | 'token' | 'workbench'>;
// What the caller was admitted with: their level, and the one tab they are confined to or null.
type Reach = Pick<DocumentGrant, 'role' | 'tabScope'>;

export function redactDocumentForReader(
  liveDoc: DocumentDTO,
  ctx: Caller,
  { role, tabScope }: Reach,
): DocumentDTO {
  return withoutPresenterParts(
    withinScope(withoutOwnerCredentials(liveDoc, ctx), tabScope),
    levelAtLeast(role, 'edit'),
  );
}

// A document's `ownerId` is a CREDENTIAL, not a label. For a guest owner it is the `X-Owner-Id` bearer value itself,
// so handing it to a reader hands them the thing the server uses to recognise that guest, and `POST /api/migrate` will
// reassign every document, folder, image and preference belonging to an owner id to whoever presents it (gated on an
// HMAC signature wherever sign-in is on; on a guest-only host, knowing the id is enough to act as that guest).
// See docs/specs/014-identity/auth-and-guest-access.md + docs/specs/015-api/public-api-and-tokens.md §4.
//
// Every non-owner reader behaves as though it might be blank: the client reads it only to compute `isOwner` (correctly
// false for a blank), and `resolveOwnerBadge` in apps/live/lib/presence-rows.ts falls back to the owner's name and
// colour.
//
// `shareCode` is a credential too. It is the document's OLDEST share link, of any role, so a view-link visitor who
// received it held an edit link. A visitor has their own code already, and only the owner manages links, so nobody else
// needs it. Nor does an owner's caller that may only read: the code opens a document to anyone, editing included, so a
// read-only token told it could write without itself (auth/read-only-caller.ts).
//
// The caller is the resolved owner of the request (account id, API-token owner, or the guest header), the same value
// the access gates compare against. Blank rather than absent so the wire type stays `ownerId: string` and no client has
// to handle `undefined`; null is the type's existing "no link" value.
function withoutOwnerCredentials(liveDoc: DocumentDTO, ctx: Caller): DocumentDTO {
  const caller = ctx.resolveOwner();
  if (!caller || caller !== liveDoc.ownerId) return { ...liveDoc, ownerId: '', shareCode: null };
  return withoutShareCodes(ctx, [liveDoc])[0]!;
}

// A tab-scoped visitor's copy (docs/specs/013-workspace/tab-scoped-share-links.md). Every other tab keeps
// its id and position, so the bar can draw a "Not shared" pill in place, and loses
// its name, folder and timestamp. The deck goes too: slides span tabs. The scope tab's drawing tabs stay whole (a
// picture in it draws from one), and every drawing tab keeps its `drawingOf`, so none shows as a tab of its own.
// `tabScope` null (owner, team member, All-tabs link) returns the document as is.
function withinScope(liveDoc: DocumentDTO, tabScope: string | null): DocumentDTO {
  if (tabScope === null) return liveDoc;
  return {
    ...liveDoc,
    presentation: null,
    tabs: liveDoc.tabs.map((t) =>
      t.id === tabScope || t.drawingOf === tabScope
        ? t
        : {
            id: t.id,
            documentId: t.documentId,
            name: '',
            orderIndex: t.orderIndex,
            updatedAt: 0,
            outOfScope: true,
            ...(t.drawingOf === undefined ? {} : { drawingOf: t.drawingOf }),
          },
    ),
  };
}

// The deck of somebody who may not edit (docs/specs/012-collaboration/presentation-mode.md "Who receives the notes"):
// they may present it, and receive no note, no budget and no slide hidden from the run.
function withoutPresenterParts(liveDoc: DocumentDTO, edits: boolean): DocumentDTO {
  if (edits || !liveDoc.presentation) return liveDoc;
  return { ...liveDoc, presentation: presentationForAudience(liveDoc.presentation) };
}

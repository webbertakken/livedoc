// Wire-format type definitions for the LiveDoc API — the single
// source of truth for what travels between the `api` Cloudflare
// Worker and the `live` Next.js editor.
//
// Both the server (which constructs these payloads from D1 rows) and
// the client (which consumes them in api-client.ts) import from here,
// so the two sides cannot drift. Adding a new field on the server
// without updating the client (or vice versa) used to be a routine
// hazard; defining the shapes once means the typechecker catches it.
//
// Naming convention: bare nouns (`LiveDoc`, `Folder`, `ShareLink`).
// The api worker re-exports some under its own aliases (`DocumentDTO` etc.);
// new code should prefer the canonical names here.

import type { AccessLevel } from './access-levels';
import type { DocumentSource } from './document-source';
import type { DriveMode } from './drive';
import type { NotebookNote, NotebookOrigin } from './notebook-origin';
import type { BackgroundPattern, ShapeKind, Tab, TabKind, TabOpening } from '@livedoc/document';
import type { CreationTabKind, TemplateFamily } from './placement-defaults';
import type { ItemTypeCatalogue } from '@livedoc/items';
import type { WorkbookRecord } from '@livedoc/sheets';

export type { AvatarClothing, AvatarConfig, AvatarFigure, AvatarHair, AvatarSize } from './avatar';

// ---------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------

// Full document payload returned by `GET /api/documents/:id`. After
// per-tab storage (docs/specs/006-document/per-tab-storage.md), `tabs` is a list of `TabSummary`
// (metadata only) — element content is fetched separately via
// `GET /api/documents/:id/tabs/:tabId`.
export type LiveDoc = {
  id: string;
  ownerId: string;
  name: string;
  tabs: TabSummary[];
  // Sharing state. `shareable` is the on/off switch the owner toggles
  // via POST/DELETE /api/documents/:id/share. `shareCode` is the short
  // code that goes into the share URL; null when never shared,
  // rotated when re-shared after a revoke. Null too for anyone but the owner, and for a caller of theirs that may only
  // read (docs/specs/015-api/public-api-and-tokens.md §3.4).
  shareable: boolean;
  shareCode: string | null;
  // Folder placement. null means the document sits at the root of its
  // space. See docs/specs/013-workspace/folders.md.
  folderId: string | null;
  // Team library placement (docs/specs/013-workspace/team-shared-documents.md). null = the owner's personal
  // tree; non-null = this team's shared library (where folderId then
  // refers to one of THAT team's folders, or null for the team's
  // root). Joined members of the team get edit access.
  teamId: string | null;
  // Provenance (docs/specs/013-workspace/folders.md). null = made by a person; non-null = generated
  // (see DocumentSource). Set on create, never rewritten by meta updates.
  source: DocumentSource | null;
  // Slide deck (docs/specs/012-collaboration/presentation-mode.md), serialised `StoredPresentation` JSON, or null when
  // the document has no deck (every document until somebody builds one).
  // Deliberately absent from DocumentSummary: the Explorer lists documents and
  // has no use for their decks, and a deck is the one metadata field that can
  // grow with the document.
  presentation: string | null;
  // The document's type catalogue (docs/specs/026-plan/item-types.md): its own item types, or null
  // (or absent, from an older client or record) for the built-in ones. Written only by
  // PUT /documents/:id/item-types.
  itemTypes?: ItemTypeCatalogue | null;
  // The catalogue's revision (ItemTypesRequest `expectedRev`): 0 until its first write.
  itemTypesRev?: number;
  // The workbook record when the document is a spreadsheet (docs/specs/029-sheets/sheet-store.md "In a
  // spreadsheet"): its file format and settings. Null (or absent, from an older api) for any other document.
  workbook?: WorkbookRecord | null;
  savedAt: number;
  createdAt: number;
  // Owner's display name + avatar colour, joined server-side from the
  // participants table so visitors can render "Owner: <name>" without
  // waiting for the owner to come online in the realtime room. Null
  // when the owner has no participant row yet (e.g. signed-in
  // owners who never set a name on a document); the UI falls back to
  // hiding the badge in that case.
  ownerName: string | null;
  ownerColor: string | null;
  // Copy out (docs/specs/013-workspace/copy-out.md): whether Viewers and Participants may download, print, make a copy
  // and copy. Absent (an older api, a create's echo) reads as on, the default.
  viewersCopyOut?: boolean;
  // What a reMarkable notebook made (docs/specs/020-import-export/remarkable-import.md "Notebook origin"): the notebook
  // the document was made from, and the notebooks whose notes a board took. Null (or absent, from an older api) for none.
  notebookOrigin?: NotebookOrigin | null;
  notebookNotes?: NotebookNote[] | null;
} & RecordedIntent;

// The creation intent recorded on a document when it was created, written once by the create and
// never re-derived (docs/specs/013-workspace/default-folders.md "Recorded intent"). A null `opensIn`
// is unknown (made before intents were recorded, or by a create without one), never Diagram, and
// the other two are then unknown too; with a known `opensIn`, `tabKind` is known and a null
// `templateFamily` means made from no family.
export type RecordedIntent = {
  opensIn: TabOpening | null;
  tabKind: CreationTabKind | null;
  templateFamily: TemplateFamily | null;
};

// Lightweight list projection — drops `tabs` so listing 100 documents
// doesn't ship 100 tab arrays.
export type DocumentSummary = {
  id: string;
  ownerId: string;
  name: string;
  shareable: boolean;
  shareCode: string | null;
  folderId: string | null;
  // Team library placement (docs/specs/013-workspace/team-shared-documents.md) — see LiveDoc.teamId.
  teamId: string | null;
  // Provenance (docs/specs/013-workspace/folders.md) — see LiveDoc.source.
  source: DocumentSource | null;
  savedAt: number;
  createdAt: number;
  // Nothing drawn: the first tab has no elements, or there is no tab
  // (docs/specs/006-document/document-snapshots.md). Its row shows the empty sketch and asks for no thumbnail.
  empty: boolean;
  // What the Details view shows (docs/specs/013-workspace/explorer-details-view.md), summed over the
  // document's tabs; null when it has no tab or one of its tabs is not counted yet.
  stats: DocumentStats | null;
  // A spreadsheet, as its room last summarised it (Copy To's picker, docs/specs/029-sheets/spreadsheet.md D183); absent
  // for any other document and for one not summarised since spreadsheets were.
  spreadsheet?: true;
  // Holds a text document, as its room last summarised it (Compare documents' picker, docs/specs/034-text-documents/
  // review.md "The dialog"); absent for any other document and for one not summarised since text documents were.
  textDocument?: true;
  // A PDF document's pages as they stand and its stored file's state, as its room last summarised it
  // (docs/specs/035-pdf-documents/starting-and-finding.md "Finding it"); absent for any other document.
  pdf?: PdfDocumentFacts;
} & RecordedIntent;

/** What the lists show of a PDF document: its pages, and whether its stored file is signed, protected or unreadable. */
export type PdfDocumentFacts = {
  pages: number;
  signed?: true;
  protected?: true;
  unreadable?: true;
};

// A document's tab stats (docs/specs/013-workspace/explorer-details-view.md "Where the numbers come
// from"): the mode of the tab written last, and elements, comments and stored bytes over every tab.
export type DocumentStats = {
  mode: TabOpening;
  elements: number;
  comments: number;
  bytes: number;
};

// A document's shared tabs: how many of its tabs are also linked into another
// document, and how many other documents hold them. What the delete and Take
// Offline confirmations say stays behind
// (docs/specs/006-document/tab-document-many-to-many.md, "Shared-tab notice").
export type SharedTabsSummary = {
  tabs: number;
  documents: number;
  // For the document's owner alone, whose documents these are too: where somebody else can open one of its tabs.
  open?: SharedTabReach[];
};

// A tab that somebody other than the owner can open in another of the owner's documents
// (docs/specs/006-document/tab-document-many-to-many.md "Who else can open a tab").
export type SharedTabReach = {
  tabId: string;
  tabName: string;
  documentId: string;
  documentName: string;
  // The team whose library that document is in.
  teamName: string | null;
  // Whether a share link that has not expired opens the tab there.
  link: boolean;
};

// One row of the "Shared with you" list (shared_with, migration 0010):
// a document a non-owner has previously opened via a share link. The api
// worker (`listSharedWith` in db/shared.ts) builds this by joining
// shared_with → documents → participants; the live editor's Explorer
// renders it. Canonical home here so the worker's emit and the client's
// read can't drift apart (consistency review #7) — both import this one
// type instead of redeclaring the shape on each side.
export type SharedWithItem = {
  id: string;
  name: string;
  savedAt: number;
  // The role the visitor was granted on the share link they used.
  role: ShareRole;
  // Still-live share code for that same role, so the client can rebuild
  // the openable `/document/<id>?s=<code>` URL — without it the link
  // lands on the owner-only path and 404s. The worker filters out rows
  // whose share was revoked (no code left), so this is never null here.
  // A caller that may only read gets a visit handle, which goes where the
  // code goes (docs/specs/015-api/public-api-and-tokens.md §3.4).
  shareCode: string;
  // The scope the visitor was granted (docs/specs/013-workspace/tab-scoped-share-links.md); null = All tabs.
  // `shareCode` always carries this same scope, never a broader one.
  tabId: string | null;
  // Owner's display name + avatar colour, joined from participants.
  // Nullable: signed-in owners may have no participant row yet, so
  // the UI shows an "Unknown owner" placeholder.
  ownerName: string | null;
  ownerColor: string | null;
  // Nothing drawn on the tab this visitor sees (the scoped tab, else the first); see DocumentSummary.empty.
  empty: boolean;
};

// ---------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------

// One row of `LiveDoc.tabs`. Stored in D1 with id + document_id + name
// + order_index as columns and the rest of the payload as a JSON
// `data` column. The summary projection is what list / document
// responses ship; the full payload (below) is fetched per-tab on
// demand so the editor only ever holds the tabs the user opens.
export type TabSummary = {
  id: string;
  documentId: string;
  name: string;
  orderIndex: number;
  updatedAt: number;
  // The tab revision (docs/specs/024-agents/agent-changesets.md "The tab revision"), so a read of a document's tabs
  // says which changed. Absent for a tab outside a tab-scoped visitor's scope, and for a document kept in this browser.
  rev?: number;
  // Per-document folder name (docs/specs/006-document/tab-folders.md), read from the document_tabs
  // link row. Optional / omitted = the tab is loose (no folder). The
  // TabBar groups contiguous same-folder tabs under one chip.
  folder?: string;
  // Set for a tab outside a tab-scoped visitor's scope (docs/specs/013-workspace/tab-scoped-share-links.md):
  // its name is blanked, its folder dropped, and its content never served.
  outOfScope?: true;
  // The tab's kind (docs/specs/006-document/kinds-outside-the-canvas.md "The surface"), so the editor knows a tab's
  // surface before its body loads; absent for a general tab.
  kind?: TabKind;
  // A drawing tab's text document tab (docs/specs/034-text-documents/objects.md "A drawing tab"), so the editor's tab
  // lists leave it out before its body loads; absent for any other tab.
  drawingOf?: string;
};

// Full tab payload returned by `GET /api/documents/:id/tabs/:tabId`:
// the editor's `Tab` (elements + comments + theme + canvas) plus the
// row's audit metadata. `folder` here is the per-document membership
// from the document_tabs link (docs/specs/006-document/tab-folders.md), distinct from anything in the
// tab body — it is never stored in the `tabs.data` blob.
//
// `rev` (docs/specs/024-agents/agent-changesets.md "The tab revision") advances with every write
// of the tab: an editor save, a changeset, a revert, a rename. The read also carries it as a weak ETag.
export type TabRecord = Tab & {
  rev: number;
  documentId: string;
  orderIndex: number;
  updatedAt: number;
};

// What `PUT /api/documents/:id/tabs/:tabId` answers: the saved tab's record and its new `rev`,
// never its content. The editor sent the content and reads only the revision; echoing a whole tab
// back on every autosave cost its full size again (docs/specs/016-platform/web-performance.md).
export type TabSaveRecord = Pick<
  TabRecord,
  'id' | 'name' | 'documentId' | 'orderIndex' | 'updatedAt' | 'rev'
>;

// ---------------------------------------------------------------------
// Folders (docs/specs/013-workspace/folders.md)
// ---------------------------------------------------------------------

// A folder row. `parentId === null` means the folder lives at the
// tree root. `teamId` (docs/specs/013-workspace/team-shared-documents.md): null = a personal folder gated on
// `ownerId`; non-null = a folder in that team's shared library,
// gated on joined membership (ownerId then records the creator for
// audit only).
export type Folder = {
  id: string;
  ownerId: string;
  parentId: string | null;
  teamId: string | null;
  name: string;
  createdAt: number;
  updatedAt: number;
  // The folder's own setting to sync to a reMarkable tablet (docs/specs/020-import-export/remarkable-import.md "Folders that
  // sync to the tablet"); always false for a team folder. Every folder inside one with it on is synced too.
  remarkableSync: boolean;
};

// ---------------------------------------------------------------------
// Custom themes (docs/specs/011-theme/custom-themes.md)
// ---------------------------------------------------------------------

// The themable payload of a custom theme — the same fields a built-in
// `ThemeDefinition` carries MINUS its `id` / `label` (which live on the
// row) and the `extra` "show more" flag (custom themes are never
// gated). Stored as a JSON string in the `custom_themes.definition`
// column; this is the parsed shape the api emits and the live editor
// materialises into a full ThemeDefinition. Kept structurally in step
// with `apps/live/lib/themes.ts` ThemeDefinition by the editor's
// `materialiseCustomTheme` helper.
export type CustomThemeDefinition = {
  backgroundColor: string;
  backgroundPattern: BackgroundPattern;
  patternColor: string;
  // Pattern opacity 0..1 (the canvas pattern-opacity slider). Optional;
  // absent / undefined means fully opaque.
  backgroundOpacity?: number;
  elementFill: string | null;
  elementStroke: string | null;
  elementText: string | null;
  palette?: { fill: string; stroke: string; text: string }[];
  rootColor?: { fill: string; stroke: string; text: string };
  shapeColors?: Partial<Record<ShapeKind, { fill?: string; stroke?: string; text?: string }>>;
};

// A saved custom theme. `id` is `custom:<uuid>` so it can never collide
// with a built-in ThemeId and is a cheap "is this custom?" check. It is
// stored on `Tab.theme` like any other theme id. Owner-scoped (docs/specs/014-identity/auth-and-guest-access.md
// hybrid identity), guests included.
export type CustomTheme = {
  id: string;
  ownerId: string;
  name: string;
  definition: CustomThemeDefinition;
  createdAt: number;
  updatedAt: number;
};

// ---------------------------------------------------------------------
// API tokens (docs/specs/015-api/public-api-and-tokens.md)
// ---------------------------------------------------------------------

// An external API credential, owner-scoped to an account. The wire
// shape NEVER carries the secret or its hash — only the public id +
// metadata shown in the management list. The plaintext is returned once,
// at creation, on a separate response field (see the /api/tokens route).
export type ApiToken = {
  id: string;
  name: string | null;
  createdAt: number;
  // Null until the token is first used to authenticate a request.
  lastUsedAt: number | null;
  // Fixed at createdAt + 6 months (docs/specs/015-api/public-api-and-tokens.md).
  expiresAt: number;
  // Read-only token (docs/specs/015-api/mcp-server.md §4.11): may only make GET/HEAD requests; the api
  // rejects its writes. Minted read-only via the MCP consent screen.
  readOnly: boolean;
};

// ---------------------------------------------------------------------
// Teams (docs/specs/013-workspace/teams.md)
// ---------------------------------------------------------------------

export type TeamRole = 'admin' | 'member';

// A team row. No owner column: ownership is expressed through the
// Admin role on the member link rows, so a team survives its creator
// leaving. `organisation` is free text (docs/specs/013-workspace/teams.md), not a foreign key.
export type Team = {
  id: string;
  name: string;
  organisation: string | null;
  createdAt: number;
  updatedAt: number;
};

// `GET /api/teams` list projection: the team plus the caller's own
// role (drives which management controls the UI shows) and a member
// count for the sidebar badge, both joined server-side so the list
// doesn't need N member fetches.
export type TeamListItem = Team & {
  myRole: TeamRole;
  memberCount: number;
};

// The invite's state (docs/specs/013-workspace/teams.md). An 'invited' row grants no membership: it
// waits in the invitee's Invites section until they accept ('joined'). The two rejected states are
// records, not memberships: 'declined' (they said no, in the app or from the email) and 'expired'
// (nobody answered within 28 days). Both stay on the list, as Rejected, until an Admin removes them.
export type TeamMemberStatus = 'invited' | 'joined' | 'declined' | 'expired';

// True for a row that is (or may become) a membership. A rejected row ('declined' / 'expired') is only a
// record for the admins' list: never a mention, an assignee, or anyone to email.
export function isOpenTeamMember(member: { status: TeamMemberStatus }): boolean {
  return member.status === 'invited' || member.status === 'joined';
}

// One member link row. `userId` is the account id, null while the
// invite hasn't connected yet (docs/specs/013-workspace/teams.md's lazy claim fills it in —
// connecting identifies the person, it does NOT accept for them).
// `email` is the lowercased invite address; null only on a creator
// row minted when the deployment's JWT carries no email claim. One of
// the two is always set.
export type TeamMember = {
  id: string;
  teamId: string;
  userId: string | null;
  email: string | null;
  role: TeamRole;
  status: TeamMemberStatus;
  // The member's display name (docs/specs/013-workspace/teams.md), resolved from their
  // participant profile once they've joined and used the app. Null on
  // a pending invite or a member with no profile yet; the client then
  // falls back to the invite email's local part.
  name: string | null;
  // The joined member's published profile picture (docs/specs/014-identity/profile-picture.md §5), or
  // null (pending invite, no picture, or the switch off).
  pictureUrl: string | null;
  createdAt: number;
  updatedAt: number;
};

// Whether an invitation's email goes out (docs/specs/013-workspace/teams.md "The invitation's email"): it is on its
// way, a ceiling holds it back, or the deployment sends no email. The invite itself stands in every case.
export type InvitationEmail = 'sending' | 'held' | 'off';

// The answer to an invite by email.
export type TeamInvited = { member: TeamMember; invitationEmail: InvitationEmail };

// One row of `GET /api/teams/invites`: the caller's own pending
// member row plus enough of the team to decide (name, organisation,
// how many people have actually joined).
export type TeamInvite = {
  memberId: string;
  team: Team;
  memberCount: number;
  invitedAt: number;
};

// The team's shareable invite link (docs/specs/013-workspace/teams.md): an admin turns it on, it
// expires after a week, and anyone signed in who opens it can join.
// Null in the team detail when off / expired. Admin-only.
export type TeamInviteLink = {
  token: string;
  expiresAt: number;
};

// What a join token resolves to (the /join landing reads this to show
// "Join <team>?"), plus whether the caller is already a member.
export type TeamInviteLinkInfo = {
  team: Team;
  memberCount: number;
  alreadyMember: boolean;
};

// Result of joining via an invite link.
export type TeamInviteLinkJoin = {
  teamId: string;
  alreadyMember: boolean;
};

// What a decline token names (docs/specs/013-workspace/teams.md "Declining from the email"): the invite's team
// name and where the invite stands, read and returned by the open `/api/teams/invite-decline/:token` doors.
export type TeamInviteDecline = {
  teamName: string;
  status: TeamMemberStatus;
};

// ---------------------------------------------------------------------
// Share links (docs/specs/014-identity/auth-and-guest-access.md, docs/specs/015-api/api.md)
// ---------------------------------------------------------------------

// A share link's access level (docs/specs/013-workspace/share-roles.md): Viewer, Participant or Editor.
export type ShareRole = AccessLevel;

// Lifetime chosen at link creation (docs/specs/013-workspace/share-link-expiry.md). 'never' is the default
// and the pre-expiry behaviour: the link works until revoked.
// The shortest new share password, counted after trimming (docs/specs/013-workspace/share-password.md "API"): the
// api refuses fewer (`password_too_short`) and the Share dialog waits for them. A password saved before the rule keeps
// working. Six is the floor upstream chose against guessing at 10 tries a minute; safe range 6 to 12.
export const SHARE_PASSWORD_MIN = 6;

export const SHARE_LINK_EXPIRIES = ['never', 'week', 'month', 'sixMonths'] as const;
export type ShareLinkExpiry = (typeof SHARE_LINK_EXPIRIES)[number];

export function isShareLinkExpiry(value: unknown): value is ShareLinkExpiry {
  return (SHARE_LINK_EXPIRIES as readonly unknown[]).includes(value);
}

// The fixed lifetimes in ms, shared by the api worker (computing
// `expiresAt` at create/extend time) and the live editor (rendering
// "6d left" countdowns) so the two sides can't disagree on what a
// "month" is. Calendar-ish approximations on purpose: share-link
// expiry is a security bound, not a billing period.
export const SHARE_LINK_EXPIRY_MS: Record<Exclude<ShareLinkExpiry, 'never'>, number> = {
  week: 7 * 24 * 60 * 60 * 1000,
  month: 30 * 24 * 60 * 60 * 1000,
  sixMonths: 183 * 24 * 60 * 60 * 1000,
};

export type ShareLink = {
  code: string;
  documentId: string;
  role: ShareRole;
  createdAt: number;
  // Expiry (docs/specs/013-workspace/share-link-expiry.md). `expiry` is the duration chosen at creation —
  // kept so Extend re-applies the same lifetime. `expiresAt` is the
  // enforcement deadline (ms epoch); null = never expires. A link
  // with `expiresAt` in the past is "inactive": it stops resolving /
  // authorising but stays listed for the owner to delete or extend.
  expiry: ShareLinkExpiry;
  expiresAt: number | null;
  // Tab scope (docs/specs/013-workspace/tab-scoped-share-links.md): the one tab this link opens, or null
  // for All tabs.
  tabId: string | null;
};

// ---------------------------------------------------------------------
// Participants
// ---------------------------------------------------------------------

// A persisted participant row, returned by `POST /api/participants`
// when the editor registers identity. The live app wraps this in its
// own `Participant` type that adds presence status (`online` / `away`
// / `stale`) on top — that status is purely client-derived from idle
// time and never crosses the wire.
export type ParticipantRecord = {
  id: string;
  name: string;
  color: string;
  createdAt: number;
  // The published profile picture (docs/specs/014-identity/profile-picture.md §6): set only by the
  // participant's own verified session, null when they have none or turned it off, and
  // returned only to signed-in callers (null for everyone else).
  pictureUrl: string | null;
};

// Realtime presence identity, broadcast to every connected peer: the room and the participant route clamp to
// these, and the editor clamps what it reads to them too.
export const MAX_PARTICIPANT_NAME_LEN = 120;
export const MAX_COLOR_LEN = 64;

// What the realtime room broadcasts as presence. Identical shape to
// `ParticipantRecord` minus `createdAt` — presence is concerned with
// "who is connected right now", not when they first registered.
export type ParticipantPresence = {
  id: string;
  name: string;
  color: string;
  // Server-resolved role inside this document. Set by the api worker
  // at WebSocket upgrade time before the request reaches the Durable
  // Object — derived from owner-id match (always 'edit') or the
  // share-code the visitor used to join. Optional so existing
  // hello frames keep parsing while clients catch up; missing value
  // is treated as "unknown role" by the UI (no badge surfaced). An access level
  // (docs/specs/013-workspace/share-roles.md); readers parse it with parseStoredLevel.
  role?: AccessLevel;
  // Id of the tab this participant is currently focused on. The room
  // remembers it from their `tab-focus` ops and echoes it in the
  // presence list so a LATE joiner learns where everyone already is —
  // tab-focus ops only fire on a switch, so without this a joiner would
  // default existing peers to the first tab until they happened to move.
  // Undefined until the participant's first tab-focus op lands.
  tabId?: string;
  // The tab in their other pane while they work side by side (docs/specs/007-editor/split-view.md
  // "Presence"), remembered from the same tab-focus ops so a late joiner sees it too. Undefined with
  // no split.
  besideTabId?: string;
  // The id this participant WRITES INTO THE DOCUMENT for anything recorded
  // per person — today the `responses` on a done check / estimate card /
  // temperature check (docs/specs/012-collaboration/participant-responses.md).
  //
  // It exists because `id` above cannot do that job. `id` is minted fresh by
  // the room for every socket (docs/specs/015-api/public-api-and-tokens.md §6), so it is unforgeable but also
  // unrecognisable: it changes on reconnect and matches nothing that was ever
  // saved. Joining a saved answer back to the person in the roster needs an
  // id that is STABLE across connections, and the owner id can't be it —
  // publishing that is exactly what §6 forbids.
  //
  // So this is a separate, per-browser random the client mints and keeps
  // (`livedoc:v2:collab-key`), relayed VERBATIM: unlike `id` and `role`
  // it is claimed, not verified. That is deliberate and costs nothing — it is
  // not a credential and grants nothing, and any edit-role peer could already
  // write any participant id straight into the document. Optional, so an
  // older client's hello still parses (the roster falls back to `id`, which
  // simply matches nothing — the behaviour before this field existed).
  key?: string;
  // The participant's published profile picture (docs/specs/014-identity/profile-picture.md §6). The
  // room keeps it only from a verified account session and sends it only to account sessions;
  // anonymous recipients get the roster without it.
  picture?: string;
};

// ---------------------------------------------------------------------
// Images (docs/specs/009-elements/images.md)
// ---------------------------------------------------------------------

// One row returned by `GET /api/images` (the gallery list) + the
// inner shape of the `POST /api/images` response (`{ image, deduped }`).
// The bytes themselves are fetched separately via
// `GET /api/images/<id>?d=<documentId>` (owner or share-code gated).
export type ImageSummary = {
  id: string;
  contentType: string;
  byteSize: number;
  width: number;
  height: number;
  originalName?: string;
  createdAt: number;
};

// A document holding one of the caller's images (`GET /api/images/usage`). `inVersions`: it no longer shows the image,
// and only a version or a history it can restore does (docs/specs/009-elements/images.md "What holds an image").
export type ImageUse = { id: string; name: string; inVersions?: true };

// Canonical hash function for the X-Image-Sha256 wire-format header.
// Lives here so the client and server can't drift on the dedup key
// (see ./sha256.ts for the rationale).
export { pkceChallenge, sha256Base64Url, sha256Hex } from './sha256';
export { newSignInCode, readSignInCode, SIGN_IN_CODE_LENGTH } from './sign-in-code';
export { formatTypedCode, normaliseTypedCode, UNAMBIGUOUS_ALPHABET } from './typed-code';

// Worker-safe base64 / base64url encoders for raw bytes, shared by both
// workers and the editor (see ./bytes.ts).
export { base64ToBytes, bytesToBase64, bytesToBase64Url, randomBase64Url } from './bytes';

// Image magic-number sniffing and the server-side image embedder both
// workers render tabs with, and the header size it budgets pixels by (see ./image-sniff.ts, ./embed-images.ts,
// ./image-size.ts).
export { sniffImageType } from './image-sniff';
export { CONNECTION_CANNOT_DELETE } from './connection';
export { imagePixelSize } from './image-size';
export { embedTabImages, tabImageIds, type EmbedImageSource } from './embed-images';

// Shared display-casing for preset values (template ids, theme names,
// telemetry action / type enums). One definition so the live editor and
// the telemetry dashboard can't drift (see ./title-case.ts).
export { headlineCase, titleCase } from './title-case';
export { objectOrEmpty } from './request-body';
export { isWriteMethod } from './request-method';
export { finishThoughCallerLeaves } from './caller-that-leaves';
// The document format number an editor compares (docs/specs/016-platform/new-version-prompt.md).
export { DOCUMENT_FORMAT, DOCUMENT_FORMAT_HEADER, parseDocumentFormat } from './document-format';
// The live build id a running editor compares (docs/specs/016-platform/stale-builds.md).
export { BUILD_ID_HEADER, parseBuildId } from './build-id';
export {
  WRITES_PAUSED,
  WRITES_PAUSED_UNTIL_HEADER,
  writesPausedUntil,
  type WritesPausedMessage,
} from './writes-paused';

// Bearer-token and loopback-host reading, shared by the api and mcp workers
// so the two can't disagree on what a request presented (see ./request-auth.ts).
export {
  bearerTokenOf,
  ACCOUNT_ID_PREFIX,
  isAccountIdShape,
  isLoopbackHostname,
  oauthRedirectUrl,
} from './request-auth';

export type AiMode = 'clean' | 'ask';

export type AiConversationTurn = { role: 'user' | 'assistant'; content: string };

// The bounds POST /api/ai holds a request to (docs/specs/007-editor/ai-assistance.md), shared so the panel can
// keep within them rather than meet a bare 400.
export const AI_MAX_PROMPT_CHARS = 1000;
export const AI_MAX_ELEMENTS = 200;

// Every model route's refusal once a daily allowance is used up (docs/specs/007-editor/ai-assistance.md "Daily
// allowance"): `429 { error: AI_DAILY_LIMIT_ERROR, limit }`, `limit` naming the allowance that refused.
export const AI_DAILY_LIMIT_ERROR = 'ai_daily_limit';
export type AiDailyLimit = 'ip' | 'account' | 'total';
export type AiDailyLimitResponse = { error: typeof AI_DAILY_LIMIT_ERROR; limit: AiDailyLimit };

// Request body for POST /api/ai.
export type AiRequest = {
  mode: AiMode;
  // Free-text instruction from the user (max 1 000 chars, enforced server-side).
  prompt: string;
  // All elements on the active tab (full context). Server uses focusIds
  // to tell the model which subset to act on; the rest is read-only context.
  elements: unknown[];
  // Name of the active tab, included in the system prompt for context.
  tabName: string;
  // IDs of the currently selected elements. When non-empty the model is
  // asked to focus its changes on these elements while treating the rest
  // as context only. Empty / absent = act on all elements.
  focusIds?: string[];
  // Last N conversation turns for multi-turn context. Kept short (≤ 6
  // turns) so the token cost stays bounded.
  history?: AiConversationTurn[];
};

// A way to prove who you are (docs/specs/014-identity/auth-and-guest-access.md "Sign-in methods").
export type SignInMethod = 'google' | 'email-code';

// What a deployment's model does (docs/specs/007-editor/ai-assistance.md "Each feature has its own provider").
export type AiFeature = 'assistant' | 'reader' | 'storm';

// The company that answers each feature, as a person reads it ("Google"). A feature is left out where the operator's
// key names no company.
export type AiProviderNames = Partial<Record<AiFeature, string>>;

// Response body for GET /api/capabilities.
export type CapabilitiesResponse = {
  aiEnabled: boolean;
  // Who is sent a person's work, for the words beside each feature (docs/specs/007-editor/ai-assistance.md "Said where
  // it goes"). Absent without a model, and on an older worker.
  aiProviders?: AiProviderNames;
  // For the CLI (docs/specs/015-api/cli.md), each optional so an older worker parses:
  // where the api answers, whether sign-in exists, the OAuth server, the stored document format, and the
  // oldest CLI accepted for writes.
  apiBase?: string;
  authEnabled?: boolean;
  // Sign-in (docs/specs/014-identity/auth-and-guest-access.md "Deployment modes"): the methods this host offers,
  // and the public Google client id when Google is one. Absent on an older worker: read as none.
  signInMethods?: SignInMethod[];
  googleClientId?: string | null;
  // Sign-in codes land in the preview outbox (`GET /api/preview/outbox`) instead of a mailbox: previews and the
  // local e2e stack. Absent on an older worker: read as false.
  emailOutbox?: boolean;
  oauthIssuer?: string;
  documentFormat?: number;
  cli?: { minVersion: string };
  // True only when the deployment has Resend configured (docs/specs/014-identity/transactional-email.md). The
  // live app hides the email-notification toggles (docs/specs/014-identity/profile-and-email-notifications.md) when false,
  // since they'd be inert without an email backend. Optional so an older
  // client / a fail-closed default still parses.
  emailEnabled?: boolean;
  // Google Drive mirror (docs/specs/022-drive-mirror/drive-mirror.md): how the deployment
  // gets Google access tokens. Optional so an older worker parses as 'off'.
  driveMode?: DriveMode;
  // The deployment has file storage, the blob store's bucket (docs/specs/006-document/blob-store.md "Without
  // object storage"): without it no PDF document or file tab can be made, and the app offers none. Optional so an
  // older worker parses as false.
  filesEnabled?: boolean;
  // The time stamp authority the host names (docs/specs/035-pdf-documents/signing.md "The time stamp authority"): its
  // name, people read it so; absent where none is configured, and no time stamp is offered.
  pdfTimeStampAuthority?: string;
  // Insert > Image > By URL fetches a picture from the web here (docs/specs/009-elements/images.md "A picture by its
  // address"): turned on (`IMAGES_BY_URL`) with picture storage. Optional so an older worker parses as false.
  imagesByUrl?: boolean;
  // Help > Report abuse files here (docs/specs/016-platform/abuse-reports.md "Where"): both Abuse Reports ids set.
  // Optional so an older worker parses as false.
  abuseReports?: boolean;
};

// Per-day buckets for the trend charts on the dashboard. `days` is
// 30 UTC-midnight timestamps oldest -> newest; `totals[i]` is total
// events on `days[i]`; `byCategory[category][i]` is the per-category
// count on the same day. Pre-aggregated server-side so the dashboard
// can render the sparkline + stacked-area without any client work.
//
export type UnfurlResult = {
  url: string;
  title?: string;
  siteName?: string;
  description?: string;
  image?: string;
  favicon?: string;
};

export * from './custom-theme';
export * from './access-levels';
export * from './image-limits';
export * from './cta-sources';
export * from './page-views';
export * from './read-notes';
export * from './storm-export';
export * from './storm-ask';
export * from './poll';
export * from './room-messages';
export * from './room-sender';
export * from './room-capacity';
export * from './changesets';
export * from './items';
export * from './sheets';
export * from './sheet-changesets';
export * from './text-changesets';
export * from './pdf-changesets';
export * from './workbook';
// Only its types: its codec reads the office files' entry, so callers import it from '@livedoc/api-schema/workbook-kept'.
export type {
  KeptError,
  KeptPartDto,
  KeptRelationshipLinkDto,
  WorkbookKeptDto,
  WorkbookKeptResponse,
  WorkbookKeptStoredResponse,
} from './workbook-kept';
export * from './telemetry-schema';
export * from './timing-telemetry';
export * from './server-emitted-events';
export * from './error-telemetry';
export * from './api-actions';
export * from './reflex-events';
export * from './timeline';
export * from './activity';
export * from './responses';
export * from './trash';
export { upgradeLegacyPreferences } from './legacy-preferences';
export { PREFERENCES_BODY_MAX } from './preferences-body';
export * from './drive';
export * from './profile-picture';
// A document's own dates on create (docs/specs/015-api/api.md "Document dates"): the worker's
// check, and the editor's before it sends an imported board's dates.
export * from './document-dates';
// A tab's size cap, D1's row cap less headroom (docs/specs/015-api/api.md "Tab size"): the worker
// enforces it, the editor checks it before sending.
export * from './tab-size';
export * from './shape-libraries';
export * from './tags';

// Placement on create: the shape and its named refusals (docs/specs/013-workspace/folders.md).
export {
  PLACEMENT_REJECTIONS,
  isPlacementRejection,
  type DocumentPlacement,
  type PlacementRejection,
} from './placement';

// Default folders: the keys in force and the creation intent a create carries
// (docs/specs/013-workspace/default-folders.md).
export * from './placement-defaults';
// Explorer Home: opens, Jump back in and Recent activity (docs/specs/013-workspace/explorer-home.md).
export * from './content-search';
export * from './home';
export * from './drag-preview';
export * from './text-document-caret';
export * from './text-document-versions';
export * from './pdf-versions';
export * from './sheet-versions';
export * from './text-document-notices';
export * from './sheet-notification-rules';
export * from './text-document-previews';
export * from './pdf-document';
export * from './pdf-presence';
export * from './pdf-draft';
export * from './avatar-say';
// Within reach: N most used plus N recent (docs/specs/004-interface-design/within-reach.md).
export * from './within-reach';
// Making a document is a use, a bulk import is not (docs/specs/013-workspace/explorer-home.md).
export * from './creation-use';
export * from './copy-folder';
// Document views and ref refusals (docs/specs/024-agents/document-views.md).
export * from './document-views';
// The diagram lint's report (docs/specs/024-agents/diagram-lint.md).
export * from './lint';
export * from './ref-errors';
// Returning visitor (docs/specs/019-marketing/returning-visitor.md).
export * from './recent-diagrams';
export * from './thumbnail-picture';

// GET /api/tokens/current (docs/specs/015-api/cli.md): the token a request
// presented, for `livedoc auth status`. `role` is `full` or `read-only`.
export type CurrentTokenResponse = {
  accountId: string;
  accountName: string | null;
  tokenId: string;
  tokenName: string | null;
  role: 'full' | 'read-only';
  expiresAt: number | null;
};
export * from './api-token-format';
export * from './document-source';
export * from './catalogues';
export * from './comment-threads';
export * from './agent-presence';
export * from './document-paths';
// Share-link previews (docs/specs/013-workspace/share-link-previews.md).
export * from './share-preview';
export * from './copy-out';
export * from './http-errors';
export * from './storage-full';
export * from './client-network';
export * from './bytes-up-to';
export * from './oauth-clients';
// Workbench embeds (docs/specs/013-workspace/workbench-embeds.md).
export * from './workbench';
export * from './workbench-messages';
export * from './mcp-origin';
// Forms (docs/specs/030-forms/forms.md).
export * from './forms';
export { decodePathSegment } from './path-segment';
export { KEY_ID_MAX, isKeyId } from './key-id';
export * from './bug-report';
export * from './bug-report-context-lines';
export * from './bug-report-card';
export * from './report-card';
export * from './abuse-report';
export * from './email-address';
export * from './abuse-report-card';
export * from './worker-issue';
export {
  arrowParts,
  hasQuotes,
  isQuotedWord,
  tokeniseLine,
  unquotedPrefix,
  type Word as LineWord,
} from './line-words';
export * from './notebook-origin';
export * from './remarkable-sync';
export * from './probe-path';
export * from './room-op-content';

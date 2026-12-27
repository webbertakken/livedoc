// Document-level calls: load / create / save-meta / delete / list, the
// copy-into-my-files flow, and the "Shared with you" list.
import type { WorkbookRecord } from '@livedoc/sheets';
import type { NotebookOriginInput } from '@livedoc/api-schema';
import type { TextDocumentImportType } from '@livedoc/text-documents';
import type { ItemCreate, ItemTypeCatalogue } from '@livedoc/items';
import {
  DOCUMENT_CONVERSION_HEADER,
  scalableSnapshotSvg,
  THUMBNAIL_BACKGROUND_HEADER,
  svgBackgroundColor,
  TEAM_RECENT_INCLUDE,
  type CreationIntent,
  type DocumentConversion,
  type SharedTabsSummary,
  type SheetCreateRequest,
} from '@livedoc/api-schema';
import type {
  ThumbnailSize,
  LiveDoc,
  DocumentListResponse,
  DocumentOpenResponse,
  DocumentResponse,
  DocumentSummary,
  SharedWithItem,
  TeamRecentDocument,
} from '@livedoc/api-schema';
import type { Appearance, Tab } from '@livedoc/document';
import { dedupeInFlight } from '../dedupe';
import type { Participant } from '../identity';
import {
  isOfflineId,
  offlineListDocuments,
  offlineLoadDocument,
  offlineSaveDocumentMeta,
} from '../offline/offline-store';
import { offlinePurgeExpiredTrash, offlineTrashDocument } from '../offline/offline-trash';
import { rememberRecentDiagrams } from '../recent-diagrams-snapshot';
import { snapshotBitmap } from '../thumbnail-bitmap';
import {
  API_BASE,
  apiDelete,
  apiHeaders,
  expectOk,
  expectOkOrNull,
  expectOkVoid,
  tabForWire,
  apiFetch,
  saveTimeoutSignal,
} from './core';
import { reportServerError } from './error-report';
import { expectReaderFromOpen, participantOf } from './self';
import { clientTabOf } from './tabs';
import { documentRead } from './open-path-requests';
import type { RoomRenewalResponse, RoomTicketResponse } from '@livedoc/api-schema';

// The document-list row every list surface renders: the Explorer
// panel, the /explorer page, /new, and the editor's document-list
// state. A Pick of the wire type so the UI rows can't drift from
// what apiListDocuments actually returns; surfaces needing more
// fields widen the Pick rather than re-declaring the shape.
export type DocumentListItem = Pick<
  DocumentSummary,
  'id' | 'name' | 'folderId' | 'savedAt' | 'shareCode' | 'ownerId'
> & {
  // Provenance (docs/specs/013-workspace/folders.md). Present on real list rows from the API; optional
  // so synthetic rows (shared / team placeholders) can omit it. Absent or
  // null means user-made (no Generated badge).
  source?: DocumentSummary['source'];
  // Nothing drawn (docs/specs/006-document/document-snapshots.md): the row asks for no thumbnail. Absent on a
  // synthetic row, which asks as before.
  empty?: DocumentSummary['empty'];
  // The creation intent recorded on the document (docs/specs/013-workspace/default-folders.md
  // "Recorded intent"), which the Explorer filters read. Absent on a row that cannot say (an
  // offline record, a synthetic shared row): it reads as unknown.
  opensIn?: DocumentSummary['opensIn'];
  tabKind?: DocumentSummary['tabKind'];
  templateFamily?: DocumentSummary['templateFamily'];
  // The Details view's Created column and counted stats (docs/specs/013-workspace/explorer-details-view.md).
  // Absent on a synthetic row (shared with you), which reads as not counted.
  createdAt?: DocumentSummary['createdAt'];
  stats?: DocumentSummary['stats'];
  // A PDF document's pages and its stored file's state (docs/specs/035-pdf-documents/starting-and-finding.md).
  pdf?: DocumentSummary['pdf'];
  // A text document counts characters and a spreadsheet cells where any other counts elements.
  textDocument?: DocumentSummary['textDocument'];
  spreadsheet?: DocumentSummary['spreadsheet'];
};

// Deduped on `${ownerId}|${id}`: the editor mounts and React Strict
// Mode in dev double-invokes its hydration effect, so this fires
// twice on first paint. With dedup, the second call receives the
// in-flight promise instead of opening a second request to the
// same document.
async function _apiLoadDocument(ownerId: string, id: string): Promise<LiveDoc | null> {
  // Offline Mode (docs/specs/006-document/offline-mode.md): a document registered offline loads from IndexedDB,
  // never the API. Same for the save / delete / list paths below.
  if (await isOfflineId(id)) return offlineLoadDocument(id);
  const { url, headers } = await documentRead(ownerId, id);
  const res = await apiFetch(url, { headers });
  const body = await expectOkOrNull<DocumentResponse>(res, 'load');
  return body?.document ?? null;
}
export const apiLoadDocument = dedupeInFlight(
  _apiLoadDocument,
  (ownerId, id) => `${ownerId}|${id}`,
);

// The editor opening a document (docs/specs/016-platform/web-performance.md "The open is one read"). `opened` is the
// tab it opens first and `reader` its own participant row, as the api carried them, null when there is none;
// undefined where the answer carries neither (an api from before, a document in This Browser), and the editor reads
// them as ever.
export type OpenedDocument = {
  document: LiveDoc;
  opened?: { tab: Tab; rev: number } | null;
  reader?: Participant | null;
};

async function _apiOpenDocument(ownerId: string, id: string): Promise<OpenedDocument | null> {
  if (await isOfflineId(id)) {
    const document = await offlineLoadDocument(id);
    return document ? { document } : null;
  }
  const { url, headers } = await documentRead(ownerId, id, { open: true });
  const res = await apiFetch(url, { headers });
  const body = await expectOkOrNull<DocumentOpenResponse>(res, 'load');
  if (!body) return null;
  const { openedTab, reader } = body;
  return {
    document: body.document,
    ...(openedTab === undefined ? {} : { opened: openedTab ? clientTabOf(openedTab) : null }),
    ...(reader === undefined
      ? {}
      : {
          reader: reader ? participantOf(reader) : null,
        }),
  };
}
const openDocumentOnce = dedupeInFlight(_apiOpenDocument, (ownerId, id) => `${ownerId}|${id}`);

/** The editor's open of a document: the document, the tab it opens first and the reader's own row, in one read. */
export function apiOpenDocument(ownerId: string, id: string): Promise<OpenedDocument | null> {
  const opening = openDocumentOnce(ownerId, id);
  // The participant read the editor makes beside this one waits for the row it carries.
  expectReaderFromOpen(
    ownerId,
    opening.then(
      (opened) => opened?.reader,
      () => undefined,
    ),
  );
  return opening;
}

// How many of the document's tabs are also in other documents, and how many
// documents (docs/specs/006-document/tab-document-many-to-many.md, "Shared-tab
// notice"). Null for an offline document: its tabs live only in this browser.
export async function apiSharedTabs(
  ownerId: string,
  id: string,
  signal?: AbortSignal,
): Promise<SharedTabsSummary | null> {
  if (await isOfflineId(id)) return null;
  const res = await apiFetch(`${API_BASE}/documents/${id}/shared-tabs`, {
    headers: await apiHeaders(ownerId),
    ...(signal ? { signal } : {}),
  });
  const { sharedTabs } = await expectOk<{ sharedTabs: SharedTabsSummary }>(res, 'shared tabs');
  return sharedTabs;
}

// Persist document-level metadata: name (rename), tab order, and each
// tab's per-document folder (docs/specs/006-document/tab-folders.md). Used for tab reorders + rename
// + folder ops — anything that doesn't touch element content. Element
// changes go through apiSaveTab. Callers pass `tabs` (id + order +
// folder); `tabIds` stays accepted as the legacy folder-less shape.
export async function apiSaveDocumentMeta(
  ownerId: string,
  d: {
    id: string;
    name?: string;
    tabs?: { id: string; folder?: string }[];
    tabIds?: string[];
    // Slide deck (docs/specs/012-collaboration/presentation-mode.md), serialised. Absent leaves the stored deck alone,
    // which is what every save that isn't about the deck sends; null clears
    // it. JSON.stringify drops an undefined field, so "absent" travels as
    // absent rather than as null.
    presentation?: string | null;
  },
  shareCode: string | null = null,
): Promise<void> {
  if (await isOfflineId(d.id)) {
    await offlineSaveDocumentMeta(
      d.id,
      { name: d.name, tabs: d.tabs, presentation: d.presentation },
      Date.now(),
    );
    return;
  }
  const body = JSON.stringify({
    name: d.name,
    tabs: d.tabs,
    tabIds: d.tabIds,
    presentation: d.presentation,
  });
  const res = await apiFetch(`${API_BASE}/documents/${d.id}`, {
    method: 'PUT',
    headers: await apiHeaders(ownerId, { share: shareCode, body: true }),
    body,
    signal: saveTimeoutSignal(body),
  });
  await expectOkVoid(res, 'save document meta');
}

// Create a brand-new document with an optional initial set of tabs.
// Returns the meta + tab summaries the API stored. The live app uses
// this when the welcome flow commits a fresh id so the very first
// per-tab fetch lands on a populated row.
export async function apiCreateDocument(
  ownerId: string,
  // `teamId` / `folderId` are the placement, filed by the create itself and refused by name when
  // invalid (docs/specs/013-workspace/folders.md "Placement on create"). `createdAt` /
  // `presentation` are for an Offline Mode sync (docs/specs/006-document/offline-mode.md), which must
  // carry what the offline record held: the server copy is all that is left once the local one is
  // deleted. `createdAt` / `savedAt` also date an imported board as the board
  // (docs/specs/015-api/api.md "Document dates").
  d: {
    id: string;
    name: string;
    tabs?: Tab[];
    teamId?: string | null;
    // A folder; `null` = the root of the space, chosen on purpose; `undefined` = no choice.
    folderId?: string | null;
    // What the new document opens as (docs/specs/013-workspace/default-folders.md): with no place
    // chosen, the server files it in the person's default folder for it. Left out by a create that
    // keeps a place the document already has (duplicate, an Offline Mode sync, a Drive mirror copy).
    intent?: CreationIntent;
    createdAt?: number;
    savedAt?: number;
    presentation?: string | null;
    // Whether making it is a use, so it joins Explorer Home's Jump Back In at once
    // (docs/specs/015-api/api.md "Marking a document used"). Only `false` travels: absent is the
    // server's own default, a making that counts.
    markUsed?: boolean;
    // Seed items (docs/specs/026-plan/items.md): an offline document's, on sync.
    items?: ItemCreate[];
    // Sheets (docs/specs/029-sheets/sheet-store.md "Offline documents", "Copies"), whole.
    sheets?: SheetCreateRequest[];
    // The type catalogue (docs/specs/026-plan/item-types.md): a copy's, a sync's or a Drive file's.
    itemTypes?: ItemTypeCatalogue | null;
    // Text document tabs opened from files (docs/specs/034-text-documents/files-and-print.md "Opening"), or a copy's
    // live states (live-editing-and-storage.md "Copies"), base64.
    textDocuments?: (
      | { tabId: string; file: string; type?: TextDocumentImportType }
      | { tabId: string; state: string }
    )[];
    // PDF tabs made with their live changes (docs/specs/035-pdf-documents/live-editing-and-storage.md "Copies, the
    // Trash and versions"): a Yjs update, base64.
    pdfDocuments?: { tabId: string; state: string }[];
    // A spreadsheet's workbook record (docs/specs/029-sheets/spreadsheet.md "Making a spreadsheet"): its tabs are
    // all sheet tabs, its sheets in `sheets`.
    workbook?: WorkbookRecord;
    // What a reMarkable notebook made (docs/specs/020-import-export/remarkable-import.md "Notebook origin").
    notebookOrigin?: NotebookOriginInput;
    // The documents its pictures come from (docs/specs/009-elements/images.md "Carried by a create"): a copy made in
    // the browser shows them to everyone who reads it, whoever uploaded them.
    imagesFrom?: readonly string[];
  },
  // Set by the Offline Mode sync path (docs/specs/006-document/offline-mode.md). A sync is a plain POST, so
  // without this the worker records it as a brand-new document being created.
  opts: { conversion?: DocumentConversion } = {},
): Promise<LiveDoc> {
  const res = await apiFetch(`${API_BASE}/documents`, {
    method: 'POST',
    headers: await apiHeaders(ownerId, {
      body: true,
      ...(opts.conversion ? { extra: { [DOCUMENT_CONVERSION_HEADER]: opts.conversion } } : {}),
    }),
    body: JSON.stringify({
      id: d.id,
      name: d.name,
      tabs: (d.tabs ?? []).map(tabForWire),
      ...(d.teamId ? { teamId: d.teamId } : {}),
      // `null` is the space's root chosen on purpose; absent is no choice, where a default folder
      // may answer (docs/specs/013-workspace/folders.md "Placement on create").
      ...(d.folderId !== undefined ? { folderId: d.folderId } : {}),
      ...(d.intent ? { intent: d.intent } : {}),
      ...(d.createdAt !== undefined ? { createdAt: d.createdAt } : {}),
      ...(d.savedAt !== undefined ? { savedAt: d.savedAt } : {}),
      ...(d.presentation ? { presentation: d.presentation } : {}),
      ...(d.markUsed === false ? { markUsed: false } : {}),
      ...(d.items && d.items.length ? { items: d.items } : {}),
      // The sheet store (docs/specs/029-sheets/sheet-store.md "Offline documents", "Copies"): typed since Sheets
      // shipped but never sent, so a sync came up short of its sheets and kept the local copy, and a duplicate or
      // a Drive import landed without them.
      ...(d.sheets && d.sheets.length ? { sheets: d.sheets } : {}),
      // The type catalogue rides the create (a copy's, a Plan template's card types); absent is the default types.
      ...(d.itemTypes ? { itemTypes: d.itemTypes } : {}),
      ...(d.textDocuments && d.textDocuments.length ? { textDocuments: d.textDocuments } : {}),
      ...(d.pdfDocuments && d.pdfDocuments.length ? { pdfDocuments: d.pdfDocuments } : {}),
      ...(d.workbook ? { workbook: d.workbook } : {}),
      ...(d.notebookOrigin ? { notebookOrigin: d.notebookOrigin } : {}),
      ...(d.imagesFrom?.length ? { imagesFrom: d.imagesFrom } : {}),
    }),
  });
  const { document: liveDoc } = await expectOk<DocumentResponse>(res, 'create document');
  return liveDoc;
}

// Moves the document to the Trash (docs/specs/013-workspace/trash.md): the
// api's for a cloud document, this browser's for an Offline Mode one.
export async function apiDeleteDocument(ownerId: string, id: string): Promise<void> {
  if (await isOfflineId(id)) return offlineTrashDocument(id, Date.now());
  // Owner-gated server-side as of the security fix — without the
  // identity headers the worker would 400 / 403. apiHeaders prefers
  // the session Bearer when a token provider is registered, falls
  // through to X-Owner-Id otherwise (docs/specs/014-identity/auth-and-guest-access.md, docs/specs/015-api/api.md).
  return apiDelete(`${API_BASE}/documents/${id}`, ownerId, {
    action: 'delete document',
    purge: { sourceType: 'document', sourceId: id },
  });
}

// The personal library and, beside it, the newest documents of the teams the caller has joined: the
// team ones feed only the recent lists (Welcome back, Jump Back In), never the personal library views.
export type DocumentListing = {
  documents: DocumentSummary[];
  teamRecent: TeamRecentDocument[];
};

async function _apiListDocumentsWithTeamRecent(ownerId: string): Promise<DocumentListing> {
  // Offline documents (docs/specs/006-document/offline-mode.md) are browser-local; list them alongside the
  // cloud ones. If the cloud fetch fails but offline documents exist (e.g. no
  // network), still return those rather than failing the whole Explorer.
  // The local Trash keeps its 30 days by being swept whenever the app lists
  // documents (docs/specs/013-workspace/trash.md, "The local Trash").
  await offlinePurgeExpiredTrash(Date.now()).catch(() => 0);
  const offline = await offlineListDocuments().catch(() => [] as DocumentSummary[]);
  try {
    const res = await apiFetch(`${API_BASE}/documents?include=${TEAM_RECENT_INCLUDE}`, {
      headers: await apiHeaders(ownerId),
    });
    const { documents: liveDocs, teamRecent = [] } = await expectOk<DocumentListResponse>(
      res,
      'list',
    );
    // Dedupe by id: legacy data (pre ghost-row fix) can hold BOTH an offline
    // record and a same-id server row. The offline copy wins — it is what the
    // dispatch loads for that id — and dropping the twin keeps React keys
    // unique in every list.
    const offlineIds = new Set(offline.map((o) => o.id));
    const documents = [...offline, ...liveDocs.filter((d) => !offlineIds.has(d.id))];
    // The landing page's returning-visitor fan reads this (docs/specs/019-marketing/returning-visitor.md).
    // A document in This Browser has no server snapshot, so it is drawn here from the offline store
    // (lib/local-snapshot.ts, loaded only when one is wanted) rather than asked of the server, where it
    // could only 404 (once per save, since the version is in the key). A guest's documents start local.
    rememberRecentDiagrams(ownerId, [...documents, ...teamRecent], (id, savedAt) =>
      offlineIds.has(id)
        ? import('@/lib/local-snapshot').then((m) => m.localSnapshotSvg(id))
        : apiFetchDocumentThumbnailSvg(ownerId, id, { version: savedAt }),
    );
    return { documents, teamRecent };
  } catch (e) {
    if (offline.length > 0) return { documents: offline, teamRecent: [] };
    throw e;
  }
}
export const apiListDocumentsWithTeamRecent = dedupeInFlight(
  _apiListDocumentsWithTeamRecent,
  (ownerId) => ownerId,
);

// The personal library (and this browser's Offline Mode documents).
export async function apiListDocuments(ownerId: string): Promise<DocumentSummary[]> {
  return (await apiListDocumentsWithTeamRecent(ownerId)).documents;
}

// What a snapshot is asked for with: `version` (the document's savedAt) busts the browser cache, `shareCode`
// authorises a shared row, `appearance` draws it in the viewer's half (document-snapshots.md "In the viewer's half";
// absent, it is drawn as stored), and `size` asks for its picture ("Pictures"; absent, the SVG).
type ThumbnailFetch = {
  version?: number;
  shareCode?: string | null;
  appearance?: Appearance;
  size?: ThumbnailSize;
};

// Fetch a document's picture (docs/specs/006-document/document-snapshots.md "Pictures") and return a blob URL
// for an `<img src>` plus the document's background colour. Native `<img>`
// can't send auth headers, so — like apiFetchImageBlobUrl — the bytes
// come through the authenticated client (Authorization / X-Owner-Id, plus
// X-Share-Code for a shared row) and get wrapped in a blob URL the caller
// revokes on unmount. `version` (the document's savedAt) rides as `?v=`
// purely to bust the browser/edge cache when the document changes; the
// worker ignores it. Returns null on 404 / 403 / 503 (empty document, no
// access, no R2) so the Explorer row falls back to its generic icon.
export async function apiFetchDocumentThumbnailUrl(
  ownerId: string,
  documentId: string,
  opts: ThumbnailFetch = {},
): Promise<{ url: string; backgroundColor: string | null } | null> {
  const res = await fetchThumbnail(ownerId, documentId, opts);
  if (!res) return null;
  if (res.headers.get('Content-Type')?.startsWith('image/png')) {
    const backgroundColor = res.headers.get(THUMBNAIL_BACKGROUND_HEADER);
    return { url: URL.createObjectURL(await res.blob()), backgroundColor };
  }
  const svg = await res.text();
  // The letterbox matches the document's own background (svgBackgroundColor, the snapshot's first
  // rect) instead of a generic slate.
  const backgroundColor = svgBackgroundColor(svg);
  // The server's renderer would have drawn this one wrong, so the browser draws it, once.
  const bitmap = opts.size ? await snapshotBitmap(svg, opts.size) : null;
  const picture = bitmap ?? new Blob([scalableSnapshotSvg(svg)], { type: 'image/svg+xml' });
  return { url: URL.createObjectURL(picture), backgroundColor };
}

// The snapshot SVG's text, through the authenticated client; null on 404 / 403 / 503 (empty
// document, no access, no R2). Behind the Explorer's thumbnails and the landing page's Welcome back
// (docs/specs/019-marketing/returning-visitor.md).
export async function apiFetchDocumentThumbnailSvg(
  ownerId: string,
  documentId: string,
  opts: ThumbnailFetch = {},
): Promise<string | null> {
  return (await fetchThumbnail(ownerId, documentId, opts))?.text() ?? null;
}

async function fetchThumbnail(
  ownerId: string,
  documentId: string,
  opts: ThumbnailFetch,
): Promise<Response | null> {
  const params = new URLSearchParams();
  if (opts.version != null) params.set('v', String(opts.version));
  if (opts.appearance) params.set('appearance', opts.appearance);
  if (opts.size) params.set('size', opts.size);
  const qs = params.toString();
  const url = `${API_BASE}/documents/${encodeURIComponent(documentId)}/thumbnail${qs ? `?${qs}` : ''}`;
  const headers = new Headers(await apiHeaders(ownerId, { share: opts.shareCode ?? null }));
  const res = await apiFetch(url, { headers });
  await reportServerError(res, 'read thumbnail');
  return res.ok ? res : null;
}

// ---------------------------------------------------------------------
// shared_with — "Shared with you" (migration 0010)
// ---------------------------------------------------------------------

// The "Shared with you" row shape now lives in @livedoc/api-schema
// (the api worker emits it via listSharedWith), imported above and
// re-exported here so the existing `@/lib/api-client` / `./api/documents`
// import paths keep resolving unchanged. See that package for the
// per-field rationale.
export type { SharedWithItem };

// List documents that have been shared with this owner (i.e. the
// owner previously opened a share link for them and was identified
// to the api at the time). Returns newest-interaction-first.
// Same dedupe rationale as apiListDocuments: editor + /new +
// /explorer all mount surfaces that fire this on first paint.
async function _apiListSharedWith(ownerId: string): Promise<SharedWithItem[]> {
  const res = await apiFetch(`${API_BASE}/shared`, { headers: await apiHeaders(ownerId) });
  const { shared } = await expectOk<{ shared: SharedWithItem[] }>(res, 'list shared');
  return shared;
}
export const apiListSharedWith = dedupeInFlight(_apiListSharedWith, (ownerId) => ownerId);

// Dismiss a single "shared with you" row.
export async function apiDismissSharedWith(ownerId: string, documentId: string): Promise<void> {
  return apiDelete(`${API_BASE}/shared/${documentId}`, ownerId, {
    action: 'dismiss shared',
    allow404: false,
  });
}

// This caller may not open the document (403, 404), or nobody may (410, the Trash). A 401 is about the credential, which
// the page may get anew, not about its access.
const ACCESS_REFUSED: ReadonlySet<number> = new Set([403, 404, 410]);

// Ask the room-ticket door, retried with a short backoff over a network error, a 429 or a 5xx: a session has no other
// way into its room. The api's refusal answers `refused`; `failed` could not find out.
async function askRoomTicketDoor(
  ownerId: string,
  documentId: string,
  shareCode: string | null,
  renew?: string,
): Promise<Response | 'refused' | 'failed'> {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 500 * attempt));
    try {
      const res = await apiFetch(`${API_BASE}/documents/${documentId}/room-ticket`, {
        method: 'POST',
        headers: await apiHeaders(ownerId, { share: shareCode, body: renew !== undefined }),
        ...(renew === undefined ? {} : { body: JSON.stringify({ renew }) }),
      });
      await reportServerError(
        res,
        renew === undefined ? 'create room ticket' : 'renew room access',
      );
      if (res.ok) return res;
      if (ACCESS_REFUSED.has(res.status)) return 'refused';
      // Any other answer about the request itself is the same the next time (409: the room no longer waits for it).
      if (res.status >= 400 && res.status < 500 && res.status !== 429) return 'failed';
    } catch {
      // Network error — retry.
    }
  }
  return 'failed';
}

/** How showing this page's access again to its room went (docs/specs/015-api/api.md "An admission has an end"). */
export type RoomRenewal = 'renewed' | 'refused' | 'failed';

export async function apiRenewRoomAdmission(
  ownerId: string,
  documentId: string,
  shareCode: string | null,
  ask: string,
): Promise<{ outcome: RoomRenewal; adderKey?: string }> {
  const res = await askRoomTicketDoor(ownerId, documentId, shareCode, ask);
  if (typeof res === 'string') return { outcome: res };
  const body = (await res.json().catch(() => ({}))) as Partial<RoomRenewalResponse>;
  return typeof body.adderKey === 'string'
    ? { outcome: 'renewed', adderKey: body.adderKey }
    : { outcome: 'renewed' };
}

// Mint a one-time WebSocket room ticket (docs/specs/015-api/api.md "Realtime model"). The WS upgrade
// can't carry headers, so every session proves access here over normal REST (the Bearer token, the
// signed guest id, the share code and its password) and rides the returned ticket on the upgrade URL as
// `?t=`, the only thing that URL carries. `refused`: the api lets this page in no more. Null on any other
// failure: that upgrade is refused and the connector mints again on its next reconnect.
export async function apiCreateRoomTicket(
  ownerId: string,
  documentId: string,
  shareCode: string | null = null,
): Promise<RoomTicketResponse | 'refused' | null> {
  const res = await askRoomTicketDoor(ownerId, documentId, shareCode);
  if (typeof res === 'string') return res === 'refused' ? res : null;
  const { ticket, adderKey } = (await res.json().catch(() => ({}))) as Partial<RoomTicketResponse>;
  if (typeof ticket !== 'string' || ticket.length === 0) return null;
  // A Participant's own adder key (docs/specs/013-workspace/share-roles.md): which stickies are its own.
  return typeof adderKey === 'string' && adderKey.length > 0 ? { ticket, adderKey } : { ticket };
}

// Copy a document (typically one shared with the caller) into the
// caller's own files. Returns the new document. Optional shareCode
// covers the "visitor just arrived via share URL, no shared_with
// row yet" path — when present the api worker uses it as the
// authorisation proof instead of looking up shared_with.
export async function apiCopyDocument(
  ownerId: string,
  sourceId: string,
  opts: {
    name?: string;
    shareCode?: string | null;
    // The Copy document dialog's choices (docs/specs/034-text-documents/files-and-print.md "Make a copy"): the
    // copier's own folder (null: Documents) and what a text document keeps of its review. Absent: all of it.
    folderId?: string | null;
    comments?: boolean;
    resolved?: boolean;
    // Share it with the same people (the owner's only); sent only when true.
    share?: boolean;
  } = {},
): Promise<{ document: LiveDoc; shared: boolean | null }> {
  const { name, folderId, comments, resolved, share } = opts;
  const res = await apiFetch(`${API_BASE}/documents/${sourceId}/copy`, {
    method: 'POST',
    headers: await apiHeaders(ownerId, { body: true, share: opts.shareCode ?? null }),
    body: JSON.stringify({ name, folderId, comments, resolved, ...(share ? { share } : {}) }),
  });
  // `shared` answers a share asked for: false when the copy was made but left private.
  const body = await expectOk<DocumentResponse & { shared?: boolean }>(res, 'copy document');
  return { document: body.document, shared: body.shared ?? null };
}

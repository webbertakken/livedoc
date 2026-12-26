// The room's internal endpoints (docs/specs/015-api/api.md, Realtime model): calls the api worker makes into the
// Durable Object after a privileged action. Not exposed publicly: the worker stubs the DO via
// `env.DOCUMENT_ROOM.get(...).fetch(...)`, which never traverses Cloudflare's edge, so these paths are implicitly
// internal and their bodies trusted. Every other request is a WebSocket upgrade, which the room answers itself.
import {
  parseStoredLevel,
  TEXT_DOCUMENT_STATE_VECTOR_HEADER,
  TEXT_DOCUMENT_VIEWER_COPY_HEADER,
  type AccessLevel,
  LIVE_TAB_ID_TAKEN,
} from '@livedoc/api-schema';
import { base64OfBytes } from '@livedoc/text-documents';
import { opForTheWire } from '@livedoc/document';
import { parseAccessCloseMatch, type AccessCloseMatch } from './room-access';
import {
  parseAdmissionRenewal,
  type AdmissionRenewal,
  type RenewalOutcome,
} from './room-admission';
import type { LiveTabReplaced, PostedOutcome } from './live-tabs/room-live-tabs';
import type { VersionWrite, VersionWriteError } from './live-versions/room-live-tab-versions';
import {
  parseViewerCopyRead,
  type ViewerCopyPlace,
  type ViewerCopyReader,
  type ViewerCopyState,
} from './text-documents/room-viewer-copies';
import {
  parseLiveTabVersionWrite,
  type LiveTabVersionWriteRequest,
} from './live-versions/version-write';
import { wireVersion } from './live-versions/version-wire';

const RENEWAL_STATUS: Record<RenewalOutcome, number> = {
  renewed: 204,
  unknown: 404,
  narrowed: 409,
};

/** The room's surface the internal endpoints act on. */
export type InternalRoom = {
  broadcastSystemOp: (op: unknown) => void;
  broadcastOrderedSystemOp: (op: unknown) => void;
  // After an ordered op is relayed: what follows a stored write (a spreadsheet's notice windows, settings.md).
  afterOrderedOp: () => Promise<void>;
  closeSessionsOfChangedLink: (op: unknown) => void;
  closeAllIfTrashed: (op: unknown) => void;
  clearAgentsFor: (op: unknown) => Promise<void>;
  closeSessionsForAccessChange: (close: AccessCloseMatch) => void;
  renewAdmission: (renewal: AdmissionRenewal) => RenewalOutcome;
  purge: () => Promise<void>;
  handleAgentPresence: (request: Request, url: URL) => Promise<Response>;
  handleQaWrite: (request: Request) => Promise<Response>;
  sequenceMutation: (from: string, op: unknown) => number;
  readSelections: (tabId: string, person: string) => Promise<unknown>;
  readLedger: (tabId: string) => Promise<unknown>;
  epoch: () => string;
  acceptPostedLiveTab: (
    frame: string,
    documentId: string,
    tabId: string,
    update: Uint8Array,
    sent: { level: AccessLevel; on?: string; adderKey?: string | null },
  ) => Promise<PostedOutcome>;
  // A live tab's replacement asked through a door, judged as a socket's is; null when no kind takes the op.
  replaceLiveTab: (
    documentId: string,
    level: AccessLevel,
    op: unknown,
  ) => Promise<LiveTabReplaced | null>;
  writeLiveTabVersion: (write: LiveTabVersionWriteRequest) => Promise<VersionWrite>;
  readViewerCopy: (place: ViewerCopyPlace, reader?: ViewerCopyReader) => Promise<ViewerCopyState>;
};

// What a text document's version write answers (live-editing-and-storage.md "The api").
const VERSION_ERROR_STATUS: Record<VersionWriteError, number> = {
  version_not_found: 404,
  named_versions_full: 409,
  version_signed: 409,
  blob_missing: 409,
  tab_locked: 409,
};

// What the door's route answers for each outcome of a live tab's update (text-document-routes.ts).
const POSTED_STATUS: Record<PostedOutcome, number> = {
  stored: 204,
  decode: 400,
  'wrong-kind': 404,
  'no-store': 503,
  level: 403,
  'not-yours': 403,
  'id-taken': 403,
  unreadable: 409,
  'stands-elsewhere': 412,
  locked: 423,
  characters: 413,
  state: 413,
};

// What the replacement door answers for a refusal before any judge (a judged one is 409, named).
const UNJUDGED_STATUS: Readonly<Record<string, number>> = {
  shape: 400,
  'wrong-kind': 404,
  'no-store': 503,
};

// The room ops the worker originates through /mutation: a view-role visitor's comment, an agent
// changeset, a tab rename (docs/specs/024-agents/agent-changesets.md).
const WORKER_MUTATION_KINDS = new Set(['el-delta', 'changeset', 'tab-meta', 'document-meta']);

/** Answer an internal endpoint, or null when the request is none of them. */
export async function answerInternal(
  room: InternalRoom,
  request: Request,
  url: URL,
): Promise<Response | null> {
  // Internal fan-out endpoint, called by the api worker after a
  // privileged action that every connected client should learn
  // about immediately (e.g. share-link revocation). Not exposed
  // publicly: the worker stubs the DO via `env.DOCUMENT_ROOM.get(...)
  // .fetch(...)`, which never traverses Cloudflare's edge, so the
  // path is implicitly internal. Body is `{ op: RoomOp }` and the
  // op gets broadcast with a synthetic `from: 'system'` so the
  // frontend handler can distinguish it from a peer's op.
  if (request.method === 'POST' && url.pathname === '/broadcast') {
    const body = await readBody(request);
    const op = body?.op;
    if (!op) return new Response('missing op', { status: 400 });
    // `ordered` asks for a seq + a catch-up log slot: a system op that
    // changes the document (a Q&A board write, docs/specs/012-collaboration/qa-board.md) must replay to a
    // peer whose socket blipped, the same as a peer's own mutation would.
    if (body.ordered === true) {
      room.broadcastOrderedSystemOp(op);
      await room.afterOrderedOp();
    } else room.broadcastSystemOp(op);
    room.closeSessionsOfChangedLink(op);
    room.closeAllIfTrashed(op);
    await room.clearAgentsFor(op);
    return new Response(null, { status: 204 });
  }
  // Internal, like /broadcast: an access change the api made (a share password set, a member
  // leaving their team) ends the sessions it affects, and tells nobody else
  // (docs/specs/015-api/api.md "Access changes end the sessions they affect").
  if (request.method === 'POST' && url.pathname === '/close-sessions') {
    const close = parseAccessCloseMatch(await readBody(request));
    if (!close) return new Response('unknown match', { status: 400 });
    room.closeSessionsForAccessChange(close);
    return new Response(null, { status: 204 });
  }
  // Internal, like /broadcast: a page the room asked to show its access again did so, through the door that minted
  // its ticket (docs/specs/015-api/api.md "An admission has an end").
  if (request.method === 'POST' && url.pathname === '/renew-admission') {
    const renewal = parseAdmissionRenewal(await readBody(request));
    if (!renewal) return new Response('not a renewal', { status: 400 });
    return new Response(null, { status: RENEWAL_STATUS[room.renewAdmission(renewal)] });
  }
  // Internal, like /broadcast: the document was removed for good (a Trash purge, Take Offline, account
  // deletion), so everything the room kept about it goes too (docs/specs/015-api/api.md "Purging a room").
  if (request.method === 'POST' && url.pathname === '/purge') {
    await room.purge();
    return new Response(null, { status: 204 });
  }
  if (url.pathname === '/presence' && (request.method === 'PUT' || request.method === 'DELETE')) {
    return room.handleAgentPresence(request, url);
  }
  if (request.method === 'POST' && url.pathname === '/qa') {
    return room.handleQaWrite(request);
  }
  // Internal: a document change the WORKER made (docs/specs/012-collaboration/collab-race-hardening.md), relayed into the
  // ordered stream like a peer's mutation: sequenced, logged for catch-up,
  // sent to everybody. A view-role visitor's comment is written by the api,
  // not by a client socket (the room refuses view-role mutations), so
  // without this editors never saw it and their next save erased it. An agent
  // changeset, a tab rename (tab-meta) and a document rename (document-meta) the api applied
  // (docs/specs/024-agents/agent-changesets.md)
  // take the same path, one seq and one catch-up slot each whatever their size.
  // Internal: a live tab's update sent by the door (docs/specs/034-text-documents/live-editing-and-storage.md
  // "Sending"; kinds-outside-the-canvas.md "Live state"), already gated by its route, which runs inside this room:
  // stored on the room's write queue, then relayed.
  if (request.method === 'POST' && url.pathname === '/live-tab-update') {
    const frame = url.searchParams.get('frame');
    const documentId = url.searchParams.get('document');
    const tabId = url.searchParams.get('tab');
    if (!frame || !documentId || !tabId) return new Response('bad update', { status: 400 });
    const update = new Uint8Array(await request.arrayBuffer());
    // The route says its caller's level; one this room does not know reads as the lowest.
    const level = parseStoredLevel(url.searchParams.get('level'));
    const on = url.searchParams.get('on');
    // The caller's adder key, which the route derived from its identity (share-roles.md "Integrity").
    const adderKey = url.searchParams.get('adder');
    const sent = { level, adderKey, ...(on === null ? {} : { on }) };
    const outcome = await room.acceptPostedLiveTab(frame, documentId, tabId, update, sent);
    // A refused edit names its limit ("Refused edits").
    if (outcome === 'characters' || outcome === 'state')
      return Response.json({ limit: outcome }, { status: POSTED_STATUS[outcome] });
    if (outcome === 'not-yours')
      return Response.json({ name: 'not_your_mark' }, { status: POSTED_STATUS[outcome] });
    if (outcome === 'id-taken')
      return Response.json({ name: LIVE_TAB_ID_TAKEN }, { status: POSTED_STATUS[outcome] });
    return new Response(null, { status: POSTED_STATUS[outcome] });
  }
  // Internal: a live tab's replacement asked without a socket (docs/specs/035-pdf-documents/live-editing-and-storage.md
  // "Replacing the stored file", by POST .../stored), already gated by its route, which says its caller's level:
  // judged on the room's write queue as a socket's asking is, and answered with the refusal's name.
  if (request.method === 'POST' && url.pathname === '/live-tab-replace') {
    const documentId = url.searchParams.get('document');
    if (!documentId) return new Response('bad replacement', { status: 400 });
    const level = parseStoredLevel(url.searchParams.get('level'));
    const replaced = await room.replaceLiveTab(documentId, level, (await readBody(request))?.op);
    if (!replaced) return Response.json({ refusal: 'shape' }, { status: 400 });
    if (replaced.ok) return Response.json({ ok: true });
    const status = replaced.judged ? 409 : (UNJUDGED_STATUS[replaced.refusal] ?? 400);
    return Response.json({ refusal: replaced.refusal }, { status });
  }
  // Internal: naming or restoring a text document's or a PDF document's version (live-editing-and-storage.md "The api";
  // version-history.md "The api"), already gated by its route as an edit of the tab: run on the room's write queue.
  if (request.method === 'POST' && url.pathname === '/live-tab-version') {
    const write = parseLiveTabVersionWrite(await readBody(request));
    if (!write) return new Response('bad version write', { status: 400 });
    const result = await room.writeLiveTabVersion(write);
    return result.ok
      ? Response.json({ version: wireVersion(write.frame, result.version) })
      : Response.json({ error: result.error }, { status: VERSION_ERROR_STATUS[result.error] });
  }
  // Internal: a Viewer's read of a text document tab's state (live-editing-and-storage.md "A Viewer's copy"), gated by
  // its route as a read at the Viewer's level: answered from the tab's Viewer copy, on the write queue.
  if (request.method === 'POST' && url.pathname === '/text-document-viewer-state') {
    const read = parseViewerCopyRead(await readBody(request));
    if (!read) return new Response('bad viewer state read', { status: 400 });
    const answer = await room.readViewerCopy(read.place, read.reader);
    if (!answer.ok)
      return Response.json(
        { error: answer.error },
        { status: answer.error === 'viewer_copy_changed' ? 409 : 503 },
      );
    return new Response(answer.state.slice().buffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/octet-stream',
        [TEXT_DOCUMENT_STATE_VECTOR_HEADER]: base64OfBytes(answer.vector),
        [TEXT_DOCUMENT_VIEWER_COPY_HEADER]: answer.id,
      },
    });
  }
  if (request.method === 'POST' && url.pathname === '/mutation') {
    const op = (await readBody(request))?.op;
    const kind = (op as { kind?: unknown } | undefined)?.kind;
    if (typeof kind !== 'string' || !WORKER_MUTATION_KINDS.has(kind)) {
      return new Response('bad op', { status: 400 });
    }
    room.sequenceMutation('system', opForTheWire(op));
    return new Response(null, { status: 204 });
  }
  // Internal: a tab's collaboration ledger (docs/specs/012-collaboration/collab-race-hardening.md phase 3), which the
  // api merges into a save before writing D1 so a stale snapshot can't
  // erase an answer the room has seen. Same trust argument as /broadcast:
  // only the worker can reach it.
  // Internal: every selection on a tab, for the api's held check
  // (docs/specs/024-agents/agent-changesets.md "Held elements"). Same trust argument as
  // /broadcast: only the worker can reach it.
  if (request.method === 'GET' && url.pathname === '/selections') {
    const tabId = url.searchParams.get('tab');
    if (!tabId) return new Response('missing tab', { status: 400 });
    const selections = await room.readSelections(tabId, url.searchParams.get('person') ?? '');
    return Response.json({ selections });
  }
  if (request.method === 'GET' && url.pathname === '/ledger') {
    const tabId = url.searchParams.get('tab');
    if (!tabId) return new Response('missing tab', { status: 400 });
    // The saver's cursor is only meaningful in this room's epoch. From any
    // other, we can't tell what it has seen, so merge nothing.
    if (url.searchParams.get('epoch') !== room.epoch()) {
      return Response.json({ elements: {} });
    }
    return Response.json(await room.readLedger(tabId));
  }
  return null;
}

// The JSON body of an internal worker call (`{ op, ordered? }`), or null
// when it doesn't parse as an object.
async function readBody(request: Request): Promise<{ op?: unknown; ordered?: unknown } | null> {
  try {
    const body: unknown = await request.json();
    return body && typeof body === 'object' ? body : null;
  } catch {
    return null;
  }
}

import type { PdfAsker } from '../pdf-reader/reader-time';
import type { ArticleWritingDigest } from '@livedoc/text-documents';
import type { PagesRoomRun, PagesRunLanding } from '../pages-migration/pages-migration-run';
import type { PagesRoomRestore } from '../pages-migration/pages-migration-restore';
import type { CopiedReviewChoice } from '@livedoc/text-documents';
import { DurableObject } from 'cloudflare:workers';
import { DOCUMENT_ID_HEADER } from './document-client';
import { json } from '../responses';
import { takeLegacyState } from './legacy-handover';
import {
  ACCESS_CHANGED_CLOSE,
  ADMISSION_LAPSED_REASON,
  DOCUMENT_MIGRATED_CLOSE,
  DOCUMENT_MIGRATED_REASON,
  WORKBENCH_ENDED_CLOSE,
  DOCUMENT_FORMAT,
  DOCUMENT_TRASHED_CLOSE,
  isRoomOpRef,
  levelAtLeast,
  parseBuildId,
  parseStoredLevel,
  ROOM_PING,
  ROOM_PONG,
  roomIsFull,
  senderShownFor,
  settleContentOp,
  SYSTEM_SENDER,
  VIEWER_COPY_CHANGED_CLOSE,
  type AccessLevel,
} from '@livedoc/api-schema';
import { opForTheWire, stampCommentAuthor } from '@livedoc/document';
import { RoomParticipantWrites } from '../room-participant';
import { RoomLedgerStore } from '../room-ledger-store';
import { RoomPicks } from '../room-picks';
import { RoomLivePoll } from '../room-live-poll';
import { RoomSelectionStore, selectionFromOp, type LiveSession } from '../room-selections';
import {
  agentPresenceLog,
  answerAgentPresence,
  clearAgentsForOp,
  RoomAgentPresence,
} from '../room-agent-presence';
import type { ClientMessage, Env, ParticipantPresence, ServerMessage } from '../types';
import { reportServerEvent } from '../server-telemetry';
import { multiplayerDecision } from '../room-multiplayer';
import {
  type LoggedOp,
  MAX_TAB_ID_LEN,
  admitFrame,
  helloPresence,
  resolveCatchup,
} from '../document-room-rules';
import { followerIdsOf, followTargetOf } from '../room-follows';
import { opForScope, opTabOf, type DrawingOf } from '../room-scope';
import { storedDrawingOf } from './room-drawing-of';
import { recheckAdmittedLink } from '../room-link-recheck';
import { isShareLinkOp, linkOpFor } from '../room-link-op';
import { gateClientOp } from '../room-op-gate';
import { LIVE_TAB_KINDS } from '../live-tabs/live-tab-kinds';
import { tabSavedBy } from '../live-tabs/tab-saved-by';
import { RoomLiveTabs } from '../live-tabs/room-live-tabs';
import { storedUpdates } from '../live-tabs/live-tab-store';
import { TEXT_DOCUMENT_LIVE_TAB } from '../text-documents/text-document-live-tab';
import { RoomLiveTabVersions, type VersionWrite } from '../live-versions/room-live-tab-versions';
import { TEXT_DOCUMENT_VERSIONED } from '../text-documents/text-document-versions';
import { PDF_LIVE_TAB } from '../pdf-documents/pdf-live-tab';
import { PDF_VERSIONED } from '../pdf-documents/pdf-versions';
import { restoreEarlierPdfVersion } from '../pdf-documents/pdf-version-restore';
import { RoomTextDocumentNotices } from '../text-documents/room-text-document-notices';
import { RoomSheetNotices } from '../sheet-notices/room-sheet-notices';
import {
  applyLiveTabVersionWrite,
  type LiveTabVersionWriteRequest,
  type VersionedFrame,
} from '../live-versions/version-write';
import {
  RoomViewerCopies,
  type ViewerCopyPlace,
  type ViewerCopyReader,
  type ViewerCopyState,
} from '../text-documents/room-viewer-copies';
import type { ImageReader } from '../db/image-holds';
import { lastStaleOnly, readerOpOf, type ForReaders, type ReaderOps } from './room-reader-ops';
import { getTab } from '../db/tabs';
import { tabShowsEveryCard } from '@livedoc/items';
import { RoomScopedStructure } from '../room-scoped-structure';
import { answerInternal, type InternalRoom } from '../room-internal';
import { rosterFrames, type RosterEntry } from '../room-roster';
import {
  admittedPersonOf,
  sessionMatchesAccessClose,
  type AccessCloseMatch,
  type AdmittedPerson,
} from '../room-access';
import { renewalCovers, type AdmissionRenewal, type RenewalOutcome } from '../room-admission';
import type { FacilitatorState } from '../facilitator';
import { RoomFacilitator } from '../room-facilitator';

import { writeQaAction, type QaWriteRequest } from '../qa-board-write';
import { RoomContent, RoomIdMismatchError, RoomNotReadyError } from './room-content';
import { alarmPart } from './room-alarm';
import type { MoveOutcome } from './content-move';
import type { DocumentRoomRpc } from './document-rpc';
import type { Item } from '@livedoc/items';
import type { ReportFileOutcome, RoomReport } from '../reports/report-kinds';
import type { SheetRowOutcome } from '../forms/sheet-response';
import type { SpreadsheetFormAsk, SpreadsheetFormRow } from '../forms/spreadsheet-response';
import type { ContentSummary } from '../db/content-summary';
import type { PagesRoomPlan } from '../pages-migration/pages-migration-count';
import type { DocumentCopy, DocumentOutline } from './document-content';
import type { CreateOutcome, DocumentSeed } from './document-create';
import type { RouteIdentity } from './document-route';
import type { ImportAnswer } from '@livedoc/sheets';
import type { RangeReadQuery } from '../routes/sheet-range-read';
import type { PdfInsertRead } from '../pdf-documents/pdf-insert-read';
import { RoomAdmissions } from './room-admissions';
import { askedAtDoor } from './room-door';
import { RoomWake } from './room-wake';
import { rowLedger } from '../written-rows/ledger-client';
import { withReadRetry } from '../ask-once-more';
import { withMeteredRows } from '../written-rows/metered-d1';
import { Payer, PAYER_HEADER } from '../written-rows/payer';
import { RoomFrames } from '../written-rows/room-frames';
import { meteredStorage, overlay, RoomRows } from '../written-rows/room-rows';
import { roomIsolate, ServerTiming, withServerTiming } from '../server-timing';
import type { SheetRoomDry } from '../sheets-migration/sheet-migration-dry';
import type { SheetRoomRestore } from '../sheets-migration/sheet-migration-restore';
import type { SheetRoomRun, SplitSpreadsheet } from '../sheets-migration/sheet-migration-run';
import type { ShareAnswer, ShareMessage, SharedTabCopy } from './tab-shares';
import {
  newSessionAttachment,
  payerOfSession,
  readSessionAttachment,
  verifiedSessionOf,
  type SessionAttachment,
} from '../room-session';
import { roomFullAnswer } from '../room-full';

// One Durable Object instance per document id. Holds the set of currently
// connected WebSockets plus their participant identity, and broadcasts
// presence + op messages so every client sees what every other client is
// doing in real time.
//
// State and conflict model (docs/specs/015-api/api.md, Realtime model): the room
// classifies each op by kind, orders mutations (seq within an epoch, kept in
// storage), rewrites comment authors, and keeps collaboration state in DO
// storage (the ledger, the live poll, the facilitator baton). It never holds
// the document: D1 does, written by clients over REST, except the Q&A board
// writes this room performs itself. Payloads stay `op: unknown` so the
// editor can evolve its vocabulary without changing the room. Two edits to
// the same element are last-writer-wins in room order.
//
// WebSocket HIBERNATION (why this shape): sockets are accepted via
// `state.acceptWebSocket()` and events arrive through the class-level
// `webSocketMessage` / `webSocketClose` / `webSocketError` handlers
// instead of per-socket `addEventListener`. That lets the runtime evict
// the DO from memory between messages while keeping every client's
// WebSocket open — an idle room (people connected, nobody moving a
// cursor) stops accruing duration billing instead of pinning the DO
// for the life of the longest session. The trade-offs this forces:
//
//   - Per-session state must survive eviction, so it lives in each
//     socket's serialized attachment (see SessionAttachment below),
//     not in an in-memory Map keyed by socket.
//   - Anything left in memory silently resets when the DO hibernates
//     and wakes (the constructor re-runs). Only `opRates` lives there,
//     and that reset is deliberately acceptable — see its comment.
//   - The keepalive is a `setWebSocketAutoResponse` pair (ROOM_PING answered
//     with ROOM_PONG, room-messages.ts): the runtime answers it without waking
//     the DO, so a client can learn its socket is still alive (or find out it
//     died silently, a laptop asleep or a NAT that dropped the connection)
//     without costing the room a wake per ping.

// Max ops a single session may broadcast per 1s window. Far above any
// legit client (cursor / laser broadcasts are throttled to a few dozen
// per second), so this only ever bites a flood.
const OP_RATE_CAP = 240;

// Max size (chars) of a single inbound WebSocket frame. A cursor / select /
// op frame is well under this; the cap stops a socket from broadcasting a
// huge payload to every peer in the room.
const MAX_MESSAGE_CHARS = 256 * 1024;

// Length clamp on the tab id we persist into the attachment from hello /
// tab-focus frames. Real tab ids are UUIDs (36 chars); the clamp only
// exists so a hostile frame can't balloon the attachment (see the size
// note on SessionAttachment). MAX_TAB_ID_LEN comes from ./document-room-rules,
// which owns the clamp it applies to a hello frame's tabId.

// How many recent mutation ops the room keeps for reconnect catch-up
// (docs/specs/012-collaboration/realtime-conflict-resolution.md, Level 1). A reconnecting client within this many ops of the
// live tail replays the delta; further behind, it re-hydrates from D1.
// Bounded so an idle-but-connected room can't grow the buffer without end;
// the log lives in memory (like opRates) and resets on hibernation, which
// only ever forces the safe path (a resync), never data loss.
const OP_LOG_LIMIT = 256;

// DO storage key holding `{ epoch, seq }` so the room keeps its ordering
// identity across a hibernation wake (docs/specs/012-collaboration/resync-without-reload.md).
const ORDER_STATE_KEY = 'order-state';

// How far ahead of the last op the stored seq runs while ops flow. Safe range 16 to 512.
const ORDER_AHEAD = 64;
const NOT_STORED = -1;

// The WebSocket protocol's own "try again later" (RFC 6455, registered with IANA).
const TRY_AGAIN_LATER_CLOSE = 1013;

// Close code for a socket whose share link was revoked or rescoped. In the
// 4000-4999 application range; the client reloads or leaves on the op itself.
const SHARE_LINK_CHANGED_CLOSE = 4003;

// When this session may write again, as the counter last said while the room was awake; null when it may.
const pauseOfSession = ({ pausedUntil = 0 }: SessionAttachment): number | null =>
  pausedUntil > Date.now() ? pausedUntil : null;

type OpMessage = Extract<ClientMessage, { kind: 'op' }>;
type AdmittedOp = Exclude<ReturnType<typeof gateClientOp>, { kind: 'drop' }>;

// Pointers and the like: relayed, and gone. An answer to a poll is relayed as they are, and stored.
const storesNothing = (gate: AdmittedOp, op: unknown): boolean =>
  gate.kind === 'relay' &&
  gate.presence &&
  (op as { kind?: unknown } | null)?.kind !== 'poll-answer';

// Every frame passes here on its way out: an op carries its sender only where the one rule lets it (room-sender.ts).
const signedAsShown = (message: ServerMessage): ServerMessage =>
  message.kind === 'op' ? { ...message, from: senderShownFor(message.op, message.from) } : message;

export class DocumentRoom extends DurableObject<Env | undefined> {
  state: DurableObjectState;
  // Per-session op-rate window (sliding 1s) so one connected peer can't
  // flood the room. Legit cursor / laser / edit ops are client-throttled
  // well under the cap; over-cap ops are silently dropped, not a
  // disconnect, so a brief burst just thins rather than kicking the peer.
  //
  // Deliberately in-memory (NOT in the attachment): hibernation resets it,
  // which merely re-opens a fresh 1s window on wake — the cap is a flood
  // gate, not an accounting ledger, and a flood keeps the DO awake anyway
  // so the window never resets mid-flood. Persisting it would add an
  // attachment write per frame for nothing. Entries are cleaned on
  // close / error / dead-send so the map can't leak across a long-lived
  // in-memory period.
  opRates: Map<WebSocket, { count: number; windowStart: number }> = new Map();

  // Ordering state for reconnect catch-up (docs/specs/012-collaboration/realtime-conflict-resolution.md, Level 1).
  //
  // `epoch` + `seq` are PERSISTED (docs/specs/012-collaboration/resync-without-reload.md); `opLog` is not. This split used
  // to be "all three in memory", on the reasoning that a hibernation wake
  // only ever forces a resync, which is safe and rare. The first half held;
  // the second didn't. Hibernation is routine — it's the whole point of the
  // WebSocket Hibernation API — so every wake minted a fresh epoch, and any
  // client that reconnected afterwards mismatched and resynced. Live
  // telemetry had `RealtimeResync` as the single most common client error.
  //
  // With both values restored on wake, a client that reconnects fully
  // caught-up matches the epoch AND satisfies `lastSeq >= this.seq`, so it
  // gets an empty delta instead of a resync. The cost is one storage write
  // per mutation op, which is dwarfed by the fan-out broadcast beside it.
  //
  // `opLog` stays in memory: it's a replay buffer, and a client that fell
  // behind across a wake genuinely did miss ops it can no longer be sent.
  // `floor` in sendCatchup already reports an empty log honestly, so that
  // client still resyncs — correctly, and now only when it really must.
  seq = 0;
  opLog: LoggedOp[] = [];
  // Stable for the life of the room, not per DO instantiation. Scopes seq
  // numbers: a client compares the epoch on an incoming op against the last
  // it saw to know whether the room restarted (seq reset) versus advanced.
  epoch: string = crypto.randomUUID();
  // Who is running the session (docs/specs/012-collaboration/facilitator.md), restored in the constructor.
  private baton: RoomFacilitator;
  get facilitator(): FacilitatorState {
    return this.baton.state;
  }
  // The collaboration ledger (docs/specs/012-collaboration/collab-race-hardening.md phase 3) and the running poll
  // (docs/specs/012-collaboration/collab-race-hardening.md), each in its own module; see room-ledger-store / room-live-poll.
  ledger: RoomLedgerStore;
  private readonly picks: RoomPicks;
  poll: RoomLivePoll;
  // The poll answers in flight, in arrival order (relayPollAnswer). Awaited by tests.
  pollAnswers: Promise<void>;
  // Each session's selection, for the api's held check (room-selections.ts).
  selections: RoomSelectionStore;
  // Agent presence entries (docs/specs/024-agents/agent-presence.md "Presence").
  agents: RoomAgentPresence;

  // The Q&A board write queue (docs/specs/012-collaboration/qa-board.md). Every board write for this document
  // runs through here ONE AT A TIME. A Durable Object only serialises the
  // synchronous parts of its handlers: while one write is awaiting D1, the
  // runtime happily starts the next request, and two read-modify-writes of the
  // same row would be exactly the race that once cost the dot vote its votes.
  // In memory because a queue only matters while requests are in flight; a
  // hibernation wake has none.
  // The tab write queue (SR2): Q&A board writes and a Participant's writes, one at a time per document.
  private tabWriteQueue: Promise<unknown> = Promise.resolve();
  // The surface the api worker's internal endpoints act on (room-internal.ts).
  private readonly internal: InternalRoom;
  // A Participant's content and answers (docs/specs/013-workspace/share-roles.md), see room-participant.ts.
  private participantWrites: RoomParticipantWrites;
  // A text document's edits: stored by the room before they are relayed (room-text-documents.ts).
  // Each live tab kind's edits, by its frame's op kind (kinds-outside-the-canvas.md "Live state").
  private readonly liveTabs: ReadonlyMap<string, RoomLiveTabs>;
  // The text document tabs' versions (live-editing-and-storage.md "Versions"); none in a room without storage.
  // Each versioned kind's keeper of its tabs' versions, by its frame; none without a room store.
  private readonly liveTabVersions: ReadonlyMap<VersionedFrame, RoomLiveTabVersions>;
  // Their notification windows (review.md "Notifications"); none in a room without storage.
  private readonly textDocumentNotices: RoomTextDocumentNotices | null;
  // A spreadsheet's notice windows (settings.md "Notification rules"); none in a room without storage.
  private readonly sheetNotices: RoomSheetNotices | null;
  // The text document tabs' Viewer copies (live-editing-and-storage.md "A Viewer's copy"); none without storage.
  private readonly viewerCopies: RoomViewerCopies | null;
  // What everybody but an Editor receives in place of each sequenced op (room-reader-ops.ts), and each socket's level.
  private readonly readerOps: ReaderOps = new WeakMap();
  private readonly socketLevels = new WeakMap<WebSocket, AccessLevel>();
  // The same, by the op kind a kind's replacement is asked with.
  private readonly liveTabReplacements: ReadonlyMap<string, RoomLiveTabs>;
  // Whom the rows written here are charged to, and whether they may write more (written-rows/room-rows.ts).
  readonly rows: RoomRows;
  // What comes in on the sockets, paid for by whoever sends it (written-rows/room-frames.ts).
  private readonly frames = new RoomFrames({
    spend: (payer, rows) => this.rows.spend(payer, rows),
    startAnew: () => this.state.waitUntil(this.startAnew()),
  });
  // The document's content in this room's SQLite (room-content.ts).
  private readonly content: RoomContent;
  // Until when each session is let in, and what waits while its page shows its access again (room-admissions.ts).
  private readonly admissions = new RoomAdmissions({
    readSession: (ws) => this.readSession(ws),
    take: (ws, msg) => this.takeFrame(ws, msg),
    lapse: (ws) => {
      console.info('[room-access] admission lapsed', {
        documentId: this.readSession(ws)?.documentId ?? null,
      });
      this.endSessions((each) =>
        each === ws ? [ACCESS_CHANGED_CLOSE, ADMISSION_LAPSED_REASON] : null,
      );
    },
    after: (ms, work) => this.rows.after(ms, work),
  });
  // A tab-scoped session's structure check (docs/specs/013-workspace/tab-scoped-share-links.md "Structure").
  private readonly scopedStructure = new RoomScopedStructure(() => this.content.tabStore());

  // The worker env is optional so unit tests can build a room from a fake state alone; without it the telemetry
  // emit (Document·Used·Multiplayer) is skipped.
  constructor(given: DurableObjectState, bindings?: Env) {
    // Everything this room writes is counted (docs/specs/016-platform/written-rows.md "In a room"): its D1 calls by
    // the env it works with, its own storage by the state it works with. Nothing here holds either uncounted.
    // Its D1 reads ask once more, as a request's do (docs/specs/015-api/api.md "A read asks once more").
    const env = bindings && withReadRetry(withMeteredRows(bindings));
    super(given, env);
    const rows = new RoomRows(env ? rowLedger(env) : null, given.storage, {
      answered: (payer, until) => this.keepPause(payer, until),
      quiet: () => this.storeExactOrder(),
      stopped: (payer) => this.closeSessionsOfPayer(payer),
    });
    const state = env?.WRITTEN_ROWS_LEDGER
      ? overlay(given, { storage: meteredStorage(given.storage, (written) => rows.add(written)) })
      : given;
    this.rows = rows;
    this.state = state;
    this.ledger = new RoomLedgerStore(state.storage);
    this.content = new RoomContent(state, env, this, {
      armAlarm: () => this.armAlarm(),
      prepare: (documentId) => this.prepareForRpc(documentId),
      beforeWrite: () => (rows.owesMuch ? rows.ready() : null),
      layTables: (lay) => rows.layTables(lay),
    });
    this.picks = new RoomPicks({
      store: () => this.content.tabStore(),
      readLedger: (tabId) => this.ledger.read(tabId),
      sequence: (op) => this.sequenceMutation(SYSTEM_SENDER, op),
    });
    this.participantWrites = new RoomParticipantWrites({
      env: this.content.env,
      after: rows.after,
      enqueue: (step) => this.queueTabWrite(step),
      sequence: (from, op, except) => this.sequenceMutation(from, op, except),
      sendTo: (ws, payload) => this.sendTo(ws, payload),
      position: () => ({ epoch: this.epoch, seq: this.seq }),
      readLedger: (tabId) => this.ledger.read(tabId),
    });
    const roomEnv = this.content.env;
    const versioned = (frame: VersionedFrame) =>
      roomEnv
        ? new RoomLiveTabVersions({
            env: roomEnv,
            versioned: frame === 'pdf' ? PDF_VERSIONED : TEXT_DOCUMENT_VERSIONED,
            kv: () => this.state.storage.kv,
            storedUpdates: (tabId) =>
              storedUpdates(
                roomEnv,
                frame === 'pdf' ? PDF_LIVE_TAB : TEXT_DOCUMENT_LIVE_TAB,
                tabId,
              ),
            storeUpdate: (place, update) =>
              this.liveTabs.get(frame)!.storeAndRelay(place.documentId, place.tabId, update),
            // version-history.md "Restoring a version": in an earlier term, by the PDF document's replacement.
            ...(frame === 'pdf'
              ? {
                  restoreEarlier: (place, version, by) =>
                    restoreEarlierPdfVersion(
                      roomEnv,
                      this.liveTabs.get(frame)!,
                      place,
                      version,
                      by,
                    ),
                }
              : {}),
          })
        : null;
    const textVersions = versioned('text-document');
    const pdfVersions = versioned('pdf');
    this.liveTabVersions = new Map(
      [
        ['text-document', textVersions],
        ['pdf', pdfVersions],
      ].flatMap(([frame, keeper]) =>
        keeper ? [[frame as VersionedFrame, keeper as RoomLiveTabVersions] as const] : [],
      ),
    );
    const versions = textVersions;
    this.textDocumentNotices = roomEnv
      ? new RoomTextDocumentNotices({
          env: roomEnv,
          kv: () => this.state.storage.kv,
          documentId: () => this.content.boundId,
          storedUpdates: (tabId) => storedUpdates(roomEnv, TEXT_DOCUMENT_LIVE_TAB, tabId),
        })
      : null;
    const notices = this.textDocumentNotices;
    this.sheetNotices = roomEnv
      ? new RoomSheetNotices({
          env: roomEnv,
          kv: () => this.state.storage.kv,
          documentId: () => this.content.boundId,
        })
      : null;
    this.viewerCopies = roomEnv
      ? new RoomViewerCopies({
          env: roomEnv,
          storedUpdates: (tabId) => storedUpdates(roomEnv, TEXT_DOCUMENT_LIVE_TAB, tabId),
          hasViewers: (leaving) => this.sockets().some((ws) => ws !== leaving && this.isViewer(ws)),
          closeViewers: () =>
            this.closeSockets((ws) =>
              this.isViewer(ws) ? [VIEWER_COPY_CHANGED_CLOSE, 'viewer-copy-changed'] : null,
            ).length,
        })
      : null;
    const viewers = this.viewerCopies;
    this.liveTabs = new Map(
      LIVE_TAB_KINDS.map((kind) => [
        kind.frame,
        new RoomLiveTabs(kind, {
          env: roomEnv,
          enqueue: (step) => this.queueTabWrite(step),
          gathering: { enqueue: (step) => this.queueGathering(step), after: rows.after },
          sequence: (from, op, except, forReaders) =>
            this.sequenceMutation(from, op, except, forReaders),
          sendTo: (ws, payload) => this.sendTo(ws, payload),
          position: () => ({ epoch: this.epoch, seq: this.seq }),
          isHere: (ws) => this.state.getWebSockets().includes(ws),
          // Who wrote what, for a text document's versions and its notification window's removals.
          ...((versions || notices) && kind === TEXT_DOCUMENT_LIVE_TAB
            ? {
                stored: async (place, update, author) => {
                  // The notices keeper never throws, so a versions failure still leaves the removal told.
                  await notices?.stored(place, update, author);
                  await versions?.stored(place, update, author);
                },
              }
            : {}),
          // Who wrote what in a PDF document, and the version each replacement opens (version-history.md).
          ...(pdfVersions && kind === PDF_LIVE_TAB
            ? {
                stored: (place, update, author) => pdfVersions.stored(place, update, author),
                replaced: (place, replaced) => pdfVersions.replaced(place, replaced),
              }
            : {}),
          // A text document's notification window, opened before an update is stored.
          ...(notices && kind === TEXT_DOCUMENT_LIVE_TAB
            ? {
                notices: {
                  ready: async (place: { documentId: string; tabId: string }) => {
                    await notices.ready(place);
                    this.armAlarm();
                  },
                },
              }
            : {}),
          // What a Viewer receives of a text document.
          ...(viewers && kind === TEXT_DOCUMENT_LIVE_TAB
            ? {
                viewers: {
                  ready: (place) => viewers.ready(place),
                  relay: (place, update) => viewers.relay(place, update),
                },
              }
            : {}),
        }),
      ]),
    );
    this.liveTabReplacements = new Map(
      LIVE_TAB_KINDS.flatMap((kind) =>
        kind.replace ? [[kind.replace.op, this.liveTabs.get(kind.frame)!] as const] : [],
      ),
    );
    this.poll = new RoomLivePoll(state.storage);
    this.internal = {
      broadcastSystemOp: (op) => this.broadcastSystemOp(op),
      broadcastOrderedSystemOp: (op) => this.broadcastOrderedSystemOp(op),
      afterOrderedOp: async () => {
        await this.sheetNotices?.afterWrite();
        this.armAlarm();
      },
      closeSessionsOfChangedLink: (op) => this.closeSessionsOfChangedLink(op),
      closeAllIfTrashed: (op) => this.closeAllIfTrashed(op),
      clearAgentsFor: (op) => this.clearAgentsFor(op),
      closeSessionsForAccessChange: (close) => this.closeSessionsForAccessChange(close),
      renewAdmission: (renewal) => this.renewAdmission(renewal),
      purge: () => this.purge(),
      handleAgentPresence: (req, u) => this.handleAgentPresence(req, u),
      handleQaWrite: (req) => this.handleQaWrite(req),
      sequenceMutation: (from, op) => this.sequenceMutation(from, op),
      readSelections: (tabId, person) => this.selections.read(tabId, this.liveSessions(), person),
      readLedger: (tabId) => this.ledger.read(tabId),
      epoch: () => this.epoch,
      acceptPostedLiveTab: async (frame, documentId, tabId, update, sent) =>
        (await this.liveTabs.get(frame)?.acceptPosted(documentId, tabId, update, sent)) ??
        'wrong-kind',
      replaceLiveTab: async (documentId, level, op) => {
        const kind = (op as { kind?: unknown } | null)?.kind;
        const tabs = typeof kind === 'string' ? this.liveTabReplacements.get(kind) : undefined;
        return tabs ? tabs.replaceAsked({ documentId, level }, op) : null;
      },
      writeLiveTabVersion: (write) => this.writeLiveTabVersion(write),
      readViewerCopy: (place, reader) => this.readViewerCopy(place, reader),
    };
    this.baton = new RoomFacilitator({
      storage: state.storage,
      broadcast: (payload, except) => this.broadcast(payload, except),
      sendTo: (ws, payload) => this.sendTo(ws, payload),
      sendToPresence: (presenceId, payload) => this.sendToPresence(presenceId, payload),
      socketByPresence: (presenceId) => this.socketByPresence(presenceId),
      readSession: (ws) => this.readSession(ws),
      drawingReader: () => this.drawingReader(),
      armAlarm: () => this.armAlarm(),
    });
    this.pollAnswers = Promise.resolve();
    this.selections = new RoomSelectionStore(state.storage, rows.after);
    // The keepalive (see the hibernation notes above): answered by the runtime, never by this class. Absent from a
    // test double of the state, and from a runtime without the hibernation API.
    if (typeof WebSocketRequestResponsePair !== 'undefined')
      state.setWebSocketAutoResponse?.(new WebSocketRequestResponsePair(ROOM_PING, ROOM_PONG));
    this.agents = new RoomAgentPresence(
      state.storage,
      () => Date.now(),
      () => crypto.randomUUID(),
    );
    // Restore before any request can observe `epoch`/`seq`. A wake re-runs
    // the constructor, so without this gate a socket could be handed the
    // freshly-minted field values above and defeat the whole point.
    void state.blockConcurrencyWhile(() => rows.runAfterWork(() => this.restoreState()));
  }

  // The room's durable state into memory: on every wake, and again after a legacy handover replaced it.
  private async restoreState(): Promise<void> {
    const saved = await this.state.storage.get<{ epoch: string; seq: number }>(ORDER_STATE_KEY);
    if (saved) {
      this.epoch = saved.epoch;
      this.seq = saved.seq;
      this.storedSeq = saved.seq;
    } else {
      // First instantiation for this document: adopt the random epoch above, stored once anyone hears of it (a session,
      // an op), so asking for a document that is not there writes nothing.
      this.storedSeq = NOT_STORED;
    }
    await this.baton.restore();
    await this.poll.restore();
    for (const r of await this.agents.restore()) agentPresenceLog('expired', r);
    // A state without alarms to read (a test's) leaves it unknown, so the first arm writes.
    const storage = this.state.storage;
    this.armedAt = 'getAlarm' in storage ? await storage.getAlarm() : undefined;
    this.armAlarm();
  }

  // Whether this instance has taken its legacy room's state (legacy-handover.ts); the marker in storage decides
  // across instances, this only saves the read.
  private handedOver = false;
  // Read by a route's timing when it is the first thing this instance is asked; anything else asked first clears it.
  private readonly wake = new RoomWake();
  private missingIdLogged = false;

  // The key-value room this document had before keeps its order state, ledger, poll, baton, selections and agent
  // presence; the first request after the class change takes them over before it is answered
  // (docs/specs/006-document/document-storage-move.md "Handing over room state"). A fetch names its document in
  // X-Document-Id; an RPC names it as its first argument (RoomContent.rpc runs this first). Both bind the room to
  // that id before anything is taken; then the move gate (RoomContent.ensureMoved) holds the request until the room
  // holds its content. Null to carry on, or the answer when the room cannot serve this document yet.
  private async ensureReady(request: Request): Promise<Response | null> {
    const documentId = request.headers.get(DOCUMENT_ID_HEADER);
    if (documentId) {
      try {
        this.content.bind(documentId);
      } catch (error) {
        if (error instanceof RoomIdMismatchError) {
          return json({ error: 'room_id_mismatch' }, { status: 409 });
        }
        throw error;
      }
    }
    if (!documentId) {
      if (this.env?.LEGACY_DOCUMENT_ROOM && !this.missingIdLogged)
        console.warn('[legacy-handover] no document id', new URL(request.url).pathname);
      this.missingIdLogged = true;
      return null;
    }
    if (!this.handedOver && (await this.handOver(documentId))) {
      return new RoomNotReadyError(documentId, 'handover').response();
    }
    try {
      await this.content.ensureMoved(documentId, false);
    } catch (error) {
      if (error instanceof RoomNotReadyError) return error.response();
      throw error;
    }
    return null;
  }

  // RoomContent's gate before every RPC, after it bound the room to `documentId`.
  private async prepareForRpc(documentId: string): Promise<void> {
    this.wake.take();
    await this.gatheredStored();
    if (this.handedOver) return;
    const failed = await this.handOver(documentId);
    if (failed) throw new RoomNotReadyError(documentId, 'handover');
  }

  // Take the legacy room's state once; true when it failed (logged), so the caller refuses and the next request
  // tries again.
  private async handOver(documentId: string): Promise<boolean> {
    const legacyRooms = this.env?.LEGACY_DOCUMENT_ROOM;
    if (!legacyRooms) {
      this.handedOver = true;
      return false;
    }
    const legacy = legacyRooms.get(legacyRooms.idFromName(documentId));
    let outcome: { taken: number | null } | { error: unknown } = { taken: null };
    // A throw inside blockConcurrencyWhile resets the object, dropping every socket, so it is caught inside.
    await this.state.blockConcurrencyWhile(async () => {
      if (this.handedOver) return;
      try {
        const taken = await takeLegacyState(this.state.storage, legacy, Date.now());
        if (taken !== null && taken > 0) await this.restoreState();
        this.handedOver = true;
        outcome = { taken };
      } catch (error) {
        outcome = { error };
      }
    });
    const result = outcome as { taken: number | null } | { error: unknown };
    if ('error' in result) {
      const name = result.error instanceof Error ? result.error.message : String(result.error);
      console.error(`[legacy-handover] failed id=${documentId} error=${name}`);
      return true;
    }
    if (result.taken !== null) {
      console.log(`[legacy-handover] took id=${documentId} keys=${result.taken}`);
      this.state.waitUntil(
        legacy.clear().catch((err: unknown) => {
          console.error(`[legacy-handover] clear failed id=${documentId}`, err);
        }),
      );
    }
    return false;
  }

  // Record the seq we just handed out. Not awaited: the DO output gate holds
  // outbound messages until pending writes land, so a peer can never see an
  // op whose seq failed to persist.
  //
  // Storage holds a number ahead of the seq while ops flow, so ORDER_AHEAD of them cost one row, and the seq itself
  // once the room is quiet (docs/specs/016-platform/written-rows.md "What a room gathers"). A room that stops without
  // that quiet comes back further on than any op it handed out: its clients re-hydrate, and no seq is given twice.
  private persistOrder(): void {
    if (this.seq > this.storedSeq) this.storeOrder(this.seq + ORDER_AHEAD);
    this.rows.stir();
  }

  private storedSeq = 0;

  private storeExactOrder(): void {
    if (this.storedSeq === NOT_STORED || this.storedSeq === this.seq) return;
    this.storeOrder(this.seq);
  }

  private storeOrder(seq: number): void {
    this.storedSeq = seq;
    void this.state.storage.put(ORDER_STATE_KEY, { epoch: this.epoch, seq });
  }

  // Any RPC below, its rows charged to `payer` (document-client.ts sends every one this way where rows are counted).
  async paidBy(payer: string, method: string, ...args: unknown[]): Promise<unknown> {
    const rpc = (this as unknown as Record<string, ((...a: unknown[]) => unknown) | undefined>)[
      method
    ];
    if (typeof rpc !== 'function') throw new TypeError(`no room RPC ${method}`);
    return this.rows.serve(Payer.read(payer) ?? Payer.unnamed, async () => rpc.apply(this, args));
  }

  override fetch(request: Request): Promise<Response> {
    const payer = Payer.read(request.headers.get(PAYER_HEADER)) ?? Payer.unnamed;
    return this.rows.serve(payer, () => this.answerFetch(request));
  }

  private async answerFetch(request: Request): Promise<Response> {
    const asked = askedAtDoor(request);
    if (asked) {
      const documentId = request.headers.get(DOCUMENT_ID_HEADER)!;
      return this[asked.door](documentId, asked.request, asked.identity);
    }
    this.wake.take();
    const notReady = await this.ensureReady(request);
    if (notReady) return notReady;
    await this.gatheredStored();
    const url = new URL(request.url);
    const internal = await answerInternal(this.internal, request, url);
    if (internal) return internal;
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket', { status: 426 });
    }
    // Never taken by a full room, which would have to stay awake for it (room-full.ts).
    if (this.isFull(request.headers.get(DOCUMENT_ID_HEADER))) return roomFullAnswer();
    const pair = new WebSocketPair();
    // WebSocketPair is a 2-property record keyed `0`/`1`. The "client"
    // side is returned to the connecting peer; the "server" side is
    // owned by this Durable Object.
    const client = pair[0];
    const server = pair[1];
    // Server-resolved facts (set by the api worker before forwarding the upgrade): room-session.ts.
    const v = verifiedSessionOf(request);
    const tabShowsAll = await this.scopedTabShowsAll(v.documentId, v.tabScope);
    this.acceptSession(
      server,
      v.verifiedRole,
      v.isOwner,
      v.tabScope,
      v.shareCode,
      v.account,
      v.personTag,
      v.networkTag,
      v.workbenchPairing,
      v.adderKey,
      v.documentId,
      tabShowsAll,
      v.payer ?? null,
      v.until ?? null,
    );
    // A share session whose link changed while it was joining is told now (room-link-recheck.ts).
    this.state.waitUntil(this.recheckJoinedLink(server));
    return new Response(null, { status: 101, webSocket: client });
  }

  // Read an accepted share session's link again and, when it was revoked or rescoped since the
  // ticket was minted, send this one session that op and close it, as the broadcast would have.
  // Owner and team sessions carry no code and are left alone.
  async recheckJoinedLink(ws: WebSocket): Promise<void> {
    const session = this.readSession(ws);
    const env = this.env;
    if (!env || !session?.shareCode || !session.documentId) return;
    let op: Awaited<ReturnType<typeof recheckAdmittedLink>>;
    try {
      op = await recheckAdmittedLink(env, {
        shareCode: session.shareCode,
        tabScope: session.tabScope ?? null,
        documentId: session.documentId,
      });
    } catch (err) {
      // The session keeps its ticket's link, as before this check; a later change still broadcasts.
      console.warn('[room-link] join recheck failed', { error: String(err) });
      return;
    }
    if (!op) return;
    console.info('[room-link] joined on a changed link', { kind: op.kind });
    const told = linkOpFor(op, session, this.isViewer(ws));
    if (told) this.sendTo(ws, { kind: 'op', from: 'system', op: told });
    this.endSessions((each) => (each === ws ? [SHARE_LINK_CHANGED_CLOSE, op.kind] : null));
  }

  // Whether the one tab a scoped session is confined to already shows every card (a board or plan view): only then
  // may its ops carry one (room-scope.ts, docs/specs/026-plan/items.md "Who may do what"). Read once per scoped
  // connection; a tab that can't be read counts as not.
  private async scopedTabShowsAll(
    documentId: string | null,
    tabScope: string | null,
  ): Promise<boolean> {
    const env = this.content.env;
    if (!env || !documentId || !tabScope) return false;
    const tab = await getTab(env, documentId, tabScope).catch((error: unknown) => {
      console.warn('[room-scope] tab unreadable', { documentId, tabScope, error: String(error) });
      return null;
    });
    return tabShowsEveryCard(tab?.elements ?? []);
  }

  /** Whether the room holds ROOM_MAX_CONNECTIONS sockets already, and turns the next one away. */
  isFull(documentId: string | null = null): boolean {
    const connections = this.sockets().length;
    if (!roomIsFull(connections)) return false;
    console.warn('[room] full', { documentId, connections });
    return true;
  }

  // Admit one server-side socket into the room: pin its hibernation-proof
  // session state (attachment) and hand it to the runtime. Split out of
  // fetch so tests can drive sessions without constructing WebSocketPair.
  acceptSession(
    ws: WebSocket,
    verifiedRole?: AccessLevel,
    isOwner = false,
    tabScope: string | null = null,
    shareCode: string | null = null,
    account = false,
    personTag: string | null = null,
    networkTag: string | null = null,
    workbenchPairing: string | null = null,
    adderKey: string | null = null,
    documentId: string | null = null,
    tabShowsAll = false,
    payer: string | null = null,
    until: number | null = null,
  ): void {
    if (this.storedSeq === NOT_STORED) this.storeOrder(this.seq);
    ws.serializeAttachment(
      newSessionAttachment(
        {
          verifiedRole,
          isOwner,
          tabScope,
          shareCode,
          account,
          personTag,
          networkTag,
          workbenchPairing,
          adderKey,
          documentId,
          tabShowsAll,
          payer,
          until,
        },
        crypto.randomUUID(),
      ),
    );
    // Hibernation-aware accept: the runtime owns the socket's event
    // delivery (webSocketMessage / webSocketClose / webSocketError) and
    // may evict this DO between events. NOT ws.accept(), which would pin
    // the DO in memory for the socket's whole life.
    this.state.acceptWebSocket(ws);
  }

  // Every session's socket. The runtime also lists one the room closed until its other side closes too, which a page
  // that means to stay never does; it is no session any more.
  private sockets(): WebSocket[] {
    return this.state.getWebSockets().filter((ws) => !this.admissions.hasEnded(ws));
  }

  // The one way a frame leaves for a session: at once, or once its page has shown its access again. A send that
  // throws met a socket that died without the runtime noticing yet; the runtime reaps it, its rate window goes here.
  private deliver(ws: WebSocket, frame: string): void {
    if (!this.admissions.sendsNow(ws, frame)) return;
    try {
      ws.send(frame);
    } catch {
      this.opRates.delete(ws);
    }
  }

  // Read a socket's session attachment (room-session.ts); frames from a null one are dropped.
  private readSession(ws: WebSocket): SessionAttachment | null {
    return readSessionAttachment(ws);
  }

  // Fan an op out to every connected client without a sender. Used
  // for server-originated events (share-link revoked, owner-side
  // forced disconnects). Senders aren't excluded because the
  // originator is the worker itself, not any of the connected peers.
  // Serialize once and send to every connected session (optionally excluding
  // one, e.g. the op's originator). The connected set is the runtime's
  // hibernation-managed list (`state.getWebSockets()`), which drops closed
  // sockets on its own; a send that still throws means a socket that died
  // without the runtime noticing yet, so we just shed its rate entry — the
  // runtime reaps the socket itself.
  // Deliver to the ONE session holding `presenceId`, skipping the sender.
  // Used by the addressed presence ops (the Avatar-mode shove, docs/specs/008-canvas/avatar-mode.md):
  // everyone else has no use for the packet, and fanning it out would leak who
  // is being pushed to the whole room.
  sendToPresence(presenceId: string, message: ServerMessage, except?: WebSocket): void {
    const payload = signedAsShown(message);
    const serialized = JSON.stringify(payload);
    for (const ws of this.sockets()) {
      if (ws === except) continue;
      const attachment = ws.deserializeAttachment() as SessionAttachment | null;
      if (attachment?.presence?.id !== presenceId) continue;
      const out = this.frameFor(ws, payload, serialized, this.drawingReader());
      if (out !== null) this.deliver(ws, out);
      return;
    }
  }

  broadcast(message: ServerMessage, except?: WebSocket): void {
    const payload = signedAsShown(message);
    const serialized = JSON.stringify(payload);
    // One reader for the frame: a tab's drawing_of is read once however many scoped sockets ask.
    const drawingOf = this.drawingReader();
    for (const ws of this.sockets()) {
      if (ws === except) continue;
      const out = this.frameFor(ws, payload, serialized, drawingOf);
      if (out !== null) this.deliver(ws, out);
    }
  }

  // The frame one socket should receive for `payload`: as serialised for an
  // unscoped session, redacted or withheld (null) for a tab-scoped one
  // (docs/specs/013-workspace/tab-scoped-share-links.md). Only op frames carry tab content. A scoped session receives
  // its tab's drawing tabs too ("Drawing tabs"), as `drawingOf` reads them from the room's store.
  private frameFor(
    ws: WebSocket,
    payload: ServerMessage,
    serialized: string,
    drawingOf: DrawingOf,
  ): string | null {
    if (payload.kind !== 'op') return serialized;
    if (isShareLinkOp(payload.op)) {
      const told = linkOpFor(payload.op, this.readSession(ws), this.isViewer(ws));
      return told && JSON.stringify({ ...payload, op: told });
    }
    // Below an Editor, never what a live tab's update deleted of its own (room-reader-ops.ts).
    const seen = readerOpOf(payload.op, this.levelOf(ws), { forReaders: this.readerOps });
    if (seen === null) return null;
    const scope = this.scopeOf(ws);
    const op = scope === null ? seen : opForScope(seen, scope, drawingOf);
    if (op === null) return null;
    return op === payload.op ? serialized : JSON.stringify({ ...payload, op });
  }

  // A socket's tab scope. Read from the attachment, so it survives
  // hibernation; fixed for the life of the session (a rescoped link closes
  // its sessions), so it is read once per socket and kept here: every op
  // frame asks it of every recipient, and a cursor stream in a full room
  // made that a structured-clone read per peer per packet. Lost with the
  // object when the room hibernates, and read again on the next frame.
  private readonly scopes = new WeakMap<WebSocket, string | null>();

  // Which text document tab each drawing tab belongs to, as this room's SQLite holds it now (room-drawing-of.ts):
  // one reader per frame or message, so a tab is read once however many scoped sockets ask.
  private drawingReader(): DrawingOf {
    return storedDrawingOf(this.content.tabStore());
  }
  // A socket's server-verified level, an unknown one read as a Viewer's (share-roles.md I2). Fixed for the life of the
  // session (a changed level closes it), so read once per socket.
  private levelOf(ws: WebSocket): AccessLevel {
    const known = this.socketLevels.get(ws);
    if (known !== undefined) return known;
    const level = parseStoredLevel(this.readSession(ws)?.verifiedRole);
    this.socketLevels.set(ws, level);
    return level;
  }

  private isViewer(ws: WebSocket): boolean {
    return this.levelOf(ws) === 'view';
  }

  private scopeOf(ws: WebSocket): string | null {
    if (this.scopes.has(ws)) return this.scopes.get(ws) ?? null;
    const scope = this.readSession(ws)?.tabScope ?? null;
    this.scopes.set(ws, scope);
    return scope;
  }

  // After a share-revoked / share-rescoped op has gone out, close every socket
  // its code admitted: its holders must stop receiving ops whether or not
  // their client honours the op (docs/specs/013-workspace/tab-scoped-share-links.md).
  private closeSessionsOfChangedLink(op: unknown): void {
    if (!isShareLinkOp(op)) return;
    const { kind, code } = op;
    this.endSessions((ws) =>
      this.readSession(ws)?.shareCode === code ? [SHARE_LINK_CHANGED_CLOSE, kind] : null,
    );
  }

  // Close every socket `pick` gives a close code and reason, shedding each one's rate window: from here on
  // nothing is sent to it or taken from it, whether or not its page closes too. Returns those it closed.
  private closeSockets(pick: (ws: WebSocket) => [code: number, reason: string] | null) {
    const closed: WebSocket[] = [];
    for (const ws of this.sockets()) {
      const close = pick(ws);
      if (!close) continue;
      this.admissions.end(ws);
      try {
        ws.close(...close);
      } catch {
        // Already gone.
      }
      this.opRates.delete(ws);
      closed.push(ws);
    }
    return closed;
  }

  // A payer past his grace too (docs/specs/016-platform/written-rows.md "Frames"): his pages try again by themselves,
  // and are let in the next day.
  private closeSessionsOfPayer(payer: Payer): void {
    const closed = this.endSessions((ws) => {
      const session = this.readSession(ws);
      const his = session !== null && Payer.write(payerOfSession(session)) === Payer.write(payer);
      return his ? [TRY_AGAIN_LATER_CLOSE, 'writes-paused'] : null;
    });
    console.warn('[room] payer stopped', { group: payer.group, closed });
  }

  // Ends every connection, as the runtime does with an update of docs.nu, and stores all that waits first. The pages
  // join again and catch up.
  private async startAnew(): Promise<void> {
    console.warn('[room] starts anew: a closed socket went on sending');
    try {
      await this.settledWrites();
      this.storeExactOrder();
      await this.rows.settle();
      await this.state.storage.sync();
    } finally {
      this.state.abort('a closed socket went on sending');
    }
  }

  // Close sessions while the room goes on for the others: they leave the list, the baton and what they held now,
  // not when their own page gets round to closing.
  private endSessions(pick: (ws: WebSocket) => [code: number, reason: string] | null): number {
    const closed = this.closeSockets(pick);
    for (const ws of closed) this.sessionOver(ws);
    return closed.length;
  }

  // A page the room asked showed its access again (docs/specs/015-api/api.md "An admission has an end"). Its
  // session goes on as what it was admitted with, and as who it is now; one that may do less now starts over.
  private renewAdmission(renewal: AdmissionRenewal): RenewalOutcome {
    const ws = this.admissions.askedWith(renewal.ask);
    const session = ws && this.readSession(ws);
    if (!ws || !session) return 'unknown';
    if (!renewalCovers(session, renewal)) {
      console.info('[room-access] renewal narrowed', { documentId: session.documentId ?? null });
      this.endSessions((each) => (each === ws ? [ACCESS_CHANGED_CLOSE, 'access-changed'] : null));
      return 'narrowed';
    }
    const { shareCode, account, personTag, workbenchPairing, adderKey, owner, payer } = renewal;
    const now = { shareCode, account, personTag, workbenchPairing, adderKey, payer };
    const { pausedUntil, ...rest } = session;
    // A pause is its payer's: another one starts without it.
    const pause = pausedUntil !== undefined && payer === session.payer ? { pausedUntil } : {};
    this.admissions.renew(ws, { ...rest, ...pause, ...now, isOwner: owner }, renewal.until);
    return 'renewed';
  }

  // Close every session an access change affects (room-access.ts). The editor reloads on the
  // close code, so the next join meets the gates again.
  private closeSessionsForAccessChange(close: AccessCloseMatch): void {
    const code: [number, string] =
      close.match === 'workbench'
        ? [WORKBENCH_ENDED_CLOSE, 'workbench-ended']
        : [ACCESS_CHANGED_CLOSE, 'access-changed'];
    const closed = this.endSessions((ws) =>
      sessionMatchesAccessClose(this.readSession(ws), close) ? code : null,
    );
    if (close.match === 'people') this.noteOwner(close.people);
    console.info('[room-access] closed', { match: close.match, closed });
  }

  // The document may have changed hands: each session of the people who stay learns whether it is the owner's.
  private noteOwner(people: readonly AdmittedPerson[]): void {
    for (const ws of this.sockets()) {
      const session = this.readSession(ws);
      const person = admittedPersonOf(session, people);
      if (session && person && person.owner !== (session.isOwner ?? false))
        ws.serializeAttachment({ ...session, isOwner: person.owner } satisfies SessionAttachment);
    }
  }

  // The document is gone for good: tell the other holders of its shared tabs it left, end every session, then drop
  // everything stored here, which includes the content, the collaboration ledger's comment, idea and answer text,
  // the order state, the poll, the baton and the alarm. The ledger's queued writes land first, so none of them can
  // re-create a key after the wipe.
  private async purge(): Promise<void> {
    await this.content.leaveShares();
    this.closeSockets(() => [DOCUMENT_TRASHED_CLOSE, 'document-purged']);
    this.opLog = [];
    for (const tabs of this.liveTabs.values()) tabs.forget();
    this.selections.forget();
    // Nothing is left to store in the next quiet moment.
    this.storedSeq = this.seq;
    await this.ledger.settled();
    await this.state.storage.deleteAlarm();
    await this.state.storage.deleteAll();
    this.content.forget();
    console.info('[room] purged');
  }

  // After a document-trashed op has gone out, close every socket
  // (docs/specs/013-workspace/trash.md): the document is in the Trash, and its
  // admission refuses every new join until it is restored.
  private closeAllIfTrashed(op: unknown): void {
    if ((op as { kind?: unknown } | null)?.kind !== 'document-trashed') return;
    this.closeSockets(() => [DOCUMENT_TRASHED_CLOSE, 'document-trashed']);
  }

  // Put a mutation into the ordered stream: a seq, the catch-up log, every
  // socket but the sender's, and the ledger. One path for a peer's op and for
  // one the worker made (docs/specs/012-collaboration/collab-race-hardening.md), so the two can't drift. Returns the seq.
  // `forReaders`: what everybody but an Editor receives in place of the op (room-reader-ops.ts), where it is a live
  // tab's.
  private sequenceMutation(
    from: string,
    op: unknown,
    except?: WebSocket,
    forReaders?: ForReaders,
  ): number {
    if (forReaders && typeof op === 'object' && op !== null) this.readerOps.set(op, forReaders);
    const seq = ++this.seq;
    this.persistOrder();
    // What was picked on a card not revealed yet stays here, in the ledger.
    const sent = this.picks.sealed(op);
    // Kept as it was sent, so a replay names nobody the live relay did not.
    this.opLog.push({ seq, from: senderShownFor(op, from), op: sent });
    if (this.opLog.length > OP_LOG_LIMIT) this.opLog.shift();
    this.broadcast({ kind: 'op', from, op: sent, seq, epoch: this.epoch }, except);
    this.ledger.record(op, seq);
    void this.picks
      .tellRevealed(op)
      .catch((error: unknown) => console.error('[room] picks-not-told', { error: String(error) }));
    return seq;
  }

  broadcastSystemOp(op: unknown): void {
    // System ops broadcast to ALL peers: the originator is the worker itself,
    // not any connected session, so nobody is excluded.
    this.broadcast({ kind: 'op', from: 'system', op });
  }

  // A live tab version's write the api asked for (live-editing-and-storage.md "The api"; version-history.md "The api"),
  // on the write queue.
  private writeLiveTabVersion(write: LiveTabVersionWriteRequest): Promise<VersionWrite> {
    const versions = this.liveTabVersions.get(write.frame);
    if (!versions) return Promise.resolve({ ok: false, error: 'version_not_found' });
    return this.queueTabWrite(() => applyLiveTabVersionWrite(versions, write));
  }

  // A Viewer's read of a text document tab's state, from its Viewer copy, on the write queue so no stored update is
  // midway (live-editing-and-storage.md "A Viewer's copy").
  private readViewerCopy(
    place: ViewerCopyPlace,
    reader?: ViewerCopyReader,
  ): Promise<ViewerCopyState> {
    const copies = this.viewerCopies;
    if (!copies) return Promise.resolve({ ok: false, error: 'viewer_copy_unavailable' });
    return this.queueTabWrite(() => copies.state(place, reader));
  }

  /** Once every write asked for so far has landed, the gathered ones too. */
  async settledWrites(): Promise<void> {
    await this.queueTabWrite(() => Promise.resolve());
  }

  // What is read or written from here on finds every relayed update stored.
  private async storeGathered(): Promise<void> {
    for (const tabs of this.liveTabs.values()) if (tabs.isGathering) await tabs.storeGathered();
  }

  // Before a request is answered from this room's content: an update relayed a moment ago is stored first.
  private async gatheredStored(): Promise<void> {
    for (const tabs of this.liveTabs.values())
      if (tabs.isGathering) return this.queueTabWrite(() => Promise.resolve());
  }

  // One step on the tab write queue (SR2), after every step before it. A failed step must not wedge
  // every write after it.
  private queueTabWrite<T>(step: () => Promise<T>): Promise<T> {
    return this.queueGathering(async () => {
      await this.storeGathered();
      return step();
    });
  }

  // The same queue for a step that gathers updates, which leaves the gathered as they are (room-live-tabs.ts).
  private queueGathering<T>(step: () => Promise<T>): Promise<T> {
    const run = this.tabWriteQueue.then(step);
    this.tabWriteQueue = run.catch(() => undefined);
    return run;
  }

  // One Q&A board write, queued behind every other one for this document
  // (docs/specs/012-collaboration/qa-board.md). Reached only from the api worker's qa route, which has already
  // checked access and derived the actor, so the body is trusted the same way
  // /broadcast's is. The broadcast happens INSIDE the queued step, so peers
  // receive board states in rev order.
  async handleQaWrite(request: Request): Promise<Response> {
    const env = this.content.env;
    if (!env) return new Response('no env', { status: 503 });
    let req: QaWriteRequest;
    try {
      req = await request.json<QaWriteRequest>();
    } catch {
      return new Response('bad json', { status: 400 });
    }
    const step = this.queueTabWrite(async () => {
      const result = await writeQaAction(env, req);
      if (result.ok && result.changed) {
        this.broadcastOrderedSystemOp({
          kind: 'qa',
          tabId: req.tabId,
          elementId: req.elementId,
          notes: result.notes,
          rev: result.rev,
        });
      }
      return result;
    });
    const result = await step;
    return result.ok
      ? Response.json({ notes: result.notes, rev: result.rev })
      : Response.json({ error: 'qa_write_failed' }, { status: result.status });
  }

  // A system op that changes the document (docs/specs/012-collaboration/qa-board.md): sequenced and logged
  // exactly like a client mutation, so `resolveCatchup` replays it. Nobody is
  // excluded from the relay (there is no sending socket), so there is no
  // separate `cursor` frame to send back either.
  broadcastOrderedSystemOp(op: unknown): void {
    this.sequenceMutation('system', op);
  }

  // Hibernation event handler: one inbound frame from one socket. The DO
  // may have just been re-materialized from cold — everything this needs
  // beyond flood control comes from the socket's attachment.
  override webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    if (!this.frames.came(ws)) return;
    // Drop an oversized frame before parsing / broadcasting it: ops are
    // re-broadcast opaquely to every peer, so without a cap one socket
    // could fan a multi-MB payload out to the whole room. Far above any
    // real cursor / select / op frame. Binary frames aren't part of the
    // protocol and parse to nothing.
    const raw = typeof message === 'string' ? message : '';
    if (raw.length > MAX_MESSAGE_CHARS) return;
    let msg: ClientMessage | null;
    try {
      msg = JSON.parse(raw) as ClientMessage | null;
    } catch {
      return;
    }
    if (!msg) return;
    // Per-session frame-rate cap (sliding 1s window). The decision is
    // admitFrame in document-room-rules; this is the socket plumbing.
    const decision = admitFrame(this.opRates.get(ws), Date.now(), OP_RATE_CAP);
    this.opRates.set(ws, decision.rate);
    if (!decision.admit) return;
    this.frames.answeredWithAll(ws, msg.kind);
    if (this.admissions.takesNow(ws, msg, raw.length)) this.takeFrame(ws, msg);
  }

  // One frame of a session that is let in, its rows charged to that session's payer.
  private takeFrame(ws: WebSocket, msg: ClientMessage): void {
    const session = this.readSession(ws);
    if (!session || session.ended) return;
    this.rows.run(payerOfSession(session), () => this.take(ws, session, msg));
  }

  // Whether what this session sent is stored now (docs/specs/016-platform/written-rows.md "In a room"): `work` runs
  // with null, or with when it may be. At once, but for the first of a payer since the room woke: that one waits for
  // the counter's answer, and those behind it wait with it, in their order.
  private judge(session: SessionAttachment, work: (until: number | null) => void): void {
    const payer = payerOfSession(session);
    const paused = pauseOfSession(session);
    if (paused !== null) return work(paused);
    const awaited = this.rows.awaited(payer);
    if (awaited === null) return work(this.rows.pausedUntil(payer));
    void awaited
      .then(() => this.rows.run(payer, () => work(this.rows.pausedUntil(payer))))
      .catch((error: unknown) => console.error('[room] frame.failed', { error: String(error) }));
  }

  // Runs `change` with the session as it then is, once it may be stored; told when it waits until later.
  private asChange(
    ws: WebSocket,
    session: SessionAttachment,
    change: (session: SessionAttachment) => void,
  ): void {
    this.judge(session, (until) => {
      const now = this.readSession(ws);
      if (until !== null) this.sendTo(ws, { kind: 'writes-paused', until });
      else if (now) change(now);
    });
  }

  // What the counter answered about a payer, kept on his sessions: they outlive the room's sleep, and cost no row. One
  // whose pause is over has his pages send what they kept now, not at their own next try.
  private keepPause(payer: Payer, until: number): void {
    for (const ws of this.sockets()) {
      const session = this.readSession(ws);
      if (!session || Payer.write(payerOfSession(session)) !== Payer.write(payer)) continue;
      const { pausedUntil: before, ...rest } = session;
      if (until > 0) ws.serializeAttachment({ ...rest, pausedUntil: until });
      else if (before !== undefined) {
        ws.serializeAttachment(rest satisfies SessionAttachment);
        this.sendTo(ws, { kind: 'writes-paused', until: 0 });
      }
    }
  }

  // One frame of an admitted session, its rows charged to that session's payer.
  private take(ws: WebSocket, session: SessionAttachment, msg: ClientMessage): void {
    if (msg.kind === 'identity') {
      // An identity update (docs/specs/014-identity/profile-picture.md §4): the hello rules again,
      // keeping the tab this session is on, then a fresh roster. Not a join, so none of the join's
      // side effects run, and a session that never said hello has nothing to update.
      if (!session.presence) return;
      const next = helloPresence(msg.participant, session);
      if (session.presence.tabId !== undefined) next.tabId = session.presence.tabId;
      ws.serializeAttachment({ ...session, presence: next } satisfies SessionAttachment);
      this.broadcastPresence();
      return;
    }
    if (msg.kind === 'hello') {
      // Force the server-resolved role AND the server-assigned ephemeral id
      // onto the stored presence: the hello frame's own `role` / `id` are
      // not trusted. The id override hides the real owner id (docs/specs/015-api/public-api-and-tokens.md §6)
      // and stops a joiner impersonating another peer; the role override is
      // the Viewer / Editor lie-defence. Both come from the attachment, the
      // only per-session store that survives hibernation. Fields are built
      // explicitly (not spread) and length-clamped so a hostile hello can't
      // smuggle arbitrary keys or oversize strings into the attachment —
      // see the size note on SessionAttachment.
      const presence = helloPresence(msg.participant, session);
      ws.serializeAttachment({ ...session, presence } satisfies SessionAttachment);
      // Where the ordered stream stands as this session joins, so a later
      // reconnect asks for what came after it, not for the whole log.
      this.sendTo(ws, { kind: 'cursor', epoch: this.epoch, seq: this.seq });
      // The server's document format number (docs/specs/016-platform/new-version-prompt.md): an editor
      // older than it offers a reload. With the live build id (docs/specs/016-platform/stale-builds.md).
      const build = parseBuildId(this.env?.BUILD_ID);
      this.sendTo(ws, { kind: 'format', format: DOCUMENT_FORMAT, ...(build ? { build } : {}) });
      // The running poll, and every answer so far (docs/specs/012-collaboration/collab-race-hardening.md).
      for (const op of this.poll.replayOps(session.personTag ?? null))
        this.sendTo(ws, { kind: 'op', from: SYSTEM_SENDER, op });
      this.broadcastPresence();
      this.noteMultiplayer();
      const token = msg.facilitatorToken;
      if (token === undefined) this.baton.welcome(ws, session, presence.id, undefined);
      // The baton coming home is stored, so a paused payer's stays where it is.
      else
        this.judge(session, (until) =>
          this.baton.welcome(ws, session, presence.id, until === null ? token : undefined),
        );
      const paused = pauseOfSession(session);
      if (paused !== null) this.sendTo(ws, { kind: 'writes-paused', until: paused });
      return;
    }
    if (msg.kind === 'facilitator') {
      this.asChange(ws, session, (now) => this.baton.handle(msg, now));
      return;
    }
    if (msg.kind === 'sync') {
      // A (re)connecting client asks what it missed (docs/specs/012-collaboration/realtime-conflict-resolution.md, Level 1).
      // Answer from the in-memory op log or tell it to re-hydrate. Costs
      // no state change, so it's allowed from any connected session
      // (a view-only peer needs to catch up too).
      this.sendCatchup(ws, msg.epoch, typeof msg.lastSeq === 'number' ? msg.lastSeq : 0);
      return;
    }
    if (msg.kind === 'op') {
      const sender = session.presence;
      if (!sender) return;
      // The role gate (room-op-gate.ts): what this session may relay, by its server-verified role.
      const drawingOf = session.tabScope ? this.drawingReader() : undefined;
      const gate = gateClientOp(msg.op, {
        role: sender.role,
        tabScope: session.tabScope ?? null,
        tabShowsAll: session.tabShowsAll ?? false,
        key: sender.key,
        ...(drawingOf ? { drawingOf } : {}),
      });
      if (gate.kind === 'drop') return;
      // Pointers and the like go on; a change waits in the page that made it until its payer may write again.
      if (storesNothing(gate, msg.op)) return this.takeOp(ws, session, sender, msg, gate);
      this.asChange(ws, session, (now) => {
        if (now.presence) this.takeOp(ws, now, now.presence, msg, gate);
      });
    }
  }

  // One op the gate admitted, from a session that may store what it leads to.
  private takeOp(
    ws: WebSocket,
    session: SessionAttachment,
    sender: ParticipantPresence,
    msg: OpMessage,
    gate: AdmittedOp,
  ): void {
    if (gate.kind === 'participant-content') {
      void this.participantWrites.applyContentOp(
        {
          ws,
          presenceId: sender.id,
          documentId: session.documentId ?? null,
          adderKey: session.adderKey ?? null,
        },
        msg.op,
        msg.ref,
      );
      return;
    }
    if (gate.kind === 'live-tab') {
      // The room is a live tab's one writer: stored first, then relayed, or refused by the sender's level
      // (room-live-tabs.ts). The gate has kept a tab-scoped session to its own tab.
      const opKind = (msg.op as { kind: string }).kind;
      const from = {
        ws,
        presenceId: sender.id,
        documentId: session.documentId ?? null,
        level: gate.level,
        adderKey: session.adderKey ?? null,
        author: { name: sender.name || null, color: sender.color || null },
      };
      const frames = this.liveTabs.get(opKind);
      if (frames) void frames.accept(from, msg.op, msg.ref);
      // Not a frame: the kind's replacement of a state with its row.
      else void this.liveTabReplacements.get(opKind)!.replace(from, msg.op, msg.ref);
      return;
    }
    // What an op puts in the document is held to a save's rules before anyone is sent it
    // (docs/specs/012-collaboration/realtime-conflict-resolution.md "Content is held to a save's rules").
    const content = gate.presence ? msg.op : settleContentOp(msg.op);
    if (content === null) {
      console.warn('[room] op-content-refused', {
        documentId: session.documentId ?? null,
        kind: (msg.op as { kind?: unknown }).kind,
      });
      return;
    }
    // A tab-scoped session keeps its tab's structure (room-scoped-structure.ts), judged against the stored tab the op
    // is on: its own, or one of its drawing tabs, which the gate has admitted.
    const admitted = session.tabScope
      ? this.scopedStructure.admit(content, {
          documentId: session.documentId ?? null,
          tabId: opTabOf(content) ?? session.tabScope,
        })
      : { op: content };
    if (!admitted) return;
    const clientOp = admitted.op;
    if (gate.roomWrites) {
      this.participantWrites.scheduleAnswers(
        session.documentId ?? null,
        (clientOp as { tabId?: unknown }).tabId,
      );
    }
    const opKind = (clientOp as { kind?: unknown } | null | undefined)?.kind;
    const isPresenceOp = gate.presence;
    // Running the session belongs to whoever holds the baton (docs/specs/012-collaboration/facilitator.md).
    // Only these two ops can be enforced here: a poll start / end is its own
    // kind, while the timer and the dot vote ride the same `tab` /
    // `tab-meta` ops as every shape move, so telling them apart would mean
    // inspecting payloads for no gain against somebody who can already save
    // the whole document over REST. Those stay a client-side rule, which is
    // what docs/specs/012-collaboration/facilitator.md says out loud: who is driving, not who is allowed.
    if (opKind === 'poll-start' || opKind === 'poll-end') {
      if (!this.baton.mayRun(sender.id)) return;
    }
    // Remember the sender's current tab so a future joiner learns it
    // from the presence list (tab-focus ops only fire on a switch, so
    // they're invisible to anyone who joins afterwards). Persisted to
    // the attachment — in-memory-only would forget everyone's tab on
    // the next hibernation and mis-place peers for every later joiner.
    // The live relay below still drives real-time updates for peers
    // already connected.
    // Every selection is noted for the api's held check, whatever the role; the check answers only
    // the sessions that may change the content (liveSessions, docs/specs/024-agents/agent-changesets.md
    // "Held elements"). The DO's output gate holds
    // what follows until the write lands.
    if (opKind === 'select')
      this.judge(session, (until) => {
        if (until === null) this.selections.note(sender.id, selectionFromOp(clientOp));
      });
    if (opKind === 'tab-focus') {
      const { tabId, besideTabId } = clientOp as { tabId?: unknown; besideTabId?: unknown };
      if (typeof tabId === 'string') {
        sender.tabId = tabId.slice(0, MAX_TAB_ID_LEN);
        // The other pane of a side by side split (docs/specs/007-editor/split-view.md "Presence"),
        // clamped like tabId; anything but a string clears it. A tab-scoped session has one tab
        // and no split, so it never holds one.
        if (typeof besideTabId === 'string' && !session.tabScope)
          sender.besideTabId = besideTabId.slice(0, MAX_TAB_ID_LEN);
        else delete sender.besideTabId;
        ws.serializeAttachment({ ...session, presence: sender } satisfies SessionAttachment);
      }
    }
    // A follow is the room's to keep, never relayed: it tells the people followed, on their own sockets.
    if (opKind === 'follow') {
      this.noteFollow(ws, session, sender, clientOp);
      return;
    }
    // Presence ops relay unordered (ephemeral, no catch-up). Mutation
    // ops get a monotonic seq within the epoch and land in the catch-up
    // log so a reconnecting peer can replay the delta (docs/specs/012-collaboration/realtime-conflict-resolution.md, Level 1).
    if (isPresenceOp) {
      // A shove (docs/specs/008-canvas/avatar-mode.md) is ADDRESSED, not broadcast: it asks one peer to
      // step aside, and only the room knows which socket that is. Presence
      // ids are server-minted precisely so a client never learns another
      // peer's real owner id (docs/specs/015-api/public-api-and-tokens.md §6) — which also means a receiver can't
      // recognise its own id in the packet. So the routing happens here, and
      // a client acts on any avatar-push that reaches it.
      // The room decides who an answer belongs to, and relays only what it accepted, under the key it chose
      // (docs/specs/012-collaboration/vote-integrity.md): the sender's proof never leaves the room.
      // Chained, so answers apply in the order they arrived even though each one is hashed first: a quick change
      // of mind must not lose to the answer it replaced.
      if (opKind === 'poll-answer') {
        const op = clientOp;
        this.pollAnswers = this.pollAnswers
          .then(() => this.relayPollAnswer(ws, op))
          .catch(() => {});
        return;
      }
      if (opKind === 'avatar-push') {
        const targetId = (clientOp as { targetId?: unknown }).targetId;
        if (typeof targetId === 'string') {
          this.sendToPresence(targetId, { kind: 'op', from: sender.id, op: clientOp }, ws);
        }
        return;
      }
      this.broadcast({ kind: 'op', from: sender.id, op: clientOp }, ws);
    } else {
      // No comment author id leaves the room, whatever a client sent: it is
      // the author's owner id, a guest's credential. And a posted comment
      // carries the name of the session that sent it, the one on its
      // cursor, not whatever the frame claimed (docs/specs/012-collaboration/collab-race-hardening.md).
      const op = stampCommentAuthor(opForTheWire(clientOp), sender);
      const seq = this.sequenceMutation(sender.id, op, ws);
      // The relay skips the sender, so tell it the seq its op took: its own
      // ops are already applied, and a reconnect must not replay them. The
      // op's `ref` comes back with it, so a save waiting on this op knows the
      // ledger has it (docs/specs/012-collaboration/collab-race-hardening.md phase 6).
      const ref = isRoomOpRef(msg.ref) ? { ref: msg.ref } : {};
      this.sendTo(ws, { kind: 'cursor', epoch: this.epoch, seq, ...ref });
      if (opKind === 'poll-start' || opKind === 'poll-end') this.poll.noteLifecycle(op);
    }
  }

  // Answer a client's `sync` (docs/specs/012-collaboration/realtime-conflict-resolution.md, Level 1): given the last epoch+seq it
  // applied, either replay the ops it missed or tell it to re-hydrate.
  //
  //   - Same epoch, caught up (lastSeq >= seq) → empty delta.
  //   - Same epoch, within the log window → replay ops after lastSeq.
  //   - Same epoch but behind the trimmed log floor → resync (we no longer
  //     hold the ops it missed).
  //   - Fresh client (no epoch, lastSeq 0) → replay the whole current log;
  //     element ops apply idempotently by id, so re-applying ops the client
  //     already has from its D1 hydrate is harmless.
  //   - Any other epoch mismatch with prior progress → resync: the client
  //     saw a previous room instance and we can't map its seq onto ours.
  private sendCatchup(ws: WebSocket, epoch: string | null, lastSeq: number): void {
    const { ops, resync } = resolveCatchup(
      { epoch, lastSeq },
      { epoch: this.epoch, seq: this.seq, opLog: this.opLog },
    );
    // A tab-scoped session replays its own tab and its drawing tabs only, like the live relay; everybody but an
    // Editor a live tab's `stale`, once a tab, and reads its state then.
    const scope = this.scopeOf(ws);
    const level = this.levelOf(ws);
    const drawingOf = this.drawingReader();
    const visible = ops.flatMap((o) => {
      const seen = readerOpOf(o.op, level, { forReaders: this.readerOps, replayed: true });
      const op = seen === null || scope === null ? seen : opForScope(seen, scope, drawingOf);
      if (op === null) return [];
      return [op === o.op ? o : { ...o, op }];
    });
    const payload: ServerMessage = {
      kind: 'catchup',
      epoch: this.epoch,
      seq: this.seq,
      ops: level === 'edit' ? visible : lastStaleOnly(visible),
      resync,
    };
    this.sendTo(ws, payload);
  }

  /** Deliver one frame to one socket. */
  private sendTo(ws: WebSocket, payload: ServerMessage): void {
    this.deliver(ws, JSON.stringify(signedAsShown(payload)));
  }

  // One live poll answer (docs/specs/012-collaboration/vote-integrity.md). The poll decides the key from what the
  // room holds about this session, and the room relays only an accepted answer, as the poll rewrote it.
  private async relayPollAnswer(ws: WebSocket, op: unknown): Promise<void> {
    const session = this.readSession(ws);
    const sender = session?.presence;
    if (!session || !sender) return;
    const outcome = await this.poll.noteAnswer(op, {
      presenceId: sender.id,
      personTag: session.personTag ?? null,
      networkTag: session.networkTag ?? null,
      answeredAs: () => this.readSession(ws)?.pollAnsweredAs ?? null,
      rememberAnswer: (answeredAs) => {
        const latest = this.readSession(ws);
        if (latest) ws.serializeAttachment({ ...latest, pollAnsweredAs: answeredAs });
      },
    });
    if (!outcome.accepted) {
      // A stale or malformed answer is routine; a refusal is the interesting one. Never the key or the proof.
      if (outcome.reason !== 'no_poll' && outcome.reason !== 'bad_value') {
        console.warn('[live-poll] answer refused', { reason: outcome.reason });
      }
      return;
    }
    this.broadcast({ kind: 'op', from: sender.id, op: outcome.op }, ws);
    // Which of the poll's answers is theirs is theirs alone to know (docs/specs/012-collaboration/live-poll.md).
    this.sendTo(ws, { kind: 'op', from: SYSTEM_SENDER, op: outcome.told });
  }

  // Who this session follows (docs/specs/012-collaboration/follow-me-viewport.md "Who follows whom"): kept on the
  // session, then the person it stopped following and the one it now follows each hear their new list.
  private noteFollow(
    ws: WebSocket,
    session: SessionAttachment,
    sender: ParticipantPresence,
    op: unknown,
  ): void {
    const target = followTargetOf(op, sender.id);
    const before = session.following ?? null;
    if (before === target) return;
    const { following: _drop, ...rest } = session;
    ws.serializeAttachment({
      ...rest,
      presence: sender,
      ...(target ? { following: target } : {}),
    } satisfies SessionAttachment);
    if (before) this.sendFollowers(before);
    if (target) this.sendFollowers(target);
  }

  // Tell `target` who follows them, on their socket alone; `except` is a socket on its way out.
  private sendFollowers(target: string, except?: WebSocket): void {
    const sessions = this.sockets()
      .filter((s) => s !== except)
      .map((s) => this.readSession(s))
      .map((s) => ({ presenceId: s?.presence?.id, following: s?.following }));
    this.sendToPresence(
      target,
      { kind: 'followers', ids: followerIdsOf(sessions, target) },
      except,
    );
  }

  /** The one connected socket wearing this presence id. */
  private socketByPresence(presenceId: string): WebSocket | null {
    for (const ws of this.sockets()) {
      if (this.readSession(ws)?.presence?.id === presenceId) return ws;
    }
    return null;
  }

  // The room's one alarm, at the earliest of the facilitator grace deadline, the agent presences' next sweep and the
  // outbox's drain, or none when there is none of them (agent-presence I5, PR29; document-storage "The outbox").
  // The alarm as last set or read (null: none; undefined: not known), so a wake that changes no deadline writes none.
  private armedAt: number | null | undefined = undefined;

  // Whether an alarm's parts are running: what they ask for is armed once, when all of them have.
  private alarming = false;

  private armAlarm(): void {
    if (this.alarming) return;
    const deadlines = [
      this.baton.deadline(),
      this.agents.nextSweep() ?? undefined,
      this.content.deadline() ?? undefined,
      this.textDocumentNotices?.deadline() ?? undefined,
      this.sheetNotices?.deadline() ?? undefined,
    ].filter((d): d is number => d !== undefined);
    const at = deadlines.length === 0 ? null : Math.min(...deadlines);
    if (at === this.armedAt) return;
    // Setting one is a written row, so one that comes sooner than needed is left: it finds nothing due and arms the next.
    if (this.armedAt != null && this.armedAt > Date.now() && (at === null || at > this.armedAt))
      return;
    this.armedAt = at;
    if (at !== null) this.rows.rememberPayer();
    const asked = at === null ? this.state.storage.deleteAlarm() : this.state.storage.setAlarm(at);
    // Refused, it is not held: the next write or wake asks again (R4).
    void asked.catch((error: unknown) => {
      if (this.armedAt === at) this.armedAt = undefined;
      console.error(`[room-alarm] arm failed id=${this.content.boundId ?? 'unbound'}`, error);
    });
  }

  /** Agent entries past their expiry go; then the grace clock ran out (or did not, if they came back). */
  // Each part runs whatever another threw, and the next alarm is set whatever failed (document-storage.md R4).
  override alarm(): Promise<void> {
    return this.rows.runAfterWork(() => this.runAlarm());
  }

  private async runAlarm(): Promise<void> {
    this.wake.take();
    // A fired alarm is spent: none is set until this sets the next. The runtime runs one again that did not finish.
    this.armedAt = null;
    this.alarming = true;
    const id = this.content.boundId;
    try {
      await alarmPart(id, 'agents', async () => {
        const expired = await this.agents.sweep();
        for (const r of expired) agentPresenceLog('expired', r);
        if (expired.length > 0) this.broadcastPresence();
      });
      await alarmPart(id, 'baton', () => this.baton.alarm());
      await alarmPart(id, 'notices', () => this.textDocumentNotices?.alarm(Date.now()));
      await alarmPart(id, 'sheet-notices', () => this.sheetNotices?.alarm(Date.now()));
      await this.content.alarm(Date.now());
    } finally {
      this.alarming = false;
      this.armAlarm();
    }
  }

  // Internal: an agent presence write from the worker (room-agent-presence.ts). Same trust argument as /broadcast.
  private async handleAgentPresence(request: Request, url: URL): Promise<Response> {
    const res = await answerAgentPresence(this.agents, request, url, () =>
      this.broadcastPresence(),
    );
    this.armAlarm();
    return res;
  }

  // A trashed document or a changed link clears agent entries (room-agent-presence.ts, PR15).
  private async clearAgentsFor(op: unknown): Promise<void> {
    await clearAgentsForOp(this.agents, op, () => this.broadcastPresence());
    this.armAlarm();
  }

  // Hibernation event handlers for a session ending. The runtime removes
  // the socket from getWebSockets() itself; our job is only to shed the
  // rate window (so the map can't leak) and re-announce the roster.
  override webSocketClose(ws: WebSocket): void {
    this.sessionOver(ws);
  }

  override webSocketError(ws: WebSocket): void {
    this.sessionOver(ws);
  }

  // Whoever leaves pays for what his leaving writes, not whoever wrote here last.
  private sessionOver(ws: WebSocket): void {
    const session = this.readSession(ws);
    const payer = session ? payerOfSession(session) : Payer.unnamed;
    this.rows.run(payer, () => this.dropSession(ws));
  }

  // Sessions already seen off, so the close event of one the room ended itself changes nothing.
  private readonly dropped = new WeakSet<WebSocket>();

  private dropSession(ws: WebSocket): void {
    this.admissions.forget(ws);
    if (this.dropped.has(ws)) return;
    this.dropped.add(ws);
    this.opRates.delete(ws);
    const leaving = this.readSession(ws);
    // The last Viewer leaving lets the Viewer copies go, on the write queue so no stored update is midway.
    const copies = this.viewerCopies;
    if (copies && this.isViewer(ws))
      void this.queueTabWrite(() => copies.dropIdle(leaving?.documentId ?? null, ws));
    // A follower leaving is one fewer for the person they followed.
    if (leaving?.following) this.sendFollowers(leaving.following, ws);
    const presenceId = leaving?.presence?.id;
    if (presenceId) {
      this.baton.startGrace(presenceId);
      void this.selections.drop(presenceId).catch(() => {});
    }
    // Exclude the departing socket explicitly: depending on when the
    // runtime prunes it from getWebSockets(), it could otherwise still
    // appear in the roster of this very broadcast.
    this.broadcastPresence(ws);
  }

  // Every hello'd session with a live socket, by presence id: what the selection store answers
  // against, so an entry whose socket is gone never holds anything.
  private liveSessions(): Map<string, LiveSession> {
    const live = new Map<string, LiveSession>();
    for (const ws of this.sockets()) {
      const session = this.readSession(ws);
      const p = session?.presence;
      if (!p) continue;
      live.set(p.id, {
        name: p.name,
        color: p.color,
        personTag: session.personTag ?? null,
        // Only someone who may change the content holds what they select: never a Viewer.
        holds: levelAtLeast(parseStoredLevel(p.role), 'participate'),
      });
    }
    return live;
  }

  // Count the room's multiplayer session once, from the one place that sees
  // every participant (docs/specs/017-telemetry/telemetry.md). Runs after each hello, the only moment the
  // hello'd roster can grow; the decision and its session rule live in
  // room-multiplayer.ts.
  private noteMultiplayer(): void {
    const sockets = this.sockets();
    const sessions = sockets.map((ws) => this.readSession(ws));
    const decision = multiplayerDecision(
      sessions.map((s) => ({ present: Boolean(s?.presence), multiplayer: s?.multiplayer })),
    );
    for (const i of decision.mark) {
      const session = sessions[i];
      if (!session) continue;
      try {
        sockets[i]!.serializeAttachment({
          ...session,
          multiplayer: true,
        } satisfies SessionAttachment);
      } catch {
        // A socket that died mid-loop: the runtime reaps it, nothing to mark.
      }
    }
    const env = this.env;
    if (decision.report && env) {
      const write = reportServerEvent(env, 'Document', 'Used', 'Multiplayer');
      // Keep the DO alive until the row lands; the write swallows its own error.
      this.state.waitUntil(write);
    }
  }

  // Send each client the roster minus its own entry (room-roster.ts).
  broadcastPresence(except?: WebSocket): void {
    const entries: RosterEntry[] = [];
    for (const ws of this.sockets()) {
      if (ws === except) continue;
      const session = this.readSession(ws);
      entries.push({
        ws,
        presence: session?.presence ?? null,
        account: session?.account === true,
        personTag: session?.personTag ?? null,
      });
    }
    // Agent entries past their expiry never reach a frame; the store drops them on its next sweep (PR30).
    const now = Date.now();
    const agentEntries = this.agents.live().filter((r) => r.expiresAt > now);
    if (agentEntries.length < this.agents.live().length)
      void this.agents.sweep().then(() => this.armAlarm());
    for (const { ws, participants, agents } of rosterFrames(entries, agentEntries)) {
      this.sendTo(ws, { kind: 'presence', participants, agents });
    }
  }

  // ---------- RPC: what the worker asks of this document (document-client.ts, document-rpc.ts) ----------

  // Timed (server-timing.ts): a fresh isolate, the wake, the ready gate, each D1 round trip and the handler.
  async route(documentId: string, request: Request, identity: RouteIdentity): Promise<Response> {
    const timing = new ServerTiming();
    if (roomIsolate.take()) timing.add('room-cold', 0);
    const woke = this.wake.take();
    if (woke !== null) timing.add('room-wake', woke);
    const saved = tabSavedBy(request);
    let wasLocked = false;
    const response = await this.answer(
      documentId,
      (rpc) => {
        wasLocked = saved !== null && this.isStoredLocked(saved);
        return timing.measure('room-handler', () => rpc.route(documentId, request, identity));
      },
      timing,
    );
    if (saved !== null && !wasLocked && this.isStoredLocked(saved))
      for (const tabs of this.liveTabs.values()) tabs.lockStored(saved);
    return withServerTiming(response, timing);
  }

  // Asked only of a live tab, whose row holds no elements to read through.
  private isStoredLocked(tabId: string): boolean {
    const row = this.content
      .tabStore()
      ?.exec('SELECT data FROM tabs WHERE id = ? AND kind IS NOT NULL', tabId)
      .toArray()[0];
    return typeof row?.data === 'string' && row.data.includes('"locked":true');
  }

  async create(documentId: string, seed: DocumentSeed): Promise<CreateOutcome> {
    // A new document is born moved (M4); a re-commit of one D1 already holds moves first.
    return (await this.content.rpc(documentId, !seed.recommit)).create(documentId, seed);
  }

  async outline(documentId: string): Promise<DocumentOutline> {
    return (await this.content.rpc(documentId)).outline(documentId);
  }

  async hasTab(documentId: string, tabId: string): Promise<boolean> {
    return (await this.content.rpc(documentId)).hasTab(documentId, tabId);
  }

  async readableImages(
    documentId: string,
    imageIds: readonly string[],
    reader: ImageReader,
  ): Promise<string[]> {
    return (await this.content.rpc(documentId)).readableImages(documentId, imageIds, reader);
  }

  async tellHolds(documentId: string): Promise<boolean> {
    const told = await (await this.content.rpc(documentId)).tellHolds(documentId);
    if (!told) this.content.drainSoon();
    return told;
  }

  async image(documentId: string, request: Request, identity: RouteIdentity): Promise<Response> {
    return this.answer(documentId, (rpc) => rpc.image(documentId, request, identity));
  }

  async exportCopy(
    documentId: string,
    onlyTabId: string | null,
    redactAuthorsFor: string | null,
    copierLevel: AccessLevel = 'edit',
    review: CopiedReviewChoice | null = null,
  ): Promise<DocumentCopy | null> {
    return (await this.content.rpc(documentId)).exportCopy(
      documentId,
      onlyTabId,
      redactAuthorsFor,
      copierLevel,
      review,
    );
  }

  async importCopy(documentId: string, copy: DocumentCopy): Promise<ContentSummary> {
    return (await this.content.rpc(documentId, true)).importCopy(documentId, copy);
  }

  async item(documentId: string, itemId: string): Promise<Item | null> {
    return (await this.content.rpc(documentId)).item(documentId, itemId);
  }

  async readRange(
    documentId: string,
    query: RangeReadQuery,
    identity: RouteIdentity,
  ): Promise<ImportAnswer> {
    return (await this.content.rpc(documentId)).readRange(documentId, query, identity);
  }

  async pdfInsertFile(documentId: string, asker: PdfAsker): Promise<PdfInsertRead> {
    return (await this.content.rpc(documentId)).pdfInsertFile(documentId, asker);
  }

  async respondToForm(
    documentId: string,
    request: Request,
    identity: RouteIdentity,
  ): Promise<Response> {
    return this.answer(documentId, (rpc) => rpc.respondToForm(documentId, request, identity));
  }

  async formSheetThere(documentId: string, ask: SpreadsheetFormAsk): Promise<boolean> {
    return (await this.content.rpc(documentId)).formSheetThere(documentId, ask);
  }

  async writeFormResponse(documentId: string, row: SpreadsheetFormRow): Promise<SheetRowOutcome> {
    return (await this.content.rpc(documentId)).writeFormResponse(documentId, row);
  }

  async fileReport(
    documentId: string,
    tabId: string,
    report: RoomReport,
  ): Promise<ReportFileOutcome> {
    return (await this.content.rpc(documentId)).fileReport(documentId, tabId, report);
  }

  // A tab shared between documents (tab-shares.ts): a joining document's copy, the join recorded, and what another
  // holder sends. A room that holds no document answers every message `gone`.
  async sharedTabCopy(documentId: string, tabId: string): Promise<SharedTabCopy | null> {
    return (await this.content.rpc(documentId)).sharedTabCopy(documentId, tabId);
  }

  async shareJoined(
    documentId: string,
    tabId: string,
    member: string,
    seenUpdatedAt: number,
  ): Promise<boolean> {
    return (await this.content.rpc(documentId)).shareJoined(
      documentId,
      tabId,
      member,
      seenUpdatedAt,
    );
  }

  async receiveShares(
    documentId: string,
    from: string,
    messages: ShareMessage[],
  ): Promise<ShareAnswer[]> {
    return (await this.content.rpc(documentId)).receiveShares(documentId, from, messages);
  }

  // The document changed owner (room-share-client.ts).
  async partShares(documentId: string): Promise<void> {
    return (await this.content.rpc(documentId)).partShares(documentId);
  }

  // The Sheets migration's dry run (docs/specs/029-sheets/migration.md "How it runs"): counts, read as the summaries'
  // refresh reads, never through `rpc`.
  async sheetMigrationDry(documentId: string, documentName: string): Promise<SheetRoomDry> {
    return this.content.sheetMigrationDry(documentId, documentName);
  }

  // The Sheets migration's run (docs/specs/029-sheets/migration.md "The run"): through the gate, one transaction.
  async sheetMigrationRun(
    documentId: string,
    documentName: string,
    spreadsheet?: SplitSpreadsheet,
  ): Promise<SheetRoomRun> {
    const run = await this.content.sheetMigrationRun(documentId, documentName, spreadsheet);
    if (run.outcome === 'migrated') this.closeSessionsOfMigration(documentId);
    return run;
  }

  // The Sheets migration's way back (docs/specs/029-sheets/migration.md "The way back"): through the gate, one
  // transaction.
  async sheetMigrationRestore(documentId: string): Promise<SheetRoomRestore> {
    const restored = await this.content.sheetMigrationRestore(documentId);
    if (restored.outcome === 'restored') this.closeSessionsOfMigration(documentId);
    return restored;
  }

  // Every session ends once the Sheets migration changed the document or put it back ("Open editors", D532): each
  // editor loads the document again as it now is.
  private closeSessionsOfMigration(documentId: string): void {
    const count = this.closeSockets(() => [
      DOCUMENT_MIGRATED_CLOSE,
      DOCUMENT_MIGRATED_REASON,
    ]).length;
    console.info(`[sheets-migrate] sessions.closed ${documentId} count=${count}`);
  }

  async sheetCellsDigests(
    documentId: string,
    sheetIds: readonly string[],
  ): Promise<Record<string, string>> {
    return this.content.sheetCellsDigests(documentId, sheetIds);
  }

  // The content summaries' refresh (docs/specs/006-document/document-storage.md "Refreshing the summaries"): reads.
  // Never through `rpc`, whose gate may move content or take a handover: the read leaves the room's storage as it was.
  async contentSummary(documentId: string): Promise<ContentSummary> {
    return this.content.summaryWithoutWriting(documentId);
  }

  // The empty document clean-up's question (docs/specs/013-workspace/empty-document-cleanup.md "The sweep"): read as the
  // summaries' refresh reads, never through `rpc`.
  async recountContent(documentId: string): Promise<ContentSummary> {
    return this.content.recountWithoutWriting(documentId);
  }

  // The Pages migration's dry run (docs/specs/034-text-documents/migration.md "Running it"): counts, read as the
  // summaries' refresh reads, never through `rpc`.
  async pagesMigrationDry(documentId: string): Promise<PagesRoomPlan> {
    return this.content.pagesMigrationDry(documentId);
  }

  // The Pages migration's run and way back (docs/specs/034-text-documents/migration.md "The run", "The way back"):
  // through the gate. A landing or a restore ends every session, so each editor loads the document as it now is.
  async pagesMigrationRun(
    documentId: string,
    documentName: string,
    landing?: PagesRunLanding,
  ): Promise<PagesRoomRun> {
    const run = await this.content.pagesMigrationRun(documentId, documentName, landing);
    if (run.outcome === 'migrated') this.closeSessionsOfPagesMigration(documentId);
    return run;
  }

  async pagesMigrationRestore(documentId: string): Promise<PagesRoomRestore> {
    const restored = await this.content.pagesMigrationRestore(documentId);
    if (restored.outcome === 'restored') this.closeSessionsOfPagesMigration(documentId);
    return restored;
  }

  private closeSessionsOfPagesMigration(documentId: string): void {
    const count = this.closeSockets(() => [
      DOCUMENT_MIGRATED_CLOSE,
      DOCUMENT_MIGRATED_REASON,
    ]).length;
    console.info(`[migrate-pages] sessions.closed ${documentId} count=${count}`);
  }

  async textDocumentWriting(documentId: string, tabId: string): Promise<ArticleWritingDigest> {
    return this.content.textDocumentWriting(documentId, tabId);
  }

  // The sweep's move (docs/specs/006-document/document-storage-move.md "The sweep"): the room's move
  // outcome, moving now when it has not; null when D1 has no row for the document (G1).
  async move(documentId: string): Promise<MoveOutcome | null> {
    this.content.bind(documentId);
    if (!this.handedOver && (await this.handOver(documentId))) {
      throw new RoomNotReadyError(documentId, 'handover');
    }
    return this.content.move(documentId);
  }

  // An RPC answering a Response: a room not ready yet answers its named 503 rather than throwing.
  private async answer(
    documentId: string,
    call: (rpc: DocumentRoomRpc) => Promise<Response>,
    timing?: ServerTiming,
  ): Promise<Response> {
    let rpc: DocumentRoomRpc;
    try {
      rpc = timing
        ? await timing.measure('room-gate', () => this.content.rpc(documentId, false, timing))
        : await this.content.rpc(documentId);
    } catch (error) {
      if (error instanceof RoomNotReadyError) return error.response();
      throw error;
    }
    return call(rpc);
  }
}

// A live tab kind's edits in its room (docs/specs/006-document/kinds-outside-the-canvas.md "Live state"): the room is
// the one writer. Each frame of the kind is checked (its tab is of the kind and in this document, its update decodes,
// no limit is passed) and sequenced to everyone else at once. An Editor's are gathered for a moment and appended to the
// tab's log as one row, on the room's write queue, and only then confirmed to their senders: a page sends again what was
// not confirmed. Updates commute, so the order the queue keeps is for storage, not for merging.
// An update under a client id that is somebody else's is refused, and so is one the room holds otherwise ("Whose id a
// change is under"). An Editor's update is then stored as it is; anyone else's is judged by what it changes ("The level
// an update asks").
// A kind whose state stands on something its tab's row names refuses a frame made on anything else, and may have
// the state replaced together with its row ("Replacing a state with its row").
import {
  isRoomOpRef,
  LIVE_TAB_ID_TAKEN,
  type AccessLevel,
  type LiveTabRefusalName,
  type ServerMessage,
} from '@livedoc/api-schema';
import type { Tab } from '@livedoc/document';
import { base64OfBytes, bytesOfBase64 } from '@livedoc/text-documents';
import { isTabRevStale, tabWriteStatements } from '../db/tabs';
import { imageRefAddStatements } from '../db/image-refs';
import type { DocumentEnv } from '../types';
import type { ForReaders } from '../document-room/room-reader-ops';
import { frameForReaders } from './live-tab-past';
import type { RoomTimer } from '../written-rows/room-rows';
import type { LiveTabCaps, LiveTabKind, LiveTabLimit, LiveTabOpening } from './live-tab-kind';
import {
  changesNothing,
  GatheredUpdates,
  type LiveTabPlace,
  ROOM_GATHERS_BYTES,
  ROOM_GATHERS_MS,
} from './gathered-updates';
import { liveTabLimitOf } from './live-tab-limits';
import {
  appendLiveTabUpdate,
  compactionDue,
  compactLiveTab,
  replaceStateStatements,
  storedLiveTab,
  storedLiveTabRow,
  storedUpdates,
} from './live-tab-store';
import { LiveTabWriters, type LiveTabSending } from './live-tab-writers';

export type RoomLiveTabHooks = {
  env: DocumentEnv | undefined;
  enqueue: <T>(step: () => Promise<T>) => Promise<T>;
  // The same queue for a step that only gathers, or stores what was: any other step first has the gathered stored, so
  // it reads the tab whole. And the room's timer, for what is stored a moment later.
  // None: every update is stored as it comes.
  gathering?: { enqueue: <T>(step: () => Promise<T>) => Promise<T>; after: RoomTimer };
  // `forReaders`: what everybody but an Editor receives in place of the op (room-reader-ops.ts).
  sequence: (from: string, op: unknown, except?: WebSocket, forReaders?: ForReaders) => number;
  sendTo: (ws: WebSocket, payload: ServerMessage) => void;
  position: () => { epoch: string; seq: number };
  // Whether a socket is still open; one that was heard counts as open where the room does not say.
  isHere?: (ws: WebSocket) => boolean;
  // The limits checked; the kind's unless a test sizes them.
  caps?: LiveTabCaps;
  // Told of each update stored from a socket or the door, after it is relayed, on the write queue: who wrote it
  // (live-editing-and-storage.md "Who changed what"). Never told by storeAndRelay alone.
  stored?: (
    place: { documentId: string; tabId: string },
    update: Uint8Array,
    author: { key: string | null; name: string | null; color: string | null },
  ) => Promise<void>;
  // A Viewer's copy of the kind's tabs (docs/specs/034-text-documents/live-editing-and-storage.md "A Viewer's copy"):
  // made ready before each update is stored, then given it, on the write queue; what it answers goes to Viewers.
  viewers?: {
    ready: (place: { documentId: string; tabId: string }) => Promise<void>;
    relay: (place: { documentId: string; tabId: string }, update: Uint8Array) => Promise<unknown>;
  };
  // A text document's notification window (docs/specs/034-text-documents/review.md "Notifications"): told before each
  // update is stored, on the write queue, so it notes what the tab held before the window's first. Never throws.
  notices?: { ready: (place: { documentId: string; tabId: string }) => Promise<void> };
  // Told of each replacement once written and told, on the write queue, with the state it replaced, who asked and the
  // version it opens (docs/specs/035-pdf-documents/version-history.md "Across a replacement"). Never throws.
  replaced?: (
    place: { documentId: string; tabId: string },
    replaced: LiveTabOpening & { before: readonly Uint8Array[]; by: LiveTabAuthor },
  ) => Promise<void>;
};

/** Who wrote or asked: their adder key (none without an identity), and the name and colour their presence shows. */
export type LiveTabAuthor = { key: string | null; name: string | null; color: string | null };

export type LiveTabSender = {
  ws: WebSocket;
  presenceId: string;
  documentId: string | null;
  // The sender's server-verified level, never what a frame claims.
  level: AccessLevel;
  // The adder key its ticket carries (share-roles.md "Integrity"), none without an identity: what a kind's judge reads
  // as the sender's own.
  adderKey: string | null;
  // The name and colour its presence shows: they label what it writes, never say whose it is.
  author?: { name: string | null; color: string | null };
};

export type LiveTabFrame = { kind: string; tabId: string; update: string; on?: string };

/** A frame, or its tab's word that the reader has to read the state again. */
export type LiveTabOp = LiveTabFrame | { kind: string; tabId: string; stale: true };

/** Who asks a replacement: their document and level, and, where known, their key and their presence's label. */
export type LiveTabAsker = Pick<LiveTabSender, 'documentId' | 'level'> &
  Partial<Pick<LiveTabSender, 'adderKey' | 'author'>>;

const NO_LABEL = { name: null, color: null };

/**
 * How long after a lock is stored the tab still takes what was on its way (ms, (default)): an editor stops at once as
 * the lock reaches it, so what it sent until then arrives within this (locked-tabs.md "Somebody who is typing").
 */
export const LOCK_SETTLES_MS = 10_000;

// How often a replacement reads the tab's row again when a save moved it in between.
const REPLACE_ATTEMPTS = 3;

/** Why a frame was refused, for the log's fingerprint. */
export type LiveTabRefusal =
  'shape' | 'decode' | 'wrong-kind' | 'no-store' | 'unreadable' | 'stands-elsewhere' | 'locked';

/**
 * Why an update that reached a tab of the kind was kept out: its sender's level asks more, it changes what is not its
 * sender's own, it cannot be read yet, it was made on something the tab's row no longer names, the tab is locked, or it
 * is under a client id that is somebody else's or that the room holds other changes under.
 */
type StandingRefusal =
  | 'level'
  | 'not-yours'
  | 'unreadable'
  | 'stands-elsewhere'
  | 'locked'
  | { readonly client: number };

/** What became of an update sent by the door: stored (and relayed), or why it was refused. */
export type PostedOutcome =
  'stored' | 'level' | 'not-yours' | 'id-taken' | Exclude<LiveTabRefusal, 'shape'> | LiveTabLimit;

/** What a standing refusal told to its sender is named. */
const REFUSAL_NAMES: Record<
  Exclude<StandingRefusal, 'unreadable' | { client: number }>,
  LiveTabRefusalName
> = {
  level: 'level_too_low',
  'not-yours': 'not_your_mark',
  'stands-elsewhere': 'stored_file_changed',
  locked: 'tab_locked',
};

/** The frame, when the op is one of the kind's; else null. */
export function liveTabFrameOf(kind: LiveTabKind, op: unknown): LiveTabFrame | null {
  if (typeof op !== 'object' || op === null) return null;
  const frame = op as { kind?: unknown; tabId?: unknown; update?: unknown; on?: unknown };
  if (frame.kind !== kind.frame) return null;
  if (typeof frame.tabId !== 'string' || typeof frame.update !== 'string') return null;
  // What the frame says it was made on rides along to everyone, as sent.
  const on = typeof frame.on === 'string' ? { on: frame.on } : {};
  return { kind: kind.frame, tabId: frame.tabId, update: frame.update, ...on };
}

/**
 * A replacement's outcome: written; or refused, by the kind's judge (`judged`, its name the kind's) or before it
 * (`shape`: no replacement of the kind; `no-store`: the room holds no document; `wrong-kind`: no such tab of it).
 */
export type LiveTabReplaced =
  | { readonly ok: true; readonly tabId: string }
  | {
      readonly ok: false;
      readonly judged: boolean;
      readonly tabId: string | null;
      readonly refusal: string;
    };

export class RoomLiveTabs {
  private readonly kind: LiveTabKind;
  private readonly hooks: RoomLiveTabHooks;
  // Each tab's updates relayed and not stored yet, by tab id.
  private readonly gathered = new Map<string, GatheredUpdates>();
  // When each tab's lock was stored, while what was on its way may still arrive.
  private readonly lockedAt = new Map<string, number>();
  // Whose id each change is under; none for a kind whose updates are not Yjs's, or a room without storage.
  private readonly writers: LiveTabWriters | null;

  constructor(kind: LiveTabKind, hooks: RoomLiveTabHooks) {
    this.kind = kind;
    this.hooks = hooks;
    this.writers =
      kind.writers && hooks.env
        ? new LiveTabWriters(
            kind,
            kind.writers,
            hooks.env,
            (tabId) => this.gathered.get(tabId)?.update ?? null,
            hooks.isHere ?? (() => true),
          )
        : null;
  }

  /** The save that locks the tab has just been stored; everyone hears of it next. */
  lockStored(tabId: string): void {
    this.lockedAt.set(tabId, Date.now());
  }

  /** Whether the lock its row holds keeps changes out of the tab now. */
  private isHeldByLock(tabId: string, tab: Readonly<Record<string, unknown>>): boolean {
    if (tab.locked !== true) return false;
    const at = this.lockedAt.get(tabId);
    if (at === undefined) return true;
    if (Date.now() - at < LOCK_SETTLES_MS) return false;
    this.lockedAt.delete(tabId);
    return true;
  }

  private refused(documentId: string | null, tabId: string | null, reason: LiveTabRefusal): void {
    console.warn(
      `${this.kind.tag} update-refused document=${documentId ?? 'unbound'} tab=${tabId ?? '-'} reason=${reason}`,
    );
  }

  private refusedEdit(documentId: string, tabId: string, limit: LiveTabLimit): void {
    console.warn(
      `${this.kind.tag} edit-refused document=${documentId} tab=${tabId} limit=${limit}`,
    );
  }

  /**
   * Whether this update is kept out of a tab of the kind: the refusal, or what is to be done once it is taken. One made
   * on anything but what the tab's row names is refused first, and a Viewer's unread. Then, on a locked tab, one that
   * changes more than comments, whoever sends it. Then one under an id that is taken, before its level is judged: the
   * judge reads what an update changes, and one passed over changes nothing. Then a Participant's by what the kind says
   * it asks.
   */
  private async standingRefusal(
    env: DocumentEnv,
    where: { documentId: string; tabId: string; tab: Record<string, unknown> },
    sent: LiveTabSending & { readonly on: string | undefined },
  ): Promise<StandingRefusal | { take: () => Promise<void> }> {
    const { kind } = this;
    const { documentId, tabId, tab } = where;
    const { update, level, key: adderKey } = sent;
    if (kind.standsOn && sent.on !== (kind.standsOn(tab) ?? undefined)) {
      this.refused(documentId, tabId, 'stands-elsewhere');
      return 'stands-elsewhere';
    }
    if (level !== 'view' && this.isHeldByLock(tabId, tab)) {
      // Judged against the state as it stands, so what was gathered is stored first.
      await this.storeGathered();
      const alone = kind.state.threadsAlone(await storedUpdates(env, kind, tabId), update, tab);
      if (alone !== true) {
        const reason = alone === false ? 'locked' : alone;
        this.refused(documentId, tabId, reason);
        return reason;
      }
    }
    const { writers } = this;
    const place = { documentId, tabId };
    const read = level === 'view' ? null : ((await writers?.read(place, sent)) ?? null);
    if (read && 'client' in read) return read;
    const taken = { take: async () => void (read && (await writers?.take(place, sent, read))) };
    if (level === 'edit') return taken;
    const reads = level === 'participate' ? kind.state.asks : undefined;
    const asks = reads
      ? reads(await storedUpdates(env, kind, tabId), update, tab, { adderKey })
      : 'edit';
    if (asks === 'participate') return taken;
    if (asks === 'unreadable') {
      this.refused(documentId, tabId, 'unreadable');
      return 'unreadable';
    }
    console.warn(
      `${kind.tag} level-refused document=${documentId} tab=${tabId} level=${level} asks=${asks}`,
    );
    return asks === 'not_your_mark' ? 'not-yours' : 'level';
  }

  /**
   * What everybody but an Editor receives for an update: the frame without what it deletes of its own writing, and a
   * Viewer their copy's answer (null for nothing), where the kind keeps one.
   */
  private async forReaders(
    place: { documentId: string; tabId: string },
    update: Uint8Array,
    frame: LiveTabOp,
  ): Promise<ForReaders> {
    const cleared = frameForReaders(this.kind, frame, update);
    const viewers = this.hooks.viewers;
    return {
      participate: cleared,
      view: viewers ? ((await viewers.relay(place, update)) ?? null) : cleared,
    };
  }

  /** One op from the room to one socket. */
  private tell(ws: WebSocket, op: Record<string, unknown>): void {
    this.hooks.sendTo(ws, { kind: 'op', from: 'system', op });
  }

  /**
   * One replacement of a tab's state with its row ("Replacing a state with its row"), asked from a socket: judged by
   * the kind, written in one transaction at the revision the row was read at, then told to everyone, the sender too.
   * A refusal is told to the sender alone, and nothing is written.
   */
  async replace(sender: LiveTabSender, op: unknown, ref?: unknown): Promise<boolean> {
    const echo = isRoomOpRef(ref) ? { ref } : {};
    const replaced = await this.replaceAsked(sender, op, (seq) =>
      this.hooks.sendTo(sender.ws, {
        kind: 'cursor',
        epoch: this.hooks.position().epoch,
        seq,
        ...echo,
      }),
    );
    if (!replaced.ok && replaced.judged)
      this.tell(sender.ws, {
        kind: `${this.kind.frame}-refused`,
        tabId: replaced.tabId,
        name: replaced.refusal,
        replacement: true,
      });
    return replaced.ok;
  }

  /**
   * One replacement asked by a socket or by a door (a REST caller, through the room: files-print-and-sync.md
   * "Repository sync"): the same judge on the write queue. `written` hears the last seq told, inside the queue.
   * A refusal says whether the kind judged it (`judged`: its name is the kind's) or it never reached the judge.
   */
  async replaceAsked(
    asker: LiveTabAsker,
    op: unknown,
    written: (seq: number) => void = () => {},
  ): Promise<LiveTabReplaced> {
    return this.hooks.enqueue(() => this.replaceOnQueue(asker, op, written));
  }

  /** One replacement, on the write queue its caller is already on (a version's restore: version-history.md). */
  async replaceOnQueue(
    asker: LiveTabAsker,
    op: unknown,
    written: (seq: number) => void = () => {},
  ): Promise<LiveTabReplaced> {
    const { kind } = this;
    const replace = kind.replace;
    const tabId = replace?.tabIdOf(op) ?? null;
    if (!replace || tabId === null) {
      this.refused(asker.documentId, null, 'shape');
      return { ok: false, judged: false, tabId, refusal: 'shape' };
    }
    const { env } = this.hooks;
    const documentId = asker.documentId;
    if (!env || !documentId) {
      this.refused(documentId, tabId, 'no-store');
      return { ok: false, judged: false, tabId, refusal: 'no-store' };
    }
    const where = `document=${documentId} tab=${tabId}`;
    {
      for (let attempt = 1; ; attempt += 1) {
        const row = await storedLiveTabRow(env, kind, documentId, tabId);
        if (!row) {
          this.refused(documentId, tabId, 'wrong-kind');
          return { ok: false, judged: false, tabId, refusal: 'wrong-kind' };
        }
        // Its stored file is the tab's content, whatever the replacement is made for (locked-tabs.md).
        if (this.isHeldByLock(tabId, row.body)) {
          console.warn(`${kind.tag} replacement-refused ${where} name=${REFUSAL_NAMES.locked}`);
          return { ok: false, judged: true, tabId, refusal: REFUSAL_NAMES.locked };
        }
        const now = Date.now();
        const before = await storedUpdates(env, kind, tabId);
        const judged = await replace.judge({
          env,
          documentId,
          tabId,
          op,
          tab: row.body,
          stored: before,
          adderKey: asker.adderKey ?? null,
          level: asker.level,
          now,
        });
        if ('refusal' in judged) {
          console.warn(`${kind.tag} replacement-refused ${where} name=${judged.refusal}`);
          return { ok: false, judged: true, tabId, refusal: judged.refusal };
        }
        const tab = { ...judged.tab, id: tabId, name: row.name } as unknown as Tab;
        try {
          await env.DOCUMENT_DB.batch([
            // The row first: its revision trigger aborts the whole batch when a save moved the tab since it was read.
            ...tabWriteStatements(env, documentId, tab, row.orderIndex, { expected: row.rev }, now),
            ...replaceStateStatements(env, kind, tabId, judged.state, now),
            ...judged.statements,
          ]);
        } catch (error) {
          if (!isTabRevStale(error) || attempt >= REPLACE_ATTEMPTS) throw error;
          continue;
        }
        let seq = 0;
        for (const told of judged.told) seq = this.hooks.sequence('system', told);
        written(seq);
        console.info(`${kind.tag} ${judged.log} ${where}`);
        await judged.after?.();
        await this.hooks.replaced?.(
          { documentId, tabId },
          {
            ...judged.opening,
            before,
            by: { key: asker.adderKey ?? null, ...NO_LABEL, ...asker.author },
          },
        );
        return { ok: true, tabId };
      }
    }
  }

  /** One frame of the kind from a socket: stored, then relayed; refused and logged otherwise. */
  async accept(sender: LiveTabSender, op: unknown, ref?: unknown): Promise<boolean> {
    const { kind } = this;
    const frame = liveTabFrameOf(kind, op);
    if (!frame) {
      this.refused(sender.documentId, null, 'shape');
      return false;
    }
    const update = bytesOfBase64(frame.update);
    if (!update || !kind.state.decodes(update)) {
      this.refused(sender.documentId, frame.tabId, 'decode');
      return false;
    }
    const { env } = this.hooks;
    const documentId = sender.documentId;
    if (!env || !documentId) {
      this.refused(documentId, frame.tabId, 'no-store');
      return false;
    }
    // An Editor's is stored as it is, so it may be gathered. Anyone else's is judged against the state, which has to be
    // whole for that.
    const gathering = sender.level === 'edit' ? this.hooks.gathering : undefined;
    return (gathering?.enqueue ?? this.hooks.enqueue)(async () => {
      const tab = await storedLiveTab(env, kind, documentId, frame.tabId);
      if (!tab) {
        this.refused(documentId, frame.tabId, 'wrong-kind');
        return false;
      }
      const where = { documentId, tabId: frame.tabId, tab };
      const author = {
        key: sender.adderKey,
        name: sender.author?.name ?? null,
        color: sender.author?.color ?? null,
      };
      const sent = { update, on: frame.on, level: sender.level, ws: sender.ws, ...author };
      // Every answer names the op it answers, so its sender knows which of its changes was refused.
      const echo = isRoomOpRef(ref) ? { ref } : {};
      const standing = await this.standingRefusal(env, where, sent);
      if (typeof standing !== 'string' && 'client' in standing) {
        // The sender makes the change again under a fresh id, so it is told which one it cannot write under.
        this.tell(sender.ws, {
          kind: `${kind.frame}-refused`,
          tabId: frame.tabId,
          name: LIVE_TAB_ID_TAKEN,
          client: standing.client,
          ...echo,
        });
        return false;
      }
      if (typeof standing === 'string') {
        // Refused whole, and told to the sender alone by name; an update that cannot be read follows one the
        // sender has been told of already.
        if (standing !== 'unreadable')
          this.tell(sender.ws, {
            kind: `${kind.frame}-refused`,
            tabId: frame.tabId,
            name: REFUSAL_NAMES[standing],
            ...echo,
          });
        return false;
      }
      const place = { documentId, tabId: frame.tabId };
      const confirm = (seq: number) =>
        this.hooks.sendTo(sender.ws, {
          kind: 'cursor',
          epoch: this.hooks.position().epoch,
          seq,
          ...echo,
        });
      if (changesNothing(update)) {
        // Nothing to store or to tell anyone: confirmed, so its sender does not wait or send it again.
        confirm(this.hooks.position().seq);
        return true;
      }
      const gathered =
        this.gathered.get(frame.tabId) ?? new GatheredUpdates(place, kind.state.merge);
      const limit = await liveTabLimitOf(
        env,
        kind,
        frame.tabId,
        gathered.with(update),
        this.hooks.caps,
      );
      if (limit) {
        // Refused whole: nothing stored or relayed; the sender alone is told which limit.
        this.refusedEdit(documentId, frame.tabId, limit);
        this.tell(sender.ws, { kind: `${kind.frame}-refused`, tabId: frame.tabId, limit, ...echo });
        return false;
      }
      // Before the first of them, while what is stored is still what the tab held.
      if (!this.gathered.has(frame.tabId)) {
        await this.hooks.viewers?.ready(place);
        await this.hooks.notices?.ready(place);
      }
      await standing.take();
      await indexPlacedImages(env, kind, frame.tabId, update);
      const forReaders = await this.forReaders(place, update, frame);
      const seq = this.hooks.sequence(sender.presenceId, frame, sender.ws, forReaders);
      gathered.add(update, author, () => confirm(seq));
      this.gathered.set(frame.tabId, gathered);
      if (gathering && gathered.update.byteLength < ROOM_GATHERS_BYTES) this.storeSoon(gathering);
      else await this.storeGathered();
      return true;
    });
  }

  private callOff: (() => void) | null = null;

  // Counted from the first gathered, not the last, so steady typing is stored as it goes.
  private storeSoon({ enqueue, after }: NonNullable<RoomLiveTabHooks['gathering']>): void {
    this.callOff ??= after(ROOM_GATHERS_MS, () => void enqueue(() => this.storeGathered()));
  }

  /** Whether updates were relayed that are not stored yet. */
  get isGathering(): boolean {
    return this.gathered.size > 0;
  }

  // Nothing gathered waits any more.
  private letGathered(): void {
    this.callOff?.();
    this.callOff = null;
    this.gathered.clear();
  }

  /** The room holds no document any more: nothing of it is remembered. */
  forget(): void {
    this.letGathered();
    this.writers?.forget();
  }

  /**
   * Stores what each tab gathered as one row, with one round of what follows a stored update, and only then confirms
   * each to its sender. On the write queue its caller is already on. What cannot be stored is confirmed to nobody, so
   * the pages that hold it send it again.
   */
  async storeGathered(): Promise<void> {
    const { env } = this.hooks;
    const all = [...this.gathered.values()];
    this.letGathered();
    if (!env) return;
    for (const { place, update, byAuthor, confirm } of all) {
      const { documentId, tabId } = place;
      const started = Date.now();
      try {
        const log = await this.append(env, place, update);
        for (const tell of confirm) tell();
        console.info(
          `${this.kind.tag} persisted document=${documentId} tab=${tabId} gathered=${confirm.length} bytes=${update.byteLength} ${log} ms=${Date.now() - started}`,
        );
      } catch (error) {
        this.writers?.notStored(tabId);
        console.error(
          `${this.kind.tag} gathered-not-stored document=${documentId} tab=${tabId} gathered=${confirm.length} error=${String(error)}`,
        );
        continue;
      }
      for (const each of byAuthor.values())
        await this.hooks.stored?.(place, each.update, each.author);
    }
  }

  // One row of the log, or folded into the chunks when no row could hold it or the log has grown enough.
  private async append(
    env: DocumentEnv,
    { documentId, tabId }: LiveTabPlace,
    update: Uint8Array,
  ): Promise<string> {
    const { kind } = this;
    if (update.byteLength > kind.sizes.chunkBytes) {
      await compactLiveTab(env, kind, tabId, update);
      await this.writers?.stored(tabId, update);
      return 'folded=true';
    }
    const log = await appendLiveTabUpdate(env, kind, tabId, update);
    await this.writers?.stored(tabId, update);
    if (compactionDue(kind, log)) {
      const chunks = await compactLiveTab(env, kind, tabId);
      console.info(`${kind.tag} compacted document=${documentId} tab=${tabId} chunks=${chunks}`);
    }
    return `log=${log.bytes} updates=${log.updates}`;
  }

  /**
   * One update sent by the door, whose route says the sender's level: stored on the same write queue as the frames,
   * then relayed from the system, as an op when it fits a frame, else as the tab's `stale`. An update no row of the
   * log could hold is folded into the chunks at once.
   */
  async acceptPosted(
    documentId: string,
    tabId: string,
    update: Uint8Array,
    // An Editor's unless the route says otherwise: every route gates an edit of the tab before it posts. `on`:
    // what the update was made on, where the kind's state stands on something. `adderKey`: the sender's, where the route
    // knows it.
    {
      level = 'edit',
      on,
      adderKey = null,
    }: { level?: AccessLevel; on?: string; adderKey?: string | null } = {},
  ): Promise<PostedOutcome> {
    const { kind } = this;
    if (!kind.state.decodes(update)) {
      this.refused(documentId, tabId, 'decode');
      return 'decode';
    }
    const { env } = this.hooks;
    if (!env) {
      this.refused(documentId, tabId, 'no-store');
      return 'no-store';
    }
    return this.hooks.enqueue(async () => {
      const tab = await storedLiveTab(env, kind, documentId, tabId);
      if (!tab) {
        this.refused(documentId, tabId, 'wrong-kind');
        return 'wrong-kind';
      }
      const author = { key: adderKey, ...NO_LABEL };
      const sent = { update, on, level, ...author };
      const standing = await this.standingRefusal(env, { documentId, tabId, tab }, sent);
      if (typeof standing === 'string') return standing;
      if ('client' in standing) return 'id-taken';
      const limit = await liveTabLimitOf(env, kind, tabId, update, this.hooks.caps);
      if (limit) {
        this.refusedEdit(documentId, tabId, limit);
        return limit;
      }
      await standing.take();
      await this.storeAndRelay(documentId, tabId, update, 'door');
      await this.hooks.stored?.({ documentId, tabId }, update, author);
      return 'stored';
    });
  }

  /**
   * Stores one update the room itself makes or a route has judged, folding one no log row could hold into the chunks,
   * and relays it from the system, as an op when it fits a frame, else as the tab's `stale`. Runs on the write queue
   * its caller is already on; never tells the `stored` hook.
   */
  async storeAndRelay(
    documentId: string,
    tabId: string,
    update: Uint8Array,
    via: 'door' | 'room' = 'room',
  ): Promise<void> {
    const { kind } = this;
    const env = this.hooks.env;
    if (!env) throw new Error(`${kind.tag} no store for a system update`);
    const started = Date.now();
    const place = { documentId, tabId };
    await this.hooks.viewers?.ready(place);
    await this.hooks.notices?.ready(place);
    const log = await this.append(env, place, update);
    await indexPlacedImages(env, kind, tabId, update);
    const encoded = base64OfBytes(update);
    const op =
      encoded.length <= kind.sizes.frameChars
        ? { kind: kind.frame, tabId, update: encoded }
        : { kind: kind.frame, tabId, stale: true as const };
    this.hooks.sequence('system', op, undefined, await this.forReaders(place, update, op));
    console.info(
      `${kind.tag} persisted document=${documentId} tab=${tabId} bytes=${update.byteLength} via=${via} ${log} relay=${'stale' in op ? 'stale' : 'op'} ms=${Date.now() - started}`,
    );
  }
}

/**
 * The gallery images a stored update places, added to its tab's references before it is relayed, so a reader who draws
 * the picture the moment it arrives is served (docs/specs/009-elements/images.md "A live tab's references"); the
 * drain's replace then corrects the rows to what the state places.
 */
async function indexPlacedImages(
  env: DocumentEnv,
  kind: LiveTabKind,
  tabId: string,
  update: Uint8Array,
): Promise<void> {
  const placed = kind.state.placedImages?.(update) ?? [];
  if (placed.length === 0) return;
  await env.DOCUMENT_DB.batch(imageRefAddStatements(env, tabId, [...placed]));
  console.info(`${kind.tag} images indexed tab=${tabId} count=${placed.length}`);
}

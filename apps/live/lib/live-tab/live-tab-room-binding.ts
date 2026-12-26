// Binds a live tab kind's state to the room (docs/specs/006-document/kinds-outside-the-canvas.md "Live state";
// docs/specs/034-text-documents/live-editing-and-storage.md "Sending", "Reconnecting", "The local copy"), the kind
// declaring only what is its own:
// - the room's updates are taken from before the state is read, held until it is, so none fall between the two; a
//   state read earlier than that is caught up at once;
// - every change made here goes out as one op of the kind while the room is open, or by the door when too large
//   for a frame; while the room is closed nothing goes out, and the next open catches up;
// - a catch-up reads what the room holds beyond this browser and sends what the room lacks; Yjs makes both harmless
//   to repeat, so nothing is lost or doubled;
// - an edit the room has not confirmed in time is kept in this browser's local copy, deleted once the room holds it,
//   and a copy left behind is merged and sent when the tab is opened again;
// - a change the room refuses for the client id it is under, or a copy the room by now holds other changes under, is
//   made again under a fresh id ("Whose id a change is under"): the surface opens the tab again, and the binding it
//   left hands what was written here to the next, every word of it;
// - a binding closed or discarded never sends again, whatever answer arrives late; a discarded one keeps no local
//   copy, so a change the room refused is gone from this browser;
// - for a kind that reads what lies beyond the room, what the room is known to hold is kept, that reading is kept
//   with the local copy, and a copy made on something else than the state stands on is handed over, never merged.
import * as Y from 'yjs';
import { changeEnds, changesMadeAgain, overlapsHeld, readChanges } from '@livedoc/live-updates';
import { LIVE_TAB_ID_TAKEN } from '@livedoc/api-schema';
import { base64OfBytes } from '@livedoc/office-packages';
import { ApiError } from '@/lib/api/core';
import { debugLog } from '@/lib/debug-log';
import { noteWritesTaken } from '@/lib/writes-paused';
import { CopyLedger } from './copy-ledger';
import type { LiveTabBus } from './live-tab-bus';
import type { LiveTabCopy, LiveTabCopyStore } from './live-tab-copies';
import { liveTabSaveFacts, type SaveFactsSource } from './live-tab-save-status';

/** The origin a room update is applied with, so the provider never echoes it. */
export const ROOM_ORIGIN = Symbol('room');
/** A room update's transaction meta: the presence id of whoever sent it, where the room said (tools.md "Show live edits"). */
export const ROOM_SENDER = 'livedoc:room-sender';

/** Applies a room update as one transaction from the room, naming its sender in the transaction's meta. */
export function applyRoomUpdate(doc: Y.Doc, update: Uint8Array, from: string | undefined): void {
  doc.transact((tr) => {
    if (from) tr.meta.set(ROOM_SENDER, from);
    Y.applyUpdate(doc, update, ROOM_ORIGIN);
  }, ROOM_ORIGIN);
}
/** The origin a local copy left behind is merged with: sent by the catch-up, never as an edit of its own. */
export const COPY_ORIGIN = Symbol('local-copy');

// An update with no structs and no deletions: two zero counts.
const EMPTY_UPDATE_BYTES = 2;

/** What a live tab kind declares to its binding. */
export type LiveTabClientKind<Frame extends string> = {
  /** The op kind of its frames. */
  readonly frame: Frame;
  /** Its log tag, as the room's: `[text-document]`, `[pdf]`. */
  readonly tag: string;
  /** The most base64 one frame carries; a larger update goes by the door. */
  readonly frameChars: number;
  /** How long a change the room has not confirmed waits before this browser keeps it. */
  readonly localSaveMs: number;
  readonly bus: Pick<
    LiveTabBus<string>,
    'isConnected' | 'onUpdate' | 'onConnection' | 'onResync' | 'onIdTaken'
  >;
  /** A live document of the kind holding the given updates. */
  readonly load: (updates: readonly Uint8Array[]) => Y.Doc;
};

export type LiveTabFrame<Frame extends string> = {
  kind: Frame;
  tabId: string;
  update: string;
  /** What the change was made on, for a kind whose state stands on something its tab's row names. */
  on?: string;
};

/** What a read of the state beyond a state vector answers: the update, and the state's own vector. */
export type LiveTabStateSince = { update: Uint8Array; stateVector: Uint8Array };

export type LiveTabRoomDeps<Frame extends string> = {
  documentId: string;
  tabId: string;
  // Whether this session may change the writing; a viewer's document never sends.
  readonly canEdit: boolean;
  // What the state read stands on (a PDF's stored file): every frame names it, and the room refuses one made on
  // anything else. Absent for a kind whose state stands on nothing but itself.
  readonly on?: string;
  // One frame to the room; true once the room has stored it.
  sequence: (op: LiveTabFrame<Frame>) => Promise<boolean>;
  // One update by the door; resolves once the room has stored it.
  post: (update: Uint8Array) => Promise<void>;
  loadState: () => Promise<Uint8Array>;
  // The state was read before this binding could hear the room (the surface had work to do in between): what the
  // room relayed since is read at once.
  readonly stateReadEarlier?: boolean;
  loadSince: (stateVector: Uint8Array) => Promise<LiveTabStateSince>;
  // The room holds other changes under an id used here, so this document can never be the room's again: the surface
  // closes the binding and opens the tab anew, which brings back what was written here.
  reopen: () => void;
  // For a kind whose state stands on something: how it reads, in its own terms, what `live` holds beyond `room`,
  // the document of what the room is known to hold, so it can be made again on a state that stands on something
  // else. The reading is kept with the local copy.
  beyond?: (room: Y.Doc, live: Y.Doc) => unknown;
  copies: LiveTabCopyStore;
  saveDelayMs?: number;
};

export type LiveTabRoomBinding = {
  doc: Y.Doc;
  /** Stop listening; an edit the room has not confirmed is kept in the local copy first. */
  close: () => void;
  /** Settles once every local copy write and removal asked so far has. */
  settled: () => Promise<void>;
  /** What the save status reads (editing-surface.md "The title row"). */
  saveFacts: SaveFactsSource;
};

/** A binding to the room, which alone can refuse a change: it can be discarded. */
export type LiveTabOpenRoomBinding = LiveTabRoomBinding & {
  /**
   * Stop for good and keep nothing: the local copy is removed, with whatever the room has not confirmed. For a
   * surface whose change the room refused, which then binds the state again as the room holds it.
   */
  discard: () => Promise<void>;
  /** What this document holds beyond the room, as the kind reads it; null for a kind that declares no reading. */
  beyond: () => unknown;
  /** The reading of a local copy that was made on something else than this state stands on; null when none. */
  left: unknown;
};

const isEmpty = (update: Uint8Array) => update.byteLength <= EMPTY_UPDATE_BYTES;

// The state vector of a document that holds nothing: what the room holds beyond it is its whole state.
const NOTHING = Y.encodeStateVector(new Map());

// What a binding left to the next one of its tab, by its kind's tag and the tab: held here and not only in the local
// copy, so a browser that keeps no copy loses no word either.
const leftToNext = new Map<string, LiveTabCopy>();

/** What of a copy was written here; all of it where the copy does not say. */
const ownIn = ({ own, update }: LiveTabCopy): ReadonlyMap<number, number> =>
  own ? new Map(own) : changeEnds(update);

/** A copy as it can be merged into `state`: made again under fresh ids where the state holds others under its own. */
function mergeable(tag: string, copy: LiveTabCopy, state: Uint8Array): LiveTabCopy {
  const ends = changeEnds(state);
  if (!overlapsHeld(ends, copy.update)) return copy;
  if (readChanges(ends, copy.update, state, 'same').otherwise.size === 0) return copy;
  debugLog(`${tag} local-copy made-again`, { tabId: copy.tabId });
  const update = changesMadeAgain(state, copy.update, ownIn(copy));
  return { ...copy, update, own: [...changeEnds(update)] };
}

async function readCopy(
  tag: string,
  deps: Pick<LiveTabRoomDeps<string>, 'copies' | 'documentId' | 'tabId'>,
): Promise<LiveTabCopy | null> {
  try {
    return await deps.copies.read({ documentId: deps.documentId, tabId: deps.tabId });
  } catch (error: unknown) {
    debugLog(`${tag} local-copy-failed`, { tabId: deps.tabId, error: String(error) });
    return null;
  }
}

/** Read the state (and any local copy left behind), then bind it to the room. Rejects when the state cannot be read. */
export async function openLiveTabRoom<Frame extends string>(
  kind: LiveTabClientKind<Frame>,
  deps: LiveTabRoomDeps<Frame>,
): Promise<LiveTabOpenRoomBinding> {
  const { documentId, tabId } = deps;
  const { tag, bus } = kind;
  const key = { documentId, tabId };
  const saveDelay = deps.saveDelayMs ?? kind.localSaveMs;
  const on = deps.on === undefined ? {} : { on: deps.on };
  let doc: Y.Doc | null = null;
  const early: Uint8Array[] = [];
  // Whether the room may have relayed something this surface never heard: it read the state with the room closed,
  // or the room closed since. The next open catches up.
  let missed = !bus.isConnected() || deps.stateReadEarlier === true;
  let resyncAsked = false;
  // What the room is known to hold, for a kind that reads what lies beyond it: its updates as they are learnt, and
  // the document they make, built when first asked for and kept up after.
  const learnt: Uint8Array[] = [];
  let room: Y.Doc | null = null;
  const roomHolds = (update: Uint8Array) => {
    if (deps.beyond) learnt.push(update);
  };
  const roomDocument = (): Y.Doc => {
    room ??= kind.load([]);
    for (const update of learnt.splice(0)) Y.applyUpdate(room, update);
    return room;
  };
  const offUpdate = bus.onUpdate(tabId, (update, from) => {
    roomHolds(update);
    if (doc) applyRoomUpdate(doc, update, from);
    else early.push(update);
  });
  const offConnection = bus.onConnection((open) => {
    if (!open) missed = true;
    else if (missed && doc) {
      missed = false;
      void catchUp();
    }
  });
  const offResync = bus.onResync((which) => {
    if (which !== null && which !== tabId) return;
    if (doc) void catchUp();
    else resyncAsked = true;
  });
  const offIdTaken = bus.onIdTaken(tabId, (client) => {
    // One heard before this document is read is about a binding that is gone.
    if (doc) void makeAgain(client);
  });
  const stopListening = () => {
    offUpdate();
    offConnection();
    offResync();
    offIdTaken();
  };

  let state: Uint8Array;
  let left: LiveTabCopy | null;
  try {
    [state, left] = await Promise.all([deps.loadState(), readCopy(tag, deps)]);
  } catch (error) {
    stopListening();
    throw error;
  }

  roomHolds(state);
  const leftKey = `${tag} ${documentId} ${tabId}`;
  if (deps.canEdit) {
    left = leftToNext.get(leftKey) ?? left;
    leftToNext.delete(leftKey);
  }
  // A copy made on something else than this state stands on is never merged: its updates follow others this state
  // does not hold. A session that may send takes its reading and drops it; a viewer leaves it be.
  const onAnother =
    left !== null && left.on !== undefined && deps.on !== undefined && left.on !== deps.on;
  const leftBeyond = onAnother && deps.canEdit ? (left?.beyond ?? null) : null;
  if (onAnother) left = null;
  if (left) left = mergeable(tag, left, state);

  const live = kind.load([state]);
  doc = live;
  // What the room is known to hold: the local copy is what this browser has beyond it.
  let base = Y.encodeStateVectorFromUpdate(state);
  let ledger = CopyLedger.empty();
  let copyStored = left !== null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let chain: Promise<void> = Promise.resolve();
  let catching = false;
  let catchAgain = false;
  // Closed or discarded: nothing is sent or kept from here on, whatever answer arrives late.
  let stopped = false;
  // What was written here, by each client id it was written under: the first clock past it.
  const own = new Map<number, number>();
  // The room refused an id used here. Its state is read, then the surface opens the tab again; nothing is sent
  // meanwhile. `refusedOn`: that state, on which what was written here is made again.
  let idTaken = false;
  const sending = new Set<Promise<boolean>>();
  let refusedOn: Uint8Array | null = null;
  let refusedIds: ReadonlySet<number> = new Set();
  // Ids refused once that nothing was written under here.
  const refusedOthers = new Set<number>();
  // Failed: the door refused an update, or this browser could not keep its copy; both last until the room holds
  // everything here (or, for the copy, until a write succeeds).
  const facts = liveTabSaveFacts(tag, tabId, debugLog);
  let refused = false;
  let copyFailed = false;
  const syncFacts = () => {
    if (CopyLedger.isClean(ledger)) refused = copyFailed = false;
    facts.set({ pending: !CopyLedger.isClean(ledger), failed: refused || copyFailed });
  };

  for (const update of early.splice(0)) Y.applyUpdate(live, update, ROOM_ORIGIN);

  // Where what the room may lack of this document begins: at what the room holds, and for what was written here at
  // what it is known to hold just so. The rest is sent along, so the room can tell whether it does.
  const unsureFrom = (roomVector: Uint8Array): Uint8Array => {
    const known = Y.decodeStateVector(base);
    return Y.encodeStateVector(
      new Map(
        [...Y.decodeStateVector(roomVector)].map(([client, clock]) => [
          client,
          own.has(client) ? Math.min(clock, known.get(client) ?? 0) : clock,
        ]),
      ),
    );
  };
  const beyondRoom = (): Uint8Array => {
    if (!refusedOn) return Y.encodeStateAsUpdate(live, base);
    const from = unsureFrom(Y.encodeStateVectorFromUpdate(refusedOn));
    return changesMadeAgain(refusedOn, Y.encodeStateAsUpdate(live, from), own, {
      refused: refusedIds,
    });
  };

  const writeCopy = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (CopyLedger.isClean(ledger)) return;
    // Taken now: the document may be gone by the time the write runs.
    const update = beyondRoom();
    const beyond = deps.beyond ? { beyond: deps.beyond(roomDocument(), live) } : {};
    const written = refusedOn ? changeEnds(update) : own;
    const copy: LiveTabCopy = {
      ...key,
      update,
      own: [...written],
      savedAt: Date.now(),
      ...on,
      ...beyond,
    };
    if (refusedOn && stopped) leftToNext.set(leftKey, copy);
    chain = chain
      .then(() => deps.copies.write(copy))
      .then(() => {
        copyStored = true;
        copyFailed = false;
        syncFacts();
        debugLog(`${tag} local-copy saved`, { tabId, bytes: update.byteLength });
      })
      .catch((error: unknown) => {
        copyFailed = true;
        syncFacts();
        debugLog(`${tag} local-copy-failed`, { tabId, error: String(error) });
      });
  };
  const scheduleCopy = () => {
    if (timer === null) timer = setTimeout(writeCopy, saveDelay);
  };
  // The ledger changed: once clean, the room holds everything here, so the copy goes and the base moves up.
  const ledgerChanged = () => {
    syncFacts();
    if (!CopyLedger.isClean(ledger)) {
      scheduleCopy();
      return;
    }
    if (timer !== null) clearTimeout(timer);
    timer = null;
    base = Y.encodeStateVector(live);
    chain = chain
      .then(async () => {
        // Only a session that may send owns the copy: a viewer (the other pane of a split) never drops unsent edits.
        if (!copyStored || !deps.canEdit || !CopyLedger.isClean(ledger)) return;
        await deps.copies.remove(key);
        copyStored = false;
        debugLog(`${tag} local-copy cleared`, { tabId });
      })
      .catch((error: unknown) =>
        debugLog(`${tag} local-copy-failed`, { tabId, error: String(error) }),
      );
  };

  // One update to the room, as a frame when it fits one, else by the door; answers whether the room stored it. A
  // frame of an edit the open room did not confirm (no answer in time) is caught up at once; the door's refusal is
  // not retried until the next open, so a refused update never loops.
  const send = (update: Uint8Array, edit: boolean): Promise<boolean> => {
    const sent = sendNow(update, edit);
    sending.add(sent);
    void sent.finally(() => sending.delete(sent));
    return sent;
  };
  const sendNow = async (update: Uint8Array, edit: boolean): Promise<boolean> => {
    ledger = CopyLedger.sent(ledger);
    syncFacts();
    const encoded = base64OfBytes(update);
    let stored = false;
    const framed = encoded.length <= kind.frameChars;
    try {
      if (framed) stored = await deps.sequence({ kind: kind.frame, tabId, update: encoded, ...on });
      else {
        await deps.post(update);
        stored = true;
        debugLog(`${tag} sent-by-door`, { tabId, bytes: update.byteLength });
      }
    } catch (error: unknown) {
      if (error instanceof ApiError && error.code === LIVE_TAB_ID_TAKEN) void makeAgain(null);
      else refused = true;
      debugLog(`${tag} sent-by-door refused`, { tabId, error: String(error) });
    }
    if (stored) {
      roomHolds(update);
      noteWritesTaken();
    }
    ledger = CopyLedger.settled(ledger, stored);
    ledgerChanged();
    if (!stored && framed && edit && bus.isConnected()) void catchUp();
    return stored;
  };

  // `client`: the id refused; null for one of this document's own, refused by the door.
  async function makeAgain(client: number | null): Promise<void> {
    if (stopped || idTaken) return;
    idTaken = true;
    try {
      // What is on its way under another id may still be taken, and is never made twice.
      await Promise.allSettled([...sending]);
      const room = await deps.loadSince(NOTHING);
      if (stopped) return;
      // An id nobody wrote under here: refused for what this document holds of it beyond the room, which is left out;
      // or told of a binding that is gone, which is nothing to this one. Refused a second time, it is opened anew.
      const isOurs = client === null || own.has(client) || refusedOthers.has(client);
      if (client !== null) refusedOthers.add(client);
      if (!isOurs && Y.getState(live.store, client) <= (changeEnds(room.update).get(client) ?? 0)) {
        idTaken = false;
        void catchUp();
        return;
      }
      refusedOn = room.update;
      // The door names none: any id written under here may be the one.
      refusedIds = new Set(client === null ? own.keys() : [client]);
      debugLog(`${tag} change-made-again`, { tabId, ids: own.size });
      deps.reopen();
    } catch (error: unknown) {
      // Asked again by the next refusal: what is written here stays unsent until then.
      idTaken = false;
      debugLog(`${tag} change-made-again failed`, { tabId, error: String(error) });
    }
  }

  async function catchUp(): Promise<void> {
    if (stopped || idTaken) return;
    if (catching) {
      catchAgain = true;
      return;
    }
    catching = true;
    const generation = ledger.generation;
    try {
      const since = await deps.loadSince(Y.encodeStateVector(live));
      if (stopped) return;
      Y.applyUpdate(live, since.update, ROOM_ORIGIN);
      roomHolds(since.update);
      const missing = Y.encodeStateAsUpdate(live, unsureFrom(since.stateVector));
      const stored = !deps.canEdit || isEmpty(missing) || (await send(missing, false));
      if (stored) {
        ledger = CopyLedger.caughtUp(ledger, generation);
        ledgerChanged();
      }
      debugLog(`${tag} caught-up`, {
        tabId,
        read: since.update.byteLength,
        sent: deps.canEdit && !isEmpty(missing) ? missing.byteLength : 0,
      });
    } catch (error: unknown) {
      debugLog(`${tag} catch-up failed`, { tabId, error: String(error) });
    } finally {
      catching = false;
      if (catchAgain) {
        catchAgain = false;
        void catchUp();
      }
    }
  }

  const onLocal = (update: Uint8Array, origin: unknown) => {
    if (origin === ROOM_ORIGIN || origin === COPY_ORIGIN || !deps.canEdit) return;
    if (bus.isConnected() && !idTaken) void send(update, true);
    else {
      ledger = CopyLedger.held(ledger);
      ledgerChanged();
    }
    scheduleCopy();
  };
  live.on('update', onLocal);
  const noteOwn = (transaction: Y.Transaction) => {
    const end = transaction.afterState.get(live.clientID);
    if (transaction.local && end !== undefined) own.set(live.clientID, end);
  };
  live.on('afterTransaction', noteOwn);

  if (onAnother && deps.canEdit) {
    debugLog(`${tag} local-copy on-another`, { tabId });
    chain = chain
      .then(async () => {
        await deps.copies.remove(key);
        copyStored = false;
      })
      .catch((error: unknown) =>
        debugLog(`${tag} local-copy-failed`, { tabId, error: String(error) }),
      );
  }

  // A copy left behind (a closed tab, a crash) merges now; what the room lacks of it goes with the catch-up.
  if (left) {
    Y.applyUpdate(live, left.update, COPY_ORIGIN);
    for (const [client, end] of ownIn(left)) own.set(client, end);
    const missing = Y.diffUpdate(left.update, base);
    debugLog(`${tag} merge-offline`, { tabId, bytes: left.update.byteLength });
    if (isEmpty(missing)) ledgerChanged();
    else if (deps.canEdit) {
      ledger = CopyLedger.held(ledger);
      missed = true;
    }
  }

  if ((missed || resyncAsked) && bus.isConnected()) {
    missed = false;
    void catchUp();
  }

  // Leaving the page with an edit the room has not confirmed: kept now, not after the delay.
  const onHide = () => {
    if (document.visibilityState === 'hidden') writeCopy();
  };
  window.addEventListener('pagehide', writeCopy);
  document.addEventListener('visibilitychange', onHide);

  const stop = () => {
    stopped = true;
    stopListening();
    live.off('update', onLocal);
    live.off('afterTransaction', noteOwn);
    window.removeEventListener('pagehide', writeCopy);
    document.removeEventListener('visibilitychange', onHide);
  };
  return {
    doc: live,
    close: () => {
      if (stopped) return;
      stop();
      writeCopy();
    },
    discard: () => {
      stop();
      if (timer !== null) clearTimeout(timer);
      timer = null;
      chain = chain
        .then(async () => {
          await deps.copies.remove(key);
          copyStored = false;
          debugLog(`${tag} local-copy discarded`, { tabId });
        })
        .catch((error: unknown) =>
          debugLog(`${tag} local-copy-failed`, { tabId, error: String(error) }),
        );
      return chain;
    },
    settled: () => chain,
    saveFacts: { get: facts.get, subscribe: facts.subscribe },
    beyond: () => (deps.beyond ? deps.beyond(roomDocument(), live) : null),
    left: leftBeyond,
  };
}

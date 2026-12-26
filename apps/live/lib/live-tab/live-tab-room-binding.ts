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
// - a binding closed or discarded never sends again, whatever answer arrives late; a discarded one keeps no local
//   copy;
// - once the room refuses a change, or the client id it is under, nothing more is sent from here: its kind opens the
//   state again with this binding's `past`, which settles every change made since ("A change the room refuses",
//   "Whose id a change is under", live-tab-settling.ts);
// - changes a locked tab keeps out wait here for the unlock, for a kind that says so, and are no refusal: they go out
//   with the next catch-up the room takes (locked-tabs.md "Somebody who is typing");
// - a change handed over stays its maker's: once that account has left the browser it waits in their copy, and is never
//   sent for whoever is here next (docs/specs/014-identity/what-a-browser-keeps.md "Unsent work");
// - for a kind that reads what lies beyond the room, what the room is known to hold is kept, that reading is kept
//   with the local copy, and a copy made on something else than the state stands on is handed over, never merged.
import * as Y from 'yjs';
import { isHeldOtherwise } from '@livedoc/live-updates';
import { LIVE_TAB_ID_TAKEN } from '@livedoc/api-schema';
import { base64OfBytes } from '@livedoc/office-packages';
import type { RoomAnswer } from '@/lib/api/room';
import { browserAccount } from '@/lib/browser-account';
import { debugLog } from '@/lib/debug-log';
import { noteWritesTaken } from '@/lib/writes-paused';
import { CopyLedger } from './copy-ledger';
import { copyMadeAgain, stepsOfCopy } from './copy-made-again';
import type { LiveTabCopy } from './live-tab-copies';
import { answerByTheDoor } from './live-tab-door';
import type {
  LiveTabClientKind,
  LiveTabOpenRoomBinding,
  LiveTabRoomDeps,
  LiveTabStop,
} from './live-tab-room-types';
import { liveTabSaveFacts } from './live-tab-save-status';
import { settlePast, type DroppedChanges } from './live-tab-settling';
import { clientOfBytes, UnconfirmedSteps, type UnconfirmedStep } from './unconfirmed-steps';

export type * from './live-tab-room-types';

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
const NOTHING_CHANGED = Uint8Array.of(0, 0);
// Base64 writes every three bytes as four characters.
const BASE64_GROUP_CHARS = 4;

const isEmpty = (update: Uint8Array) => update.byteLength <= EMPTY_UPDATE_BYTES;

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
  const { past } = deps;
  const maker = past ? past.maker : browserAccount();
  const copies = past?.copies ?? deps.copies;
  // The surface these changes were made on may be gone by now, and the room connection somebody else's.
  const hasMakerLeft = () => past !== undefined && maker !== null && browserAccount() !== maker;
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
  const stopListening = () => {
    offUpdate();
    offConnection();
    offResync();
  };

  let state: Uint8Array;
  let left: LiveTabCopy | null;
  try {
    // What the room took before it refused is in the state, once it has answered it. The copy is the past's own.
    await past?.answered;
    [state, left] = await Promise.all([deps.loadState(), past ? null : readCopy(tag, deps)]);
    if (past && deps.stateReadEarlier) {
      const since = await deps.loadSince(Y.encodeStateVectorFromUpdate(state));
      state = Y.mergeUpdates([state, since.update]);
    }
  } catch (error) {
    stopListening();
    throw error;
  }

  roomHolds(state);
  // A copy made on something else than this state stands on is never merged: its updates follow others this state
  // does not hold. A session that may send takes its reading and drops it; a viewer leaves it be.
  const onAnother =
    left !== null && left.on !== undefined && deps.on !== undefined && left.on !== deps.on;
  const leftBeyond = onAnother && deps.canEdit ? (left?.beyond ?? null) : null;
  if (onAnother) left = null;
  if (left) left = copyMadeAgain(kind, left, state);

  const live = kind.load([state]);
  doc = live;
  // What the room is known to hold: the local copy is what this browser has beyond it.
  let base = Y.encodeStateVectorFromUpdate(state);
  let ledger = CopyLedger.empty();
  // The changes made here that the room has not confirmed, one by one, for the binding after a refusal.
  const steps = new UnconfirmedSteps();
  let copyStored = left !== null || past !== undefined;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let chain: Promise<void> = Promise.resolve();
  let catching = false;
  let catchAgain = false;
  // Closed or discarded: nothing is sent or kept from here on, whatever answer arrives late.
  let stopped = false;
  // The sends the room has not answered, in the order they went out; and the change it refused, with its place in it.
  const unanswered = new Map<number, Promise<unknown>>();
  let sends = 0;
  let over: { readonly why: LiveTabStop; readonly at: number } | null = null;
  // The ids the room refused; null among them for one it did not name, which may be any this page wrote under.
  const idsTaken = new Set<number | null>();
  const refusedListeners = new Set<(why: LiveTabStop) => void>();
  // The tab's lock kept out the last changes offered, and they wait here.
  let waitsForUnlock = false;
  const waitListeners = new Set<() => void>();
  let dropped = left?.dropped ?? null;
  const droppedListeners = new Set<() => void>();
  // Failed: the door did not take an update, or this browser could not keep its copy; both last until the room holds
  // everything here (or, for the copy, until a write succeeds).
  const facts = liveTabSaveFacts(tag, tabId, debugLog);
  let doorFailed = false;
  let copyFailed = false;
  const syncFacts = () => {
    if (CopyLedger.isClean(ledger)) doorFailed = copyFailed = waitsForUnlock = false;
    facts.set({ pending: !CopyLedger.isClean(ledger), failed: doorFailed || copyFailed });
  };

  for (const update of early.splice(0)) Y.applyUpdate(live, update, ROOM_ORIGIN);

  const writeCopy = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (CopyLedger.isClean(ledger)) return;
    // Taken now: the document may be gone by the time the write runs.
    const update = Y.encodeStateAsUpdate(live, base);
    const beyond = deps.beyond ? { beyond: deps.beyond(roomDocument(), live) } : {};
    const apart = {
      steps: steps.all().map((step) => step.update),
      ...(dropped ? { dropped } : {}),
    };
    chain = chain
      .then(() => copies.write({ ...key, update, savedAt: Date.now(), ...on, ...beyond, ...apart }))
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
  // The room holds everything made here: only what its author has not put away stays in the copy.
  const letCopyGo = async () => {
    if (dropped)
      await copies.write({
        ...key,
        update: NOTHING_CHANGED,
        savedAt: Date.now(),
        ...on,
        dropped,
      });
    else await copies.remove(key);
    copyStored = dropped !== null;
    debugLog(`${tag} local-copy cleared`, { tabId, dropped: dropped !== null });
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
        await letCopyGo();
      })
      .catch((error: unknown) =>
        debugLog(`${tag} local-copy-failed`, { tabId, error: String(error) }),
      );
  };

  // One update to the room, as a frame when it fits one, else by the door, and what the room makes of it.
  const fitsFrame = (update: Uint8Array) =>
    Math.ceil(update.byteLength / 3) * BASE64_GROUP_CHARS <= kind.frameChars;
  const offer = async (update: Uint8Array): Promise<RoomAnswer> => {
    if (hasMakerLeft()) {
      debugLog(`${tag} change-kept why=account-left`, { tabId });
      return 'unanswered';
    }
    let answer: RoomAnswer;
    if (fitsFrame(update))
      answer = await deps.offer({
        kind: kind.frame,
        tabId,
        update: base64OfBytes(update),
        ...on,
      });
    else
      try {
        await deps.post(update);
        answer = 'taken';
        debugLog(`${tag} sent-by-door`, { tabId, bytes: update.byteLength });
      } catch (error: unknown) {
        answer = answerByTheDoor(error);
        doorFailed = answer === 'unanswered';
        debugLog(`${tag} sent-by-door refused`, { tabId, error: String(error) });
      }
    if (answer === 'taken') {
      roomHolds(update);
      noteWritesTaken();
    }
    waitsForUnlock =
      kind.waitsForUnlock === true &&
      typeof answer === 'object' &&
      'refused' in answer &&
      answer.refused === 'tab_locked';
    if (!waitsForUnlock) return answer;
    debugLog(`${tag} change-waits`, { tabId, for: 'unlock' });
    for (const listener of [...waitListeners]) listener();
    return 'unanswered';
  };

  // The room refused a change, or its id: nothing goes out from here any more, for nothing after it can be read there.
  const refuse = (
    answer: Exclude<RoomAnswer, string>,
    covers: readonly UnconfirmedStep[],
    at: number,
  ) => {
    if ('idTaken' in answer) idsTaken.add(answer.idTaken);
    else if (covers.length === 1) covers[0]!.refused = answer.refused;
    if (over || stopped) return;
    const why = 'idTaken' in answer ? LIVE_TAB_ID_TAKEN : answer.refused;
    over = { why, at };
    debugLog(`${tag} change-refused`, { tabId, refusal: why, changes: covers.length });
    for (const listener of [...refusedListeners]) listener(why);
  };

  // One update of the changes it covers; answers whether the room stored it. A frame of an edit the open room did not
  // confirm (no answer in time) is caught up at once; the door's failure is not retried until the next open.
  const send = async (
    update: Uint8Array,
    covers: readonly UnconfirmedStep[],
    edit: boolean,
  ): Promise<boolean> => {
    ledger = CopyLedger.sent(ledger);
    syncFacts();
    const at = (sends += 1);
    const asked = offer(update);
    unanswered.set(at, asked);
    const answer = await asked;
    unanswered.delete(at);
    // What followed a refused change is not in the room, though it may be stored there.
    const stored = answer === 'taken' && (over === null || at < over.at);
    if (stored) steps.confirmed(covers);
    if (typeof answer === 'object') refuse(answer, covers, at);
    ledger = CopyLedger.settled(ledger, stored);
    ledgerChanged();
    const isUnheard = answer === 'unanswered' && !waitsForUnlock;
    if (isUnheard && fitsFrame(update) && edit && bus.isConnected()) void catchUp();
    return stored;
  };

  async function catchUp(): Promise<void> {
    if (stopped || over) return;
    if (catching) {
      catchAgain = true;
      return;
    }
    catching = true;
    const generation = ledger.generation;
    try {
      const since = await deps.loadSince(Y.encodeStateVector(live));
      if (stopped || over) return;
      Y.applyUpdate(live, since.update, ROOM_ORIGIN);
      roomHolds(since.update);
      // What was never confirmed goes along though the room's clocks are past it, so it can tell whether it holds just
      // that ("Whose id a change is under").
      const covers = steps.all();
      const missing = Y.mergeUpdates([
        Y.encodeStateAsUpdate(live, since.stateVector),
        ...covers.map((step) => step.update),
      ]);
      const stored = !deps.canEdit || isEmpty(missing) || (await send(missing, covers, false));
      if (stored) {
        steps.confirmed(covers);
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
    const step = steps.add(update);
    if (bus.isConnected() && !over) void send(update, [step], true);
    else {
      ledger = CopyLedger.held(ledger);
      ledgerChanged();
    }
    scheduleCopy();
  };
  // What the past left is settled before anything is made here: by the time its surface has this document, it holds
  // all that its author wrote and the room took.
  if (past) {
    const gone = await settlePast({
      past,
      live,
      state,
      offer: (update) =>
        deps.canEdit && bus.isConnected() ? offer(update) : Promise.resolve('unanswered'),
      taken: (update) => {
        Y.applyUpdate(live, update, COPY_ORIGIN);
        base = Y.encodeStateVector(live);
      },
      held: (update) => {
        Y.applyUpdate(live, update, COPY_ORIGIN);
        steps.add(update);
        ledger = CopyLedger.held(ledger);
        missed = true;
      },
      ...(kind.carriedValue ? { carriedValue: kind.carriedValue } : {}),
      ...(kind.lostWords ? { lostWords: kind.lostWords } : {}),
    });
    if (gone)
      debugLog(`${tag} change-dropped`, {
        tabId,
        name: gone.refusal,
        words: gone.words.length,
      });
    // Kept for its author only where the kind has words to give back.
    dropped = kind.lostWords ? gone : null;
    chain = past.end();
    ledgerChanged();
  }
  live.on('update', onLocal);

  if (onAnother && deps.canEdit) {
    debugLog(`${tag} local-copy on-another`, { tabId });
    chain = chain
      .then(async () => {
        await copies.remove(key);
        copyStored = false;
      })
      .catch((error: unknown) =>
        debugLog(`${tag} local-copy-failed`, { tabId, error: String(error) }),
      );
  }

  // A copy left behind (a closed tab, a crash) merges now; what the state does not show it to hold goes with the catch-up.
  if (left && !isEmpty(left.update)) {
    const made = stepsOfCopy(left);
    const copyClient = clientOfBytes(made);
    const isHeld =
      isEmpty(Y.diffUpdate(left.update, base)) && !isHeldOtherwise(state, made, 'otherwise');
    if (deps.canEdit && !isHeld) for (const update of made) steps.add(update, copyClient);
    Y.applyUpdate(live, left.update, COPY_ORIGIN);
    debugLog(`${tag} merge-offline`, { tabId, bytes: left.update.byteLength });
    if (isHeld) ledgerChanged();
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

  const setDropped = (next: DroppedChanges | null) => {
    dropped = next;
    for (const listener of [...droppedListeners]) listener();
  };
  const stop = () => {
    stopped = true;
    stopListening();
    live.off('update', onLocal);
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
          await copies.remove(key);
          copyStored = false;
          debugLog(`${tag} local-copy discarded`, { tabId });
        })
        .catch((error: unknown) =>
          debugLog(`${tag} local-copy-failed`, { tabId, error: String(error) }),
        );
      return chain;
    },
    onRefused: (listener) => {
      refusedListeners.add(listener);
      // Refused before anyone listened, while its surface was still being made.
      const already = over;
      if (already) queueMicrotask(() => refusedListeners.has(listener) && listener(already.why));
      return () => refusedListeners.delete(listener);
    },
    onWaitsForUnlock: (listener) => {
      waitListeners.add(listener);
      if (waitsForUnlock)
        queueMicrotask(() => waitListeners.has(listener) && waitsForUnlock && listener());
      return () => waitListeners.delete(listener);
    },
    past: () => ({
      maker,
      copies,
      doc: live,
      answered: Promise.all(
        [...unanswered].filter(([at]) => over !== null && at < over.at).map(([, asked]) => asked),
      ),
      isIdTaken: (client) => idsTaken.has(client) || idsTaken.has(null),
      take: () => steps.take(),
      dropped,
      end: () => {
        stop();
        if (timer !== null) clearTimeout(timer);
        timer = null;
        return chain;
      },
    }),
    dropped: {
      get: () => dropped,
      subscribe: (listener) => {
        droppedListeners.add(listener);
        return () => droppedListeners.delete(listener);
      },
      putAway: () => {
        setDropped(null);
        copyStored = true;
        ledgerChanged();
      },
    },
    settled: () => chain,
    saveFacts: { get: facts.get, subscribe: facts.subscribe },
    beyond: () => (deps.beyond ? deps.beyond(roomDocument(), live) : null),
    left: leftBeyond,
  };
}

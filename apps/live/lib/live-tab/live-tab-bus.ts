// Where a live tab kind's updates from the room meet its surface (docs/specs/006-document/
// kinds-outside-the-canvas.md "Live state"; docs/specs/034-text-documents/live-editing-and-storage.md "The live
// model", "Sending", "Reconnecting"): the room connection delivers every op of the kind to its bus, says when the room
// opens and closes, and asks for a catch-up when it cannot replay what a surface missed. The surface of that tab, when
// one is open, takes each. A surface opened later loads the stored state, which holds every update the room relayed,
// so nothing that arrives with no surface open is lost.
// The subpath: every editor loads the buses, and none of a model's code may come with them.
import { bytesOfBase64 } from '@livedoc/office-packages';
import { debugLog } from '@/lib/debug-log';
import { areWritesHeld, subscribeWritesPaused } from '@/lib/writes-paused';

// `from`: the presence id of whoever sent it, where the room said.
type UpdateListener = (update: Uint8Array, from?: string) => void;
// `tabId`: the one tab to catch up (its `stale` op), or null for every tab (the room's re-hydrate).
type ResyncListener = (tabId: string | null) => void;
type ConnectionListener = (connected: boolean) => void;

/** What a live tab kind's op from the room carries: an update, or that the tab's state must be read again. */
export type LiveTabDelivery =
  { tabId: string; update: string; from?: string } | { tabId: string; stale: true };

const connections = new Set<ConnectionListener>();
const rehydrates = new Set<() => void>();
// The room takes this editor's changes: it is open, and the server has not paused them
// (docs/specs/016-platform/written-rows.md "In a room").
let open = false;
let connected = false;

const tellConnection = (now: boolean): void => {
  connected = now;
  for (const listener of connections) listener(now);
};

// Paused, a surface holds what is typed as it does while the room is closed, and catches up once it is over.
subscribeWritesPaused(() => {
  const now = open && !areWritesHeld();
  if (now !== connected) tellConnection(now);
});

/** The room as every live tab kind hears it: one connection, and one re-hydrate. */
export const LiveTabRoom = {
  /** Whether the room takes changes now: a surface sends only then. */
  isConnected: (): boolean => connected,
  /** Listen for the room opening and closing. */
  onConnection: (listener: ConnectionListener): (() => void) => {
    connections.add(listener);
    return () => connections.delete(listener);
  },
  connected: (): void => {
    open = true;
    if (!areWritesHeld()) tellConnection(true);
  },
  disconnected: (): void => {
    open = false;
    if (connected) tellConnection(false);
  },
  /** The room could not replay what this editor missed: every kind's open surfaces catch up. */
  resyncAll: (): void => {
    for (const rehydrate of rehydrates) rehydrate();
  },
} as const;

export type LiveTabBus<Limit extends string> = {
  /** Listen for a tab's updates from the room; answers the unsubscribe. */
  onUpdate: (tabId: string, listener: UpdateListener) => () => void;
  /** One op of the kind from the room. */
  deliver: (op: LiveTabDelivery) => void;
  /** Listen for a catch-up: the room could not replay what this editor missed, or a tab's state went stale. */
  onResync: (listener: ResyncListener) => () => void;
  resync: (tabId: string | null) => void;
  /** Listen for the room refusing one of this editor's changes to a tab. */
  onRefused: (tabId: string, listener: (limit: Limit) => void) => () => void;
  refused: (tabId: string, limit: Limit) => void;
  /** Listen for the room refusing one of them for the client id it is under: it is made again under a fresh one. */
  onIdTaken: (tabId: string, listener: (client: number) => void) => () => void;
  idTaken: (tabId: string, client: number) => void;
} & Pick<typeof LiveTabRoom, 'isConnected' | 'onConnection' | 'connected' | 'disconnected'>;

/** A kind's bus, logging under the kind's tag. `Limit`: the limits its room names when it refuses a change. */
export function liveTabBus<Limit extends string>(tag: string): LiveTabBus<Limit> {
  const updates = new Map<string, Set<UpdateListener>>();
  const resyncs = new Set<ResyncListener>();
  const refusals = new Map<string, Set<(limit: Limit) => void>>();
  const idsTaken = new Map<string, Set<(client: number) => void>>();
  const resync = (tabId: string | null) => {
    for (const listener of resyncs) listener(tabId);
  };
  rehydrates.add(() => resync(null));
  return {
    isConnected: LiveTabRoom.isConnected,
    onConnection: LiveTabRoom.onConnection,
    connected: LiveTabRoom.connected,
    disconnected: LiveTabRoom.disconnected,
    onUpdate(tabId, listener) {
      const set = updates.get(tabId) ?? new Set();
      set.add(listener);
      updates.set(tabId, set);
      return () => {
        set.delete(listener);
        if (set.size === 0) updates.delete(tabId);
      };
    },
    deliver(op) {
      if ('stale' in op) {
        debugLog(`${tag} stale`, { tabId: op.tabId });
        resync(op.tabId);
        return;
      }
      const update = bytesOfBase64(op.update);
      if (!update) {
        debugLog(`${tag} update dropped: not base64`);
        return;
      }
      for (const listener of updates.get(op.tabId) ?? []) listener(update, op.from);
    },
    onResync(listener) {
      resyncs.add(listener);
      return () => resyncs.delete(listener);
    },
    resync,
    onRefused(tabId, listener) {
      const set = refusals.get(tabId) ?? new Set();
      set.add(listener);
      refusals.set(tabId, set);
      return () => {
        set.delete(listener);
        if (set.size === 0) refusals.delete(tabId);
      };
    },
    refused(tabId, limit) {
      debugLog(`${tag} edit-refused`, { tabId, limit });
      for (const listener of refusals.get(tabId) ?? []) listener(limit);
    },
    onIdTaken(tabId, listener) {
      const set = idsTaken.get(tabId) ?? new Set();
      set.add(listener);
      idsTaken.set(tabId, set);
      return () => {
        set.delete(listener);
        if (set.size === 0) idsTaken.delete(tabId);
      };
    },
    idTaken(tabId, client) {
      debugLog(`${tag} change-id-taken`, { tabId, client });
      for (const listener of [...(idsTaken.get(tabId) ?? [])]) listener(client);
    },
  };
}

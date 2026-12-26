// What a live tab kind declares to its binding to the room, what its surface hands it, and what it gets back
// (docs/specs/006-document/kinds-outside-the-canvas.md "Live state"; live-tab-room-binding.ts is the binding).
import type * as Y from 'yjs';
import type { LIVE_TAB_ID_TAKEN, LiveTabRefusal } from '@livedoc/api-schema';
import type { CarriedValue, ClockRange } from '@livedoc/live-updates';
import type { RoomAnswer } from '@/lib/api/room';
import type { LiveTabBus } from './live-tab-bus';
import type { LiveTabCopyStore } from './live-tab-copies';
import type { SaveFactsSource } from './live-tab-save-status';
import type { DroppedChanges, LiveTabPast } from './live-tab-settling';

/** Why a binding can send nothing more: a change of it was refused, or the client id it writes under. */
export type LiveTabStop = LiveTabRefusal | typeof LIVE_TAB_ID_TAKEN;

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
  readonly bus: Pick<LiveTabBus, 'isConnected' | 'onUpdate' | 'onConnection' | 'onResync'>;
  /** A live document of the kind holding the given updates. */
  readonly load: (updates: readonly Uint8Array[]) => Y.Doc;
  /** A value of the kind that points into the state, pointing at a change carried past a refused one. */
  readonly carriedValue?: CarriedValue;
  /** The words that went with changes the room refused, for their author to copy. */
  readonly lostWords?: (live: Y.Doc, lost: readonly ClockRange[]) => string[];
  /**
   * Whether changes a locked tab kept out wait here for its unlock (docs/specs/006-document/locked-tabs.md "Somebody who
   * is typing"); else they are dropped, as any the room refused.
   */
  readonly waitsForUnlock?: boolean;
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
  // One frame to the room, and what the room makes of it: taken once it has stored it.
  offer: (op: LiveTabFrame<Frame>) => Promise<RoomAnswer>;
  // The binding this one takes over from, one of whose changes the room refused.
  readonly past?: LiveTabPast;
  // One update by the door; resolves once the room has stored it.
  post: (update: Uint8Array) => Promise<void>;
  loadState: () => Promise<Uint8Array>;
  // The state was read before this binding could hear the room (the surface had work to do in between): what the
  // room relayed since is read at once.
  readonly stateReadEarlier?: boolean;
  loadSince: (stateVector: Uint8Array) => Promise<LiveTabStateSince>;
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
   * Stop for good and keep nothing: the local copy is removed, with whatever the room has not confirmed.
   */
  discard: () => Promise<void>;
  /** Told once, when the room refuses a change made here, or its id: nothing is sent from then on, and `past` hands
   * it over. */
  onRefused: (listener: (why: LiveTabStop) => void) => () => void;
  /** Told each time the tab's lock kept out changes that wait here, and at once while some do. */
  onWaitsForUnlock: (listener: () => void) => () => void;
  /** For the binding opened next on the state as the room holds it, which settles every change made here. */
  past: () => LiveTabPast;
  /** What the room refused and is no longer here, until its author puts it away. */
  dropped: DroppedSource;
  /** What this document holds beyond the room, as the kind reads it; null for a kind that declares no reading. */
  beyond: () => unknown;
  /** The reading of a local copy that was made on something else than this state stands on; null when none. */
  left: unknown;
};

/** What was dropped, watched by the surface that says so. */
export type DroppedSource = {
  get: () => DroppedChanges | null;
  subscribe: (listener: () => void) => () => void;
  /** Its author has read it, and copied what they wanted of it. */
  putAway: () => void;
};

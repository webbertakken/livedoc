// A text document tab's live state and undo, held for the visit to its document
// (docs/specs/034-text-documents/live-editing-and-storage.md "Kept across tab switches"): the surface unmounts when
// another tab shows, the binding to the room and the body's undo manager stay, and the surface mounting again takes
// them at once. Light on purpose (no Yjs here): the document page ends the visit through it. A state whose change the
// room refused is opened again from the room's, in the same hold ("Refused edits").
import { TEXT_DOCUMENT_HELD_TABS } from '@livedoc/text-documents';
import { debugLog } from '@/lib/debug-log';

/** What is held: anything that closes, over a document that is destroyed after it. */
export type HeldBinding = {
  close: () => void;
  doc: { destroy: () => void };
  /** Told once, when the room refuses a change made in it; none for a state in This Browser. */
  onRefused?: (listener: () => void) => () => void;
};

/** An undo manager, as the store sees it. */
type Destroyable = { destroy: () => void };

// How long after a failed reading of the state it is read again. Safe range: 2 to 30 s.
const RENEW_AGAIN_MS = 5_000;
// A page whose every new state is refused in its turn, whatever its author does, is not to ask without end: after this
// many renewals within a minute each waits twice as long as the last, half a minute at most. Safe range: 2 to 10.
const RENEWALS_AT_ONCE = 3;
const RENEWALS_WINDOW_MS = 60_000;
const RENEWAL_WAIT_MS = 1_000;
const RENEWAL_WAIT_MAX_MS = 30_000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export type ReleaseReason = 'visit-ended' | 'tab-deleted' | 'reopened' | 'over-cap' | 'failed';

/** One surface's hold on a tab's state; `release` when the surface unmounts. */
export type HeldTextDocument<B extends HeldBinding> = {
  readonly binding: Promise<B>;
  /** The document tab last shown in it, or null. */
  readonly shownTab: string | null;
  showTab: (tab: string) => void;
  /**
   * The body's undo manager: the same for the same body, made afresh (the last destroyed) for another; null once the
   * held state is let go, when the editor makes its own.
   */
  undoFor: <U extends Destroyable>(body: object, make: () => U) => U | null;
  release: () => void;
  /** Lets go of the held state now, so the next hold opens it again. */
  drop: (why: ReleaseReason) => void;
};

type Entry = {
  documentId: string;
  tabId: string;
  fingerprint: string;
  link: { current: unknown };
  binding: Promise<HeldBinding>;
  /** Opens the state again, settling what was made in the refused one, and shows it. */
  renew: (refused: HeldBinding) => Promise<HeldBinding>;
  shown: () => void;
  /** When it was opened again, of late. */
  renewals: number[];
  /** The binding once it has landed, so letting go closes it at once. */
  landed: HeldBinding | null;
  users: number;
  hiddenSince: number;
  shownTab: string | null;
  undo: { body: object; manager: Destroyable } | null;
  released: boolean;
};

const held = new Map<string, Entry>();
const keyOf = (documentId: string, tabId: string) => `${documentId}\u0000${tabId}`;
let clock = 0;

function release(entry: Entry, why: ReleaseReason): void {
  if (entry.released) return;
  entry.released = true;
  const key = keyOf(entry.documentId, entry.tabId);
  if (held.get(key) === entry) held.delete(key);
  entry.undo?.manager.destroy();
  entry.undo = null;
  debugLog('[text-document] released', { tabId: entry.tabId, why });
  if (entry.landed) close(entry.landed);
  // Still opening: closed once it lands.
  else if (why !== 'failed') entry.binding.then(close, () => {});
}

/** The binding is the entry's: from here on, one the room refuses a change of is opened again. */
function land(entry: Entry, binding: HeldBinding): void {
  entry.landed = binding;
  binding.onRefused?.(() => void renew(entry, binding));
}

// Its author goes on in the refused state meanwhile, however long the room is away; what they write is settled last.
async function renew(entry: Entry, refused: HeldBinding): Promise<void> {
  entry.renewals = [
    ...entry.renewals.filter((at) => at > Date.now() - RENEWALS_WINDOW_MS),
    Date.now(),
  ];
  const over = entry.renewals.length - RENEWALS_AT_ONCE;
  if (over > 0) {
    const ms = Math.min(RENEWAL_WAIT_MAX_MS, RENEWAL_WAIT_MS * 2 ** (over - 1));
    debugLog('[text-document] renewal waits', { tabId: entry.tabId, ms });
    await wait(ms);
  }
  while (!entry.released) {
    let next: HeldBinding;
    try {
      next = await entry.renew(refused);
    } catch (error) {
      debugLog('[text-document] renew failed', { tabId: entry.tabId, error: String(error) });
      await wait(RENEW_AGAIN_MS);
      continue;
    }
    if (entry.released) return close(next);
    // Undo and redo would bring the refused change back: they start afresh with the state.
    entry.undo?.manager.destroy();
    entry.undo = null;
    entry.binding = Promise.resolve(next);
    land(entry, next);
    debugLog('[text-document] renewed', { tabId: entry.tabId, isShown: entry.users > 0 });
    if (entry.users > 0) entry.shown();
    return refused.doc.destroy();
  }
}

function close(binding: HeldBinding): void {
  binding.close();
  binding.doc.destroy();
}

// Past the cap, the tabs hidden longest go first; a tab a surface shows is never let go.
function trim(): void {
  const hidden = [...held.values()]
    .filter((entry) => entry.users === 0)
    .sort((a, b) => a.hiddenSince - b.hiddenSince);
  let over = held.size - TEXT_DOCUMENT_HELD_TABS;
  for (const entry of hidden) {
    if (over <= 0) return;
    release(entry, 'over-cap');
    over -= 1;
  }
}

/**
 * Hold a tab's state: the one held when its fingerprint (reader, share code, room or This Browser) is the same, else
 * opened. `open` receives the link the state reaches its surface through; it points at the surface holding it now;
 * and, to open it again, the binding the room refused a change of. `renewed`: the state was opened again, and the
 * surface showing it holds it anew, at once.
 */
export function holdTextDocument<B extends HeldBinding, L>(input: {
  documentId: string;
  tabId: string;
  fingerprint: string;
  link: L;
  open: (link: { readonly current: L }, refused: B | null) => Promise<B>;
  renewed?: (link: L) => void;
}): HeldTextDocument<B> {
  const key = keyOf(input.documentId, input.tabId);
  let entry = held.get(key);
  if (entry && entry.fingerprint !== input.fingerprint) {
    release(entry, 'reopened');
    entry = undefined;
  }
  const how = entry ? 'reused' : 'opened';
  if (entry) {
    entry.link.current = input.link;
  } else {
    const link = { current: input.link as unknown };
    const linked = link as { readonly current: L };
    const created: Entry = {
      documentId: input.documentId,
      tabId: input.tabId,
      fingerprint: input.fingerprint,
      link,
      binding: input.open(linked, null),
      renew: (refused) => input.open(linked, refused as B),
      shown: () => input.renewed?.(linked.current),
      landed: null,
      renewals: [],
      users: 0,
      hiddenSince: 0,
      shownTab: null,
      undo: null,
      released: false,
    };
    created.binding.then(
      (binding) => {
        if (!created.released) land(created, binding);
      },
      () => release(created, 'failed'),
    );
    held.set(key, created);
    entry = created;
  }
  const own = entry;
  own.users += 1;
  debugLog('[text-document] held', { tabId: input.tabId, how, held: held.size });
  let holding = true;
  return {
    binding: own.binding as Promise<B>,
    get shownTab() {
      return own.shownTab;
    },
    showTab: (tab) => {
      own.shownTab = tab;
    },
    undoFor: <U extends Destroyable>(body: object, make: () => U): U | null => {
      if (own.released) return null;
      if (own.undo?.body === body) return own.undo.manager as U;
      own.undo?.manager.destroy();
      const manager = make();
      own.undo = { body, manager };
      return manager;
    },
    release: () => {
      if (!holding) return;
      holding = false;
      own.users -= 1;
      own.hiddenSince = ++clock;
      trim();
    },
    drop: (why) => release(own, why),
  };
}

/** The visit to a document ended: every tab of it held is let go. */
export function endTextDocumentVisit(documentId: string): void {
  for (const entry of [...held.values()])
    if (entry.documentId === documentId) release(entry, 'visit-ended');
}

/** The document's tabs now: a held tab no longer among them was deleted, and is let go. */
export function keepTextDocumentTabs(documentId: string, tabIds: ReadonlySet<string>): void {
  for (const entry of [...held.values()])
    if (entry.documentId === documentId && !tabIds.has(entry.tabId)) release(entry, 'tab-deleted');
}

export function releaseAllHeldForTests(): void {
  for (const entry of [...held.values()]) release(entry, 'visit-ended');
  clock = 0;
}

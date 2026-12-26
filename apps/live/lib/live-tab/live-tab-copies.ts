// This browser's copies of a live tab kind's changes the room has not confirmed (docs/specs/006-document/
// kinds-outside-the-canvas.md "Live state"; docs/specs/034-text-documents/live-editing-and-storage.md "The local
// copy"): one record per document and tab in the kind's own database, apart from Offline Mode's, so it needs no
// upgrade of that one. A copy is the person's who made the change: another account in this browser is never handed it,
// so never sends it as its own (docs/specs/014-identity/what-a-browser-keeps.md). Each call opens the database, runs one
// transaction and closes it, so no tab of the browser holds it between calls. A browser without IndexedDB, or one that
// refuses, rejects.

import { isRecord } from '@livedoc/document';
import { isLiveTabRefusal } from '@livedoc/api-schema';
import type { DroppedChanges } from './live-tab-settling';

/** Every database of such copies, so that deleting an account finds them all. */
export const LIVE_TAB_COPY_DATABASES = {
  textDocument: 'livedoc-text-documents',
  pdf: 'livedoc-pdf-documents',
  sheets: 'livedoc-sheet-writes',
} as const;
type CopyDatabase = (typeof LIVE_TAB_COPY_DATABASES)[keyof typeof LIVE_TAB_COPY_DATABASES];

const VERSION = 1;
const STORE = 'copies';
// How long opening the database may take before a call gives up: a browser whose IndexedDB never answers must not
// hold an edit back. Safe range: 1 to 10 s.
const OPEN_TIMEOUT_MS = 4_000;

export type CopyKey = { documentId: string; tabId: string };
export type LiveTabCopy = CopyKey & {
  update: Uint8Array;
  savedAt: number;
  /** What the state the copy was made of stood on, for a kind whose state stands on something. */
  on?: string;
  /** What the copy holds beyond the room, as its kind reads it. */
  beyond?: unknown;
  /** The same changes one by one, in the order they were made: a refusal of one costs that one alone. */
  steps?: readonly Uint8Array[];
  /** What the room refused before, until its author puts it away. */
  dropped?: DroppedChanges;
};

function open(database: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const timer = setTimeout(() => reject(new Error('IndexedDB open timed out')), OPEN_TIMEOUT_MS);
    const request = indexedDB.open(database, VERSION);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: ['documentId', 'tabId'] });
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      const db = request.result;
      // A newer build's upgrade is never held back by this tab.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => {
      clearTimeout(timer);
      reject(request.error ?? new Error('IndexedDB open failed'));
    };
  });
}

async function run<T>(
  database: string,
  mode: IDBTransactionMode,
  act: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open(database);
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = act(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    });
  } finally {
    db.close();
  }
}

const isSteps = (steps: unknown): steps is readonly Uint8Array[] =>
  Array.isArray(steps) && steps.every((step) => step instanceof Uint8Array);

const isDropped = (dropped: unknown): dropped is DroppedChanges =>
  isRecord(dropped) &&
  isLiveTabRefusal(dropped.refusal) &&
  Array.isArray(dropped.words) &&
  dropped.words.every((words) => typeof words === 'string');

export type LiveTabCopyStore = {
  /** The copy left for this tab, or null. */
  read: (key: CopyKey) => Promise<LiveTabCopy | null>;
  /** Keep this tab's copy, replacing any before it. */
  write: (copy: LiveTabCopy) => Promise<void>;
  /** Drop this tab's copy: the room holds everything in it. */
  remove: (key: CopyKey) => Promise<void>;
};

// An account's copy has its id beside the tab's in the record's key, so two people's copies of one tab lie side by
// side and the store needs no upgrade, which an older build's page still open could not read after. A guest's has none.
const ofAccount = (account: string) => ` ${account}`;
const slotOf = (key: CopyKey, account: string | null): [string, string] => [
  key.documentId,
  account === null ? key.tabId : key.tabId + ofAccount(account),
];

function parseCopy(key: CopyKey, found: unknown): LiveTabCopy | null {
  if (!found) return null;
  const copy = found as Partial<LiveTabCopy>;
  // A record not in this shape is no copy of ours: read as none.
  if (!(copy.update instanceof Uint8Array) || typeof copy.savedAt !== 'number') return null;
  return {
    documentId: key.documentId,
    tabId: key.tabId,
    update: copy.update,
    savedAt: copy.savedAt,
    ...(typeof copy.on === 'string' ? { on: copy.on } : {}),
    ...(copy.beyond === undefined ? {} : { beyond: copy.beyond }),
    ...(isSteps(copy.steps) ? { steps: copy.steps } : {}),
    ...(isDropped(copy.dropped) ? { dropped: copy.dropped } : {}),
  };
}

/**
 * The copies in one kind's `database` of the person at this browser as a tab opens (lib/browser-account.ts): an
 * account's, or null for its guest. A guest who signed in finds the copy left as a guest, which is the account's from
 * its next write.
 */
export function liveTabCopies(database: CopyDatabase, account: string | null): LiveTabCopyStore {
  const get = async (key: CopyKey, of: string | null) =>
    parseCopy(key, await run(database, 'readonly', (store) => store.get(slotOf(key, of))));
  const drop = (key: CopyKey, of: string | null) =>
    run(database, 'readwrite', (store) => store.delete(slotOf(key, of)));
  // The tabs whose copy read here was the guest's.
  const takenOver = new Set<string>();
  const dropTakenOver = async (key: CopyKey) => {
    if (takenOver.delete(slotOf(key, null).join(' '))) await drop(key, null);
  };
  return {
    async read(key) {
      const own = await get(key, account);
      if (own || account === null) return own;
      const guests = await get(key, null);
      if (guests) takenOver.add(slotOf(key, null).join(' '));
      return guests;
    },
    async write(copy) {
      const [documentId, tabId] = slotOf(copy, account);
      await run(database, 'readwrite', (store) => store.put({ ...copy, documentId, tabId }));
      await dropTakenOver(copy);
    },
    async remove(key) {
      await drop(key, account);
      await dropTakenOver(key);
    },
  };
}

/** Drop every copy of an account that was deleted: nobody can send them any more. */
export async function forgetLiveTabCopies(account: string): Promise<void> {
  const ending = ofAccount(account);
  for (const database of Object.values(LIVE_TAB_COPY_DATABASES)) {
    const keys = await run(database, 'readonly', (store) => store.getAllKeys());
    for (const key of keys) {
      if (Array.isArray(key) && typeof key[1] === 'string' && key[1].endsWith(ending))
        await run(database, 'readwrite', (store) => store.delete(key));
    }
  }
}

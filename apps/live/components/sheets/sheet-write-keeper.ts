// Leaving the page (docs/specs/029-sheets/sheet-store.md "Leaving the page", D579): a document's unsent sheet writes,
// kept in this browser as they are made (one copy per document, every sheet's writes in order, the newest copy
// written last), handed back by sheet when the document opens again, and the page's going watched: what is gathered
// is sent at once, and while anything is unsent the browser asks before the page goes.
import { liveTabCopies, type LiveTabCopyStore } from '@/lib/live-tab/live-tab-copies';
import type { PendingWrite } from './sheet-send-batch';

/** The database the unsent writes are kept in, apart from every other. */
export const SHEET_WRITES_DATABASE = 'livedoc-sheet-writes';
// Every sheet's writes are one copy, in the slot a live tab kind's copy keeps its tab in.
const ALL_SHEETS = 'sheets';

export type KeptWrite = PendingWrite;
/** The copy's shape: each sheet's unsent writes, in the order they were made. */
export type KeptWrites = Record<string, KeptWrite[]>;

const isKeptWrite = (v: unknown): v is KeptWrite =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as KeptWrite).wid === 'string' &&
  typeof (v as KeptWrite).write === 'object' &&
  (v as KeptWrite).write !== null;

/** A copy's writes, or none when it is not in this shape (a browser's own leftovers). */
function readKept(update: Uint8Array): Map<string, KeptWrite[]> {
  try {
    const raw: unknown = JSON.parse(new TextDecoder().decode(update));
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return new Map();
    return new Map(
      Object.entries(raw).filter(
        (e): e is [string, KeptWrite[]] =>
          Array.isArray(e[1]) && e[1].length > 0 && e[1].every(isKeptWrite),
      ),
    );
  } catch {
    return new Map();
  }
}

/** The page's going, as the store answers it: send what is gathered now, and how many writes are unsent. */
export type Leaving = { flush: () => void; unsent: () => number };

export class SheetWriteKeeper {
  /** Settles once what the last page kept has been read (or found missing). */
  readonly ready: Promise<void>;
  private readonly documentId: string;
  private readonly copies: LiveTabCopyStore;
  // What the last page kept and no sheet has taken back yet.
  private readonly carried = new Map<string, KeptWrite[]>();
  private live: ReadonlyMap<string, readonly KeptWrite[]> = new Map();
  // The copy as last asked for and as last written ('' for none), so only the newest is written, one at a time.
  private wanted = '';
  private written = '';
  private writing = false;
  private unkept = false;
  private readonly detach: () => void;

  constructor(opts: {
    documentId: string;
    copies?: LiveTabCopyStore;
    // The sheets the last page kept writes for, once read.
    onKept: (sheetIds: string[]) => void;
    leaving?: Leaving;
  }) {
    this.documentId = opts.documentId;
    this.copies = opts.copies ?? liveTabCopies(SHEET_WRITES_DATABASE);
    this.ready = this.copies
      .read({ documentId: this.documentId, tabId: ALL_SHEETS })
      .then((copy) => {
        if (!copy) return;
        for (const [sheetId, writes] of readKept(copy.update)) this.carried.set(sheetId, writes);
        this.written = this.snapshot();
        this.wanted = this.written;
        if (this.carried.size > 0) opts.onKept([...this.carried.keys()]);
      })
      .catch((error: unknown) => this.cannotKeep(error));
    this.detach = opts.leaving ? watchLeaving(opts.leaving) : () => {};
  }

  /** Every sheet's unsent writes as they are now: kept in place of the copy before. */
  keep(pending: ReadonlyMap<string, readonly KeptWrite[]>): void {
    this.live = pending;
    this.persist();
  }

  /** What the last page kept for a sheet, handed over once to be sent again; none when it kept nothing. */
  take(sheetId: string): KeptWrite[] {
    const writes = this.carried.get(sheetId) ?? [];
    if (this.carried.delete(sheetId)) this.persist();
    return writes;
  }

  /** The sheets the last page kept writes for that none has taken back yet. */
  keptSheets(): string[] {
    return [...this.carried.keys()];
  }

  dispose(): void {
    this.detach();
  }

  private snapshot(): string {
    const all: KeptWrites = {};
    for (const [sheetId, writes] of this.carried) all[sheetId] = writes;
    for (const [sheetId, writes] of this.live)
      if (writes.length > 0) all[sheetId] = [...(all[sheetId] ?? []), ...writes];
    return Object.keys(all).length > 0 ? JSON.stringify(all) : '';
  }

  private persist(): void {
    const next = this.snapshot();
    if (next === this.wanted) return;
    this.wanted = next;
    if (!this.writing) void this.drain();
  }

  // Writes the newest copy until the one written is the one wanted, never two at once, so an older never lands last.
  private async drain(): Promise<void> {
    this.writing = true;
    await this.ready;
    const key = { documentId: this.documentId, tabId: ALL_SHEETS };
    while (this.written !== this.wanted) {
      const next = this.wanted;
      try {
        if (next)
          await this.copies.write({
            ...key,
            update: new TextEncoder().encode(next),
            savedAt: Date.now(),
          });
        else await this.copies.remove(key);
      } catch (error) {
        this.cannotKeep(error);
      }
      this.written = next;
    }
    this.writing = false;
  }

  private cannotKeep(error: unknown): void {
    if (this.unkept) return;
    this.unkept = true;
    console.info('[sheets] sheets.writes.unkept', { error: String(error) });
  }
}

// The page hidden or going sends what is gathered; while anything is unsent, the browser asks before it goes.
function watchLeaving(leaving: Leaving): () => void {
  if (typeof window === 'undefined') return () => {};
  const go = () => leaving.flush();
  const hidden = () => {
    if (document.visibilityState === 'hidden') leaving.flush();
  };
  const ask = (event: BeforeUnloadEvent) => {
    if (leaving.unsent() === 0) return;
    event.preventDefault();
    // Older browsers ask only when a value is set.
    event.returnValue = '';
  };
  window.addEventListener('pagehide', go);
  document.addEventListener('visibilitychange', hidden);
  window.addEventListener('beforeunload', ask);
  return () => {
    window.removeEventListener('pagehide', go);
    document.removeEventListener('visibilitychange', hidden);
    window.removeEventListener('beforeunload', ask);
  };
}

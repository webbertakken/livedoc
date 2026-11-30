// @vitest-environment jsdom
// docs/specs/029-sheets/sheet-store.md "Leaving the page" (D579): unsent writes kept in this browser as they are made,
// the newest copy last, gone once none is left; what a page left handed back by sheet; the page's going sends what is
// gathered and, while anything is unsent, asks first.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SheetWrite } from '@livedoc/sheets';
import type { LiveTabCopy, LiveTabCopyStore } from '@/lib/live-tab/live-tab-copies';
import { SheetWriteKeeper, type KeptWrites } from './sheet-write-keeper';

const write = (s: string): SheetWrite => ({
  kind: 'cells',
  cells: [{ r: 'r1', c: 'c1', i: { s } }],
});
const W1 = { wid: 'w1', write: write('a') };
const W2 = { wid: 'w2', write: write('b'), flags: { undo: true as const } };

function fakeCopies(start: LiveTabCopy | null = null) {
  let held = start;
  const writes: (LiveTabCopy | null)[] = [];
  let release: (() => void) | null = null;
  const store: LiveTabCopyStore = {
    read: vi.fn(async () => held),
    write: vi.fn(async (copy: LiveTabCopy) => {
      await new Promise<void>((r) => (release = r));
      held = copy;
      writes.push(copy);
    }),
    remove: vi.fn(async () => {
      held = null;
      writes.push(null);
    }),
  };
  return { store, writes, held: () => held, release: () => release?.() };
}

const copyOf = (kept: KeptWrites): LiveTabCopy => ({
  documentId: 'doc',
  tabId: 'sheets',
  update: new TextEncoder().encode(JSON.stringify(kept)),
  savedAt: 1,
});

const decode = (copy: LiveTabCopy | null): KeptWrites | null =>
  copy ? (JSON.parse(new TextDecoder().decode(copy.update)) as KeptWrites) : null;

const flush = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => vi.restoreAllMocks());

describe('SheetWriteKeeper', () => {
  it('keeps each change of the unsent writes, the newest last, and forgets them once none is left', async () => {
    const copies = fakeCopies();
    const keeper = new SheetWriteKeeper({
      documentId: 'doc',
      copies: copies.store,
      onKept: vi.fn(),
    });
    await keeper.ready;
    keeper.keep(new Map([['s1', [W1]]]));
    await flush();
    keeper.keep(new Map([['s1', [W1, W2]]]));
    keeper.keep(new Map([['s1', [W1, W2]]]));
    copies.release();
    await flush();
    copies.release();
    await flush();
    expect(copies.writes.map(decode)).toEqual([{ s1: [W1] }, { s1: [W1, W2] }]);
    keeper.keep(new Map([['s1', []]]));
    await flush();
    expect(copies.held()).toBeNull();
    keeper.dispose();
  });

  it('hands back what the last page kept, by sheet, once, and keeps it until it is sent again', async () => {
    const copies = fakeCopies(copyOf({ s1: [W1, W2], gone: [W1] }));
    const onKept = vi.fn();
    const keeper = new SheetWriteKeeper({ documentId: 'doc', copies: copies.store, onKept });
    await keeper.ready;
    expect(onKept).toHaveBeenCalledWith(['s1', 'gone']);
    expect(keeper.take('s1')).toEqual([W1, W2]);
    expect(keeper.take('s1')).toEqual([]);
    keeper.keep(new Map());
    await flush();
    copies.release();
    await flush();
    expect(decode(copies.held())).toEqual({ gone: [W1] });
    keeper.dispose();
  });

  it('reads a copy not in its shape as nothing kept', async () => {
    const copies = fakeCopies({
      documentId: 'doc',
      tabId: 'sheets',
      update: new Uint8Array([1]),
      savedAt: 1,
    });
    const onKept = vi.fn();
    const keeper = new SheetWriteKeeper({ documentId: 'doc', copies: copies.store, onKept });
    await keeper.ready;
    expect(onKept).not.toHaveBeenCalled();
    keeper.dispose();
  });

  it('edits as before in a browser that cannot keep them, saying so once', async () => {
    const info = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const store: LiveTabCopyStore = {
      read: async () => {
        throw new Error('IndexedDB unavailable');
      },
      write: async () => {
        throw new Error('IndexedDB unavailable');
      },
      remove: async () => {},
    };
    const keeper = new SheetWriteKeeper({ documentId: 'doc', copies: store, onKept: vi.fn() });
    await keeper.ready;
    keeper.keep(new Map([['s1', [W1]]]));
    await flush();
    keeper.keep(new Map([['s1', [W1, W2]]]));
    await flush();
    expect(
      info.mock.calls.filter(([m]) => String(m).includes('sheets.writes.unkept')),
    ).toHaveLength(1);
    keeper.dispose();
  });

  it('sends what is gathered as the page hides or goes, and asks first while anything is unsent', async () => {
    const copies = fakeCopies();
    const flushNow = vi.fn();
    let unsent = 0;
    const keeper = new SheetWriteKeeper({
      documentId: 'doc',
      copies: copies.store,
      onKept: vi.fn(),
      leaving: { flush: flushNow, unsent: () => unsent },
    });
    window.dispatchEvent(new Event('pagehide'));
    expect(flushNow).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(flushNow).toHaveBeenCalledTimes(2);
    const calm = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(calm);
    expect(calm.defaultPrevented).toBe(false);
    unsent = 1;
    const asked = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(asked);
    expect(asked.defaultPrevented).toBe(true);
    keeper.dispose();
    window.dispatchEvent(new Event('pagehide'));
    expect(flushNow).toHaveBeenCalledTimes(2);
  });
});

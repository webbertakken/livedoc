import { describe, expect, it, vi } from 'vitest';
import { PageName } from '@livedoc/pdf-documents';
import { PDF_PAGES_HELD_KEY } from '@/lib/account-keepings';
import {
  parseHeldPages,
  pdfPagesHeld,
  type HeldPages,
  type PagesHeldChannel,
} from './pdf-pages-held';

// docs/specs/035-pdf-documents/organising-pages.md "Moving and duplicating": what is held stays until the next cut or
// copy, in any tab of this browser; a cut pasted in another PDF document is deleted where it came from, where open.

const HELD: HeldPages = {
  id: 'hold-1',
  op: 'cut',
  from: {
    ownerId: 'ada',
    documentId: 'contract',
    tabId: 'pdf',
    shareCode: null,
    name: 'Contract',
  },
  pages: [PageName.ofObject(3), PageName.ofObject(5)],
  copyOut: true,
};

/** Channels between tabs, as BroadcastChannel is: each hears what the others post, never what it posts itself. */
function hub() {
  const open = new Set<{ hear: Set<(event: Event) => void> }>();
  const channelOf = (): PagesHeldChannel => {
    const self = { hear: new Set<(event: Event) => void>() };
    open.add(self);
    return {
      postMessage: (data: unknown) => {
        for (const other of open)
          if (other !== self)
            for (const hear of other.hear) hear({ data } as MessageEvent as unknown as Event);
      },
      addEventListener: (_type: string, hear: (event: Event) => void) => self.hear.add(hear),
      removeEventListener: (_type: string, hear: (event: Event) => void) => self.hear.delete(hear),
      close: () => open.delete(self),
    } as PagesHeldChannel;
  };
  return { channelOf, open };
}

function memory() {
  const kept = new Map<string, string>();
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
    kept,
  };
}

const storeOf = (storage = memory(), channels = hub()) =>
  pdfPagesHeld({ storage, channelOf: channels.channelOf, wait: async () => {} });

describe('held pages', () => {
  it('keeps what a cut or copy holds for every tab, until the next, and lets a cut go once', () => {
    const storage = memory();
    const store = storeOf(storage);
    expect(store.read()).toBeNull();
    store.hold(HELD);
    expect(storeOf(storage).read()).toEqual(HELD);
    store.drop('another hold');
    expect(store.read()).toEqual(HELD);
    store.drop(HELD.id);
    expect(store.read()).toBeNull();
  });

  it('reads nothing from what is kept but is no held pages', () => {
    const storage = memory();
    storage.setItem(PDF_PAGES_HELD_KEY, '{not json');
    expect(storeOf(storage).read()).toBeNull();
    expect(parseHeldPages({ ...HELD, pages: ['p:3', 'nonsense'] })).toBeNull();
    expect(parseHeldPages({ ...HELD, pages: [] })).toBeNull();
    expect(parseHeldPages({ ...HELD, op: 'move' })).toBeNull();
    expect(parseHeldPages({ ...HELD, from: { ...HELD.from, shareCode: 4 } })).toBeNull();
    expect(parseHeldPages({ ...HELD, from: null })).toBeNull();
    expect(parseHeldPages({ ...HELD, copyOut: 'yes' })).toBeNull();
    expect(parseHeldPages('held')).toBeNull();
  });

  it('holds nothing where storage refuses', () => {
    const storage = {
      ...memory(),
      setItem: () => {
        throw new Error('full');
      },
    };
    const removeItem = vi.spyOn(storage, 'removeItem');
    storeOf(storage).hold(HELD);
    expect(removeItem).toHaveBeenCalledWith(PDF_PAGES_HELD_KEY);
  });

  it('takes a cut from the document it came from, where that document answers', async () => {
    const channels = hub();
    const there = storeOf(memory(), channels);
    const taken = vi.fn();
    const stop = there.onTake({ documentId: 'contract', tabId: 'pdf' }, taken);
    const other = vi.fn();
    there.onTake({ documentId: 'contract', tabId: 'another tab' }, other);
    expect(await storeOf(memory(), channels).take(HELD)).toBe(true);
    expect(taken).toHaveBeenCalledWith(HELD);
    expect(other).not.toHaveBeenCalled();
    stop();
    expect(await storeOf(memory(), channels).take(HELD)).toBe(false);
  });

  it('answers no copy, and nothing that is not held pages', async () => {
    const channels = hub();
    const taken = vi.fn();
    storeOf(memory(), channels).onTake({ documentId: 'contract', tabId: 'pdf' }, taken);
    expect(await storeOf(memory(), channels).take({ ...HELD, op: 'copy' })).toBe(false);
    channels.channelOf().postMessage({ kind: 'take', held: { nonsense: true } });
    channels.channelOf().postMessage({ kind: 'taking', id: 'x' });
    expect(taken).not.toHaveBeenCalled();
  });
});

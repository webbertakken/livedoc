// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PageName } from '@livedoc/pdf-documents';
import { pdfPagesHeld, type HeldPages, type PdfPagesHeld } from './pdf-pages-held';
import {
  PdfPageClipboardCopy,
  usePdfPageClipboard,
  type PdfPagesHere,
} from './usePdfPageClipboard';

// docs/specs/035-pdf-documents/organising-pages.md "Moving and duplicating": Cut, copy and paste; Between two PDF
// documents; a cut pasted in another; "Errors".

const { toast, debugLog } = vi.hoisted(() => ({
  toast: { error: vi.fn(), info: vi.fn() },
  debugLog: vi.fn(),
}));
vi.mock('@/hooks/ui/useToast', () => ({ useToast: () => toast }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));

const NAMES = [3, 5, 8].map(PageName.ofObject);
const PAGES = NAMES.map((name) => ({ name }));

const HERE: PdfPagesHere = {
  ownerId: 'ada',
  documentId: 'roadmap',
  tabId: 'pdf',
  shareCode: null,
  name: 'Roadmap',
  copyOut: true,
};

/** A store kept in memory, as this browser's is kept in its storage; no other tab answers a take. */
const memoryStore = (): PdfPagesHeld => {
  const kept = new Map<string, string>();
  return pdfPagesHeld({
    storage: {
      getItem: (key) => kept.get(key) ?? null,
      setItem: (key, value) => void kept.set(key, value),
      removeItem: (key) => void kept.delete(key),
    },
    channelOf: () => ({
      postMessage: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      close: vi.fn(),
    }),
    wait: async () => {},
  });
};

function clipboard(pages = PAGES, extra: Partial<Parameters<typeof usePdfPageClipboard>[0]> = {}) {
  const move = vi.fn();
  const duplicate = vi.fn();
  const store = extra.store ?? memoryStore();
  const hook = renderHook(
    ({ shown }) =>
      usePdfPageClipboard({ pages: shown, move, duplicate, here: HERE, store, ...extra }),
    { initialProps: { shown: pages } },
  );
  return { ...hook, move, duplicate, store };
}

beforeEach(() => {
  toast.info.mockClear();
  debugLog.mockClear();
});

describe('usePdfPageClipboard', () => {
  it('moves a cut page after the page pasted on, once', () => {
    const { result, move } = clipboard();
    act(() => result.current.hold('cut', [NAMES[0]!]));
    expect(toast.info).toHaveBeenCalledWith(
      expect.stringMatching(/^Page 1 cut\. .+V on a page puts it after that page\.$/),
    );
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages-held op=cut count=1');
    act(() => result.current.paste(NAMES[2]!));
    expect(move).toHaveBeenCalledWith([NAMES[0]], 3);
    act(() => result.current.paste(NAMES[1]!));
    expect(move).toHaveBeenCalledTimes(1);
    expect(toast.info).toHaveBeenLastCalledWith(PdfPageClipboardCopy.nothingHeld);
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages-refused reason=nothing-held');
  });

  it('duplicates a copied page after each page pasted on', () => {
    const { result, duplicate } = clipboard();
    act(() => result.current.hold('copy', [NAMES[1]!]));
    act(() => result.current.paste(NAMES[0]!));
    act(() => result.current.paste(NAMES[2]!));
    expect(duplicate.mock.calls).toEqual([
      [[NAMES[1]], 1],
      [[NAMES[1]], 3],
    ]);
  });

  it('leaves out a page held that has since been deleted', () => {
    const { result, rerender, duplicate } = clipboard();
    act(() => result.current.hold('copy', [NAMES[1]!]));
    rerender({ shown: [PAGES[0]!, PAGES[2]!] });
    act(() => result.current.paste(NAMES[0]!));
    expect(duplicate).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenLastCalledWith(PdfPageClipboardCopy.nothingHeld);
  });

  it('says to cut or copy first where nothing is held', () => {
    const { result } = clipboard();
    act(() => result.current.paste(NAMES[0]!));
    expect(toast.info).toHaveBeenCalledWith(PdfPageClipboardCopy.nothingHeld);
  });

  it('holds for every tab of this browser, naming this document and whether its pages may leave', () => {
    const { result, store } = clipboard();
    act(() => result.current.hold('copy', [NAMES[2]!, NAMES[0]!]));
    expect(store.read()).toMatchObject({
      op: 'copy',
      from: { documentId: 'roadmap', tabId: 'pdf', name: 'Roadmap' },
      pages: [NAMES[0], NAMES[2]],
      copyOut: true,
    });
  });

  it('pastes pages held in another PDF document by pasting between them', () => {
    const store = memoryStore();
    const held: HeldPages = {
      id: 'theirs',
      op: 'copy',
      from: {
        ownerId: 'ada',
        documentId: 'contract',
        tabId: 'pdf',
        shareCode: null,
        name: 'Contract',
      },
      pages: [PageName.ofObject(40)],
      copyOut: true,
    };
    store.hold(held);
    const between = vi.fn(async () => {});
    const { result, duplicate } = clipboard(PAGES, { store, between });
    act(() => result.current.paste(NAMES[1]!));
    expect(between).toHaveBeenCalledWith(held, 2);
    expect(duplicate).not.toHaveBeenCalled();
    const without = clipboard(PAGES, { store, between: null });
    act(() => without.result.current.paste(NAMES[1]!));
    expect(toast.info).toHaveBeenLastCalledWith(PdfPageClipboardCopy.nothingHeld);
  });

  it('deletes its pages a cut pasted in another document takes', () => {
    let hear: ((held: HeldPages) => void) | null = null;
    const stop = vi.fn();
    const store = {
      ...memoryStore(),
      onTake: vi.fn((_from: unknown, listener: (held: HeldPages) => void) => {
        hear = listener;
        return stop;
      }),
    };
    const onTaken = vi.fn();
    const { unmount } = clipboard(PAGES, { store, onTaken });
    expect(store.onTake).toHaveBeenCalledWith(
      { documentId: 'roadmap', tabId: 'pdf' },
      expect.any(Function),
    );
    act(() => hear!({ id: 'cut', op: 'cut', from: HERE, pages: [NAMES[1]!], copyOut: true }));
    expect(onTaken).toHaveBeenCalledWith([NAMES[1]]);
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages-taken count=1');
    unmount();
    expect(stop).toHaveBeenCalled();
  });

  it('carries pages dragged out as a cut of this document', () => {
    const { result } = clipboard();
    expect(result.current.carry([NAMES[1]!])).toEqual({
      id: expect.any(String),
      op: 'cut',
      from: {
        ownerId: 'ada',
        documentId: 'roadmap',
        tabId: 'pdf',
        shareCode: null,
        name: 'Roadmap',
      },
      pages: [NAMES[1]],
      copyOut: true,
    });
  });

  it('puts pages dragged from another document as a paste does, moved or copied', () => {
    const between = vi.fn(async () => {});
    const { result, move, duplicate } = clipboard(PAGES, { between });
    const theirs: HeldPages = {
      id: 'drag',
      op: 'cut',
      from: {
        ownerId: 'ada',
        documentId: 'contract',
        tabId: 'pdf',
        shareCode: null,
        name: 'Contract',
      },
      pages: [PageName.ofObject(40)],
      copyOut: true,
    };
    act(() => result.current.drop(theirs, 0, false));
    act(() => result.current.drop(theirs, 3, true));
    expect(between.mock.calls).toEqual([
      [theirs, 0],
      [{ ...theirs, op: 'copy' }, 3],
    ]);
    // This document dragged from another window: its pages that stand here move, or are copied.
    const ours = {
      ...theirs,
      from: { ...theirs.from, documentId: 'roadmap' },
      pages: [NAMES[2]!, PageName.ofObject(99)],
    };
    act(() => result.current.drop(ours, 0, false));
    act(() => result.current.drop(ours, 1, true));
    expect(move).toHaveBeenCalledWith([NAMES[2]], 0);
    expect(duplicate).toHaveBeenCalledWith([NAMES[2]], 1);
    const nowhere = clipboard(PAGES, { between: null });
    act(() => nowhere.result.current.drop(theirs, 0, false));
    expect(between).toHaveBeenCalledTimes(2);
  });
});

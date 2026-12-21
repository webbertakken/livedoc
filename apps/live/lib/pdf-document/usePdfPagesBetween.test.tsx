// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { blobKeyOf, type BlobKey } from '@livedoc/document';
import { PageName, PdfLiveChanges, type PdfOpened } from '@livedoc/pdf-documents';
import type { FieldPictureSend } from './pdf-field-picture';
import type { HeldPagesDeps } from './pdf-pages-between';
import type { HeldPages } from './pdf-pages-held';
import { pdfUndo } from './pdf-undo';
import { usePdfPageInserts } from './usePdfPageInserts';
import { usePdfPagesBetween } from './usePdfPagesBetween';

// docs/specs/035-pdf-documents/organising-pages.md "Moving and duplicating": Between two PDF documents, a cut pasted
// in another; "Errors"; "Telemetry and observability".

const { toast, debugLog, track } = vi.hoisted(() => ({
  toast: { error: vi.fn(), info: vi.fn() },
  debugLog: vi.fn(),
  track: vi.fn(),
}));
vi.mock('@/hooks/ui/useToast', () => ({ useToast: () => toast }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));
vi.mock('@/lib/telemetry', () => ({ track }));

const NAMES = [3, 5, 8].map(PageName.ofObject);
const THEIRS = [4, 6].map(PageName.ofObject);
const KEPT = new TextEncoder().encode('%PDF-1.7\n% two pages of Contract\n');
const PLAIN = new TextEncoder().encode('%PDF-1.7\n% the same, as kept\n');

const heldOf = (op: 'cut' | 'copy', copyOut = true): HeldPages => ({
  id: `hold-${op}`,
  op,
  from: { ownerId: 'ada', documentId: 'contract', tabId: 'pdf', shareCode: null, name: 'Contract' },
  pages: THEIRS,
  copyOut,
});

/** The other document: two pages, both held, unchanged. */
const depsOf = (
  opened: PdfOpened = { ok: true, pages: THEIRS.map((name) => ({ name })) } as never,
) =>
  ({
    loadState: vi.fn(async () => ({
      update: PdfLiveChanges.encode(PdfLiveChanges.load()),
      stateVector: Uint8Array.of(0),
      storedFile: 'a'.repeat(64) as BlobKey,
    })),
    readBlob: vi.fn(async () => Uint8Array.of(1)),
    start: () => ({
      open: async () => opened,
      bake: vi.fn(),
      keepPages: async () => KEPT.slice(),
      close: async () => {},
    }),
  }) satisfies HeldPagesDeps;

function setUp({ taken = true, deps = depsOf() } = {}) {
  const doc = PdfLiveChanges.load();
  const send = vi.fn<FieldPictureSend>(async () => {});
  const store = { drop: vi.fn(), take: vi.fn(async () => taken) };
  const ready = {
    binding: { doc },
    undo: pdfUndo(doc),
    storedFile: `blob-${Math.random()}`,
    storedPages: NAMES,
    pages: NAMES.map((name) => ({ name, width: 612, height: 792 })),
    engine: {
      plainFile: vi.fn(async () => ({ bytes: PLAIN.slice(), pages: 2 })),
    },
  } as never;
  const hook = renderHook(() => {
    const inserts = usePdfPageInserts({ ready, editing: true, page: 0, onLanded: vi.fn() });
    return { inserts, paste: usePdfPagesBetween({ ready, inserts, send, store, deps }) };
  });
  const order = () => PdfLiveChanges.pageOrder(doc, NAMES);
  return { doc, hook, send, store, order };
}

beforeEach(() => {
  toast.error.mockClear();
  toast.info.mockClear();
  debugLog.mockClear();
  track.mockClear();
});

describe('usePdfPagesBetween', () => {
  it('pastes copies of pages held in another PDF document after the page, kept as a blob here', async () => {
    const { doc, hook, send, store, order } = setUp();
    await act(() => hook.result.current.paste!(heldOf('copy'), 1));
    const key = await blobKeyOf(PLAIN.slice());
    expect(send).toHaveBeenCalledWith(key, PLAIN);
    const now = order();
    expect(now).toHaveLength(5);
    expect(now[0]).toBe(NAMES[0]);
    expect(now.slice(3)).toEqual([NAMES[1], NAMES[2]]);
    expect(PdfLiveChanges.pagePlaces(doc).get(now[1]!)?.from).toEqual({ file: key, index: 0 });
    expect(hook.result.current.inserts.said).toBe('2 pages inserted after page 1.');
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'Pages.LiveDoc');
    expect(debugLog).toHaveBeenCalledWith(
      expect.stringMatching(/^\[pdf\] pages-pasted from=other count=2 moved=false ms=\d+$/),
    );
    expect(store.take).not.toHaveBeenCalled();
    expect(store.drop).not.toHaveBeenCalled();
  });

  it('moves a cut: let go of here, taken from where it came', async () => {
    const { hook, store, order } = setUp();
    await act(() => hook.result.current.paste!(heldOf('cut'), 3));
    expect(order()).toHaveLength(5);
    expect(store.drop).toHaveBeenCalledWith('hold-cut');
    expect(store.take).toHaveBeenCalledWith(heldOf('cut'));
    expect(toast.info).not.toHaveBeenCalled();
  });

  it('puts pages dropped before the first page at the start', async () => {
    const { hook, order } = setUp();
    await act(() => hook.result.current.paste!(heldOf('copy'), 0));
    expect(order().slice(2)).toEqual(NAMES);
    expect(hook.result.current.inserts.said).toBe('2 pages inserted before page 1.');
  });

  it('says a cut whose document is not open stays there too', async () => {
    const { hook } = setUp({ taken: false });
    await act(() => hook.result.current.paste!(heldOf('cut'), 1));
    expect(toast.info).toHaveBeenCalledWith("Contract isn't open, so its pages stay there too.");
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages-refused reason=source-closed');
  });

  it('refuses pages that may not be copied out, a protected document and pages since gone', async () => {
    const { hook, order, send } = setUp({ deps: depsOf({ ok: false, needsPassword: true }) });
    await act(() => hook.result.current.paste!(heldOf('copy', false), 1));
    expect(toast.error).toHaveBeenLastCalledWith("Contract's pages can't be copied out of it.");
    await act(() => hook.result.current.paste!(heldOf('copy'), 1));
    expect(toast.error).toHaveBeenLastCalledWith(
      'Contract is protected. Insert its pages from Insert, which asks its password.',
    );
    const gone = setUp({ deps: depsOf({ ok: true, pages: [] } as never) });
    await act(() => gone.hook.result.current.paste!(heldOf('copy'), 1));
    expect(toast.info).toHaveBeenCalledWith('Cut a page or copy one first.');
    expect(order()).toHaveLength(3);
    expect(send).not.toHaveBeenCalled();
  });

  it('lets a second paste wait for the first, and pastes nothing after a page since gone', async () => {
    const { hook, order, send } = setUp();
    await act(async () => {
      const first = hook.result.current.paste!(heldOf('copy'), 1);
      await hook.result.current.paste!(heldOf('copy'), 2);
      await first;
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(order()).toHaveLength(5);
    await act(() => hook.result.current.paste!(heldOf('copy'), 99));
    expect(order()).toHaveLength(5);
  });

  it('says pages that could not be kept here', async () => {
    const { hook, send, order } = setUp();
    send.mockRejectedValueOnce(new Error('offline'));
    await act(() => hook.result.current.paste!(heldOf('copy'), 1));
    expect(toast.error).toHaveBeenCalledWith("The PDF couldn't be kept. Try again.");
    expect(order()).toHaveLength(3);
  });

  it('is not offered where the deployment keeps no files', () => {
    const doc = PdfLiveChanges.load();
    const ready = { binding: { doc }, pages: [] } as never;
    const { result } = renderHook(() => {
      const inserts = usePdfPageInserts({ ready, editing: true, page: 0, onLanded: vi.fn() });
      return usePdfPagesBetween({
        ready,
        inserts,
        send: null,
        store: { drop: vi.fn(), take: vi.fn() },
        deps: depsOf(),
      });
    });
    expect(result.current).toBeNull();
  });
});

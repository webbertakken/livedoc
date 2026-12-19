import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import {
  PageName,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  type PdfOpened,
} from '@livedoc/pdf-documents';
import {
  browserHeldPagesDeps,
  PdfPagesBetweenCopy,
  readHeldPages,
  type HeldPagesDeps,
} from './pdf-pages-between';
import type { HeldPages } from './pdf-pages-held';

// docs/specs/035-pdf-documents/organising-pages.md "Moving and duplicating": Between two PDF documents; "Errors".

const debugLog = vi.hoisted(() => vi.fn());
vi.mock('@/lib/debug-log', () => ({ debugLog }));
const startPdfEngineWorker = vi.hoisted(() => vi.fn(() => ({ worker: true })));
vi.mock('./pdf-engine-client', () => ({ startPdfEngineWorker }));

const NAMES = [3, 5, 8].map(PageName.ofObject);
const KEY = 'a'.repeat(64) as BlobKey;
const STORED = Uint8Array.of(1, 2, 3);
const BAKED = Uint8Array.of(4, 5);
const KEPT = Uint8Array.of(6);

const HELD: HeldPages = {
  id: 'hold',
  op: 'copy',
  from: { ownerId: 'ada', documentId: 'contract', tabId: 'pdf', shareCode: null, name: 'Contract' },
  pages: [NAMES[2]!, NAMES[0]!],
  copyOut: true,
};

const unchanged = () => PdfLiveChanges.encode(PdfLiveChanges.load());

/** The other document: its stored file of three pages, and its changes. */
function depsOf({
  update = unchanged(),
  opened = { ok: true, pages: NAMES.map((name) => ({ name })) } as unknown as PdfOpened,
}: { update?: Uint8Array; opened?: PdfOpened } = {}) {
  const engine = {
    open: vi.fn(async () => opened),
    bake: vi.fn(async () => ({ ok: true as const, bytes: BAKED.slice() })),
    keepPages: vi.fn(async () => KEPT.slice()),
    close: vi.fn(async () => {}),
  };
  const deps = {
    loadState: vi.fn(async () => ({ update, stateVector: Uint8Array.of(0), storedFile: KEY })),
    readBlob: vi.fn(async () => STORED.slice()),
    start: () => engine as unknown as ReturnType<HeldPagesDeps['start']>,
  };
  return { deps, engine };
}

beforeEach(() => debugLog.mockClear());

describe('readHeldPages', () => {
  it('keeps the pages held of an unchanged document, in its order, from its stored file', async () => {
    const { deps, engine } = depsOf();
    expect(await readHeldPages(HELD, deps)).toEqual({ ok: true, bytes: KEPT, count: 2 });
    expect(deps.loadState).toHaveBeenCalledWith({
      ownerId: 'ada',
      documentId: 'contract',
      tabId: 'pdf',
      shareCode: null,
    });
    expect(engine.bake).not.toHaveBeenCalled();
    expect(engine.keepPages).toHaveBeenCalledWith(STORED, [0, 2]);
    expect(engine.close).toHaveBeenCalled();
  });

  it('keeps them from the bake of a changed document, in its live order, a deleted one left out', async () => {
    const doc = PdfLiveChanges.load();
    PdfChangeset.apply(doc, [PdfChange.deletePage(NAMES[0]!, null, 'Ada')!]);
    const { deps, engine } = depsOf({ update: PdfLiveChanges.encode(doc) });
    expect(await readHeldPages(HELD, deps)).toEqual({ ok: true, bytes: KEPT, count: 1 });
    expect(engine.keepPages).toHaveBeenCalledWith(BAKED, [1]);
  });

  it('says a document whose pages held are all gone', async () => {
    const { deps } = depsOf();
    expect(await readHeldPages({ ...HELD, pages: [PageName.ofObject(99)] }, deps)).toEqual({
      ok: false,
      reason: 'gone',
    });
  });

  it('refuses a protected document, and one that cannot be read, opened, baked or cut down', async () => {
    const asks = depsOf({ opened: { ok: false, needsPassword: true } });
    expect(await readHeldPages(HELD, asks.deps)).toEqual({ ok: false, reason: 'protected' });
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages-refused reason=protected');
    const broken = depsOf({ opened: { ok: false, refusal: 'pdf_damaged' } });
    expect(await readHeldPages(HELD, broken.deps)).toEqual({ ok: false, reason: 'unread' });
    const gone = depsOf();
    gone.deps.loadState.mockRejectedValueOnce(new Error('404'));
    expect(await readHeldPages(HELD, gone.deps)).toEqual({ ok: false, reason: 'unread' });
    const doc = PdfLiveChanges.load();
    PdfChangeset.apply(doc, [PdfChange.turnPage(NAMES[0]!, null, 90)!]);
    const unbaked = depsOf({ update: PdfLiveChanges.encode(doc) });
    unbaked.engine.bake.mockResolvedValueOnce({ ok: false, refusal: 'damaged' } as never);
    expect(await readHeldPages(HELD, unbaked.deps)).toEqual({ ok: false, reason: 'unread' });
    const uncut = depsOf();
    uncut.engine.keepPages.mockResolvedValueOnce(null as never);
    expect(await readHeldPages(HELD, uncut.deps)).toEqual({ ok: false, reason: 'unread' });
    const thrown = depsOf();
    thrown.engine.open.mockRejectedValueOnce(new Error('worker'));
    expect(await readHeldPages(HELD, thrown.deps)).toEqual({ ok: false, reason: 'unread' });
    expect(thrown.engine.close).toHaveBeenCalled();
  });

  it('says each refusal by the document’s name', () => {
    expect(PdfPagesBetweenCopy.notCopiedOut('Contract')).toBe(
      "Contract's pages can't be copied out of it.",
    );
    expect(PdfPagesBetweenCopy.protected('Contract')).toBe(
      'Contract is protected. Insert its pages from Insert, which asks its password.',
    );
    expect(PdfPagesBetweenCopy.unread('Contract')).toBe("Contract couldn't be read.");
    expect(PdfPagesBetweenCopy.stayed('Contract')).toBe(
      "Contract isn't open, so its pages stay there too.",
    );
  });

  it("reads in the browser by the other document's own reads and an engine worker of its own", () => {
    const deps = browserHeldPagesDeps();
    expect(deps.start()).toEqual({ worker: true });
    expect(typeof deps.loadState).toBe('function');
    expect(typeof deps.readBlob).toBe('function');
  });
});

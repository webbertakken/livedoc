// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  PageName,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  type CombineSource,
  type PdfFileFacts,
} from '@livedoc/pdf-documents';
import type { TabSummary } from '@livedoc/api-schema';
import type { CombineDocumentDeps } from './pdf-combine-documents';
import { COMBINE_FILES } from './pdf-menus';
import { usePdfCombineFiles } from './usePdfCombineFiles';

// docs/specs/035-pdf-documents/organising-pages.md "Combining files"; "Share roles".

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const NAMES = [3, 5, 8].map(PageName.ofObject);
const STORED = Uint8Array.of(9);
const PDF_HEAD = '%PDF-1.7\n';

const fileOf = (name: string, body = PDF_HEAD) => {
  const bytes = new TextEncoder().encode(body);
  return { name, size: bytes.byteLength, arrayBuffer: async () => bytes.buffer } as unknown as File;
};

const KEY = 'b'.repeat(64) as never;
const changedUpdate = () => {
  const doc = PdfLiveChanges.load();
  PdfChangeset.apply(doc, [PdfChange.turnPage(NAMES[0]!, null, 90)!]);
  return PdfLiveChanges.encode(doc);
};

function documentsOf(extra: Partial<CombineDocumentDeps> = {}) {
  return {
    loadState: vi.fn(async () => ({
      update: PdfLiveChanges.encode(PdfLiveChanges.load()),
      stateVector: Uint8Array.of(0),
      storedFile: KEY,
    })),
    readBlob: vi.fn(async () => Uint8Array.of(5, 5)),
    bake: vi.fn(async () => ({ ok: true as const, bytes: Uint8Array.of(6, 6, 6) })),
    loadTab: vi.fn(async () => ({ id: 'flow', name: 'Flow', elements: [] }) as never),
    writeCanvas: vi.fn(async () => Uint8Array.of(7)),
    writeSpreadsheet: vi.fn(async () => Uint8Array.of(9)),
    ...extra,
  } satisfies CombineDocumentDeps;
}

const pdfTab = { id: 'pdf', name: 'Roadmap', kind: 'pdf' } as TabSummary;
const ROADMAP = { id: 'roadmap', name: 'Roadmap' };

function setup({
  canCombine = true,
  facts = async (_password: string | null): Promise<PdfFileFacts> => ({ kind: 'read', pages: 2 }),
  documents = documentsOf(),
}: {
  canCombine?: boolean;
  facts?: (password: string | null) => Promise<PdfFileFacts>;
  documents?: CombineDocumentDeps;
} = {}) {
  const engine = {
    bake: vi.fn(),
    keepPages: vi.fn(),
    fileFacts: vi.fn(async (_bytes: Uint8Array, password: string | null) => facts(password)),
    combinePdfs: vi.fn(async (sources: readonly CombineSource[]) => ({
      ok: true as const,
      bytes: Uint8Array.of(1, 2),
      pages: sources.reduce((sum, source) => sum + source.pages.length, 0),
      renamed: 0,
      bookmarks: sources.length,
    })),
  };
  const ready = {
    binding: { doc: PdfLiveChanges.load() },
    pages: NAMES.map((name) => ({ name, rotation: 0, width: 612, height: 792 })),
    bytes: 1_000,
    engine,
  } as never;
  const store = vi.fn(async () => ({ ok: true as const, documentId: 'doc-new' }));
  const open = vi.fn();
  const hook = renderHook(() =>
    usePdfCombineFiles({
      ready,
      canCombine,
      documentName: 'Contract',
      readStored: async () => STORED,
      place: { ownerId: 'ada', home: 'room', documentId: 'source' },
      store,
      open,
      documents,
      documentTabs: async () => [pdfTab],
    }),
  );
  return { ...hook, engine, store, open, documents };
}

const ids = (rows: readonly { name: string }[] | null) => rows?.map(({ name }) => name);

describe('usePdfCombineFiles', () => {
  it('is offered only to whoever may combine', () => {
    expect(setup().result.current.actions[COMBINE_FILES]).toBeDefined();
    expect(setup({ canCombine: false }).result.current.actions).toEqual({});
  });

  it('opens the list with this PDF first, every page', () => {
    const { result } = setup();
    act(() => result.current.ask());
    expect(result.current.rows).toEqual([
      expect.objectContaining({ name: 'Contract', own: true, pages: 3, size: 1_000, range: '' }),
    ]);
  });

  it('reads the files added, leaving out one that is no PDF, by its name', async () => {
    const { result, engine } = setup();
    act(() => result.current.ask());
    await act(() =>
      result.current.add([fileOf('scan.pdf'), fileOf('notes.txt', 'hello'), fileOf('more.pdf')]),
    );
    expect(ids(result.current.rows)).toEqual(['Contract', 'scan', 'more']);
    expect(result.current.problems).toEqual(['notes.txt is not a PDF.']);
    expect(result.current.said).toBe('2 files added.');
    expect(engine.fileFacts).toHaveBeenCalledTimes(2);
  });

  it('asks a protected file for its password, and reads it once given', async () => {
    const { result } = setup({
      facts: async (password) =>
        password === 'pw' ? { kind: 'read', pages: 4 } : { kind: 'locked', asks: 'open' },
    });
    act(() => result.current.ask());
    await act(() => result.current.add([fileOf('locked.pdf')]));
    const id = result.current.rows![1]!.id;
    expect(result.current.rows![1]).toMatchObject({ pages: null, lock: { asks: 'open' } });
    await act(() => result.current.unlock(id, 'wrong'));
    expect(result.current.rows![1]!.lock).toEqual({ asks: 'open', wrong: true });
    await act(() => result.current.unlock(id, 'pw'));
    expect(result.current.rows![1]).toMatchObject({ pages: 4, password: 'pw', lock: null });
  });

  it('moves and removes rows, saying each politely', async () => {
    const { result } = setup();
    act(() => result.current.ask());
    await act(() => result.current.add([fileOf('scan.pdf')]));
    const scan = result.current.rows![1]!.id;
    act(() => result.current.move(scan, -1));
    expect(ids(result.current.rows)).toEqual(['scan', 'Contract']);
    expect(result.current.said).toBe('scan moved up.');
    act(() => result.current.remove(scan));
    expect(ids(result.current.rows)).toEqual(['Contract']);
    expect(result.current.said).toBe('scan removed.');
  });

  it('combines the list as it stands, stores it beside this one and opens it', async () => {
    const { result, engine, store, open } = setup();
    act(() => result.current.ask());
    await act(() => result.current.add([fileOf('scan.pdf')]));
    act(() => result.current.range(result.current.rows![1]!.id, '2'));
    await act(() => result.current.combine());
    expect(engine.combinePdfs).toHaveBeenCalledWith(
      [
        expect.objectContaining({ bytes: STORED, pages: [0, 1, 2], title: 'Contract', own: true }),
        expect.objectContaining({ pages: [1], title: 'scan', own: false }),
      ],
      'Contract combined',
    );
    expect(store).toHaveBeenCalledWith('Contract combined', Uint8Array.of(1, 2));
    expect(open).toHaveBeenCalledWith('doc-new');
    expect(result.current.rows).toBeNull();
  });

  it('keeps the list open and says what stopped a combine', async () => {
    const { result, engine, open } = setup();
    engine.combinePdfs.mockResolvedValueOnce({ ok: false, file: 1 } as never);
    act(() => result.current.ask());
    await act(() => result.current.add([fileOf('scan.pdf')]));
    await act(() => result.current.combine());
    expect(result.current.problems).toEqual([
      "scan couldn't be combined. Remove it, or try again.",
    ]);
    expect(result.current.rows).toHaveLength(2);
    expect(open).not.toHaveBeenCalled();
  });

  it('joins a LiveDoc document written as PDF, named for it, and leaves this one out of the picker', async () => {
    const { result, engine } = setup();
    act(() => result.current.ask());
    expect(result.current.place).toEqual({ ownerId: 'ada', documentId: 'source' });
    expect(await result.current.documentTabs('roadmap')).toEqual([pdfTab]);
    await act(() => result.current.addDocument(ROADMAP, pdfTab, false));
    expect(result.current.rows![1]).toMatchObject({
      name: 'Roadmap',
      bytes: Uint8Array.of(5, 5),
      size: 2,
      pages: 2,
    });
    expect(result.current.said).toBe('1 file added.');
    expect(engine.fileFacts).toHaveBeenCalledWith(Uint8Array.of(5, 5), null);
    await act(() =>
      result.current.addDocument(ROADMAP, { id: 'flow', name: 'Overview' } as TabSummary, true),
    );
    expect(ids(result.current.rows)).toEqual(['Contract', 'Roadmap', 'Roadmap, Overview']);
  });

  it('bakes a protected PDF document once its password is given', async () => {
    const update = changedUpdate();
    const documents = documentsOf({
      loadState: vi.fn(async () => ({ update, stateVector: Uint8Array.of(0), storedFile: KEY })),
      bake: vi.fn(async (_waiting, password: string | null) =>
        password === null
          ? { ok: false as const, reason: 'password' as const }
          : { ok: true as const, bytes: Uint8Array.of(8, 8, 8, 8) },
      ),
    });
    const { result } = setup({
      documents,
      facts: async (password) =>
        password === 'pw' ? { kind: 'read', pages: 3 } : { kind: 'locked', asks: 'open' },
    });
    act(() => result.current.ask());
    await act(() => result.current.addDocument(ROADMAP, pdfTab, false));
    const id = result.current.rows![1]!.id;
    expect(result.current.rows![1]).toMatchObject({ pages: null, lock: { asks: 'open' } });
    await act(() => result.current.unlock(id, 'pw'));
    expect(documents.bake).toHaveBeenLastCalledWith(expect.objectContaining({ update }), 'pw');
    expect(result.current.rows![1]).toMatchObject({
      bytes: Uint8Array.of(8, 8, 8, 8),
      size: 4,
      pages: 3,
      password: 'pw',
      lock: null,
    });
  });

  it('removes a protected PDF document whose bake is refused once unlocked, saying so by its name', async () => {
    const update = changedUpdate();
    const documents = documentsOf({
      loadState: vi.fn(async () => ({ update, stateVector: Uint8Array.of(0), storedFile: KEY })),
      bake: vi
        .fn()
        .mockResolvedValueOnce({ ok: false, reason: 'password' })
        .mockResolvedValueOnce({ ok: false, reason: 'unwritten' }),
    });
    const { result } = setup({
      documents,
      facts: async (password) =>
        password === 'pw' ? { kind: 'read', pages: 3 } : { kind: 'locked', asks: 'open' },
    });
    act(() => result.current.ask());
    await act(() => result.current.addDocument(ROADMAP, pdfTab, false));
    await act(() => result.current.unlock(result.current.rows![1]!.id, 'pw'));
    expect(ids(result.current.rows)).toEqual(['Contract']);
    expect(result.current.problems).toEqual(["Roadmap couldn't be written as a PDF."]);
  });

  it('says a LiveDoc document that cannot be read or written, and one past the most bytes, by name', async () => {
    const unread = setup({
      documents: documentsOf({ loadState: vi.fn(async () => Promise.reject(new Error('403'))) }),
    }).result;
    act(() => unread.current.ask());
    await act(() => unread.current.addDocument(ROADMAP, pdfTab, false));
    expect(unread.current.problems).toEqual(["Roadmap couldn't be read."]);
    expect(unread.current.reading).toBe(false);

    const unwritten = setup({
      documents: documentsOf({ writeCanvas: vi.fn(async () => Promise.reject(new Error('2d'))) }),
    }).result;
    act(() => unwritten.current.ask());
    const flow = { id: 'flow', name: 'Flow' } as TabSummary;
    await act(() => unwritten.current.addDocument(ROADMAP, flow, false));
    expect(unwritten.current.problems).toEqual(["Roadmap couldn't be written as a PDF."]);

    const large = setup({
      documents: documentsOf({ readBlob: vi.fn(async () => new Uint8Array(101_000_000)) }),
    }).result;
    act(() => large.current.ask());
    await act(() => large.current.addDocument(ROADMAP, pdfTab, false));
    expect(ids(large.current.rows)).toEqual(['Contract']);
    expect(large.current.problems).toEqual([
      'Roadmap is larger than 100 MB, the most LiveDoc holds for one file.',
    ]);
  });
});

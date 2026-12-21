// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PageName, PdfLiveChanges, type OutlineItem } from '@livedoc/pdf-documents';
import { PAGES_SPLIT } from './pdf-menus';
import { PdfPageSplitsCopy } from './pdf-page-split';
import { usePdfPageSplits } from './usePdfPageSplits';

// docs/specs/035-pdf-documents/organising-pages.md "Splitting"; "Share roles".

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const NAMES = [3, 5, 8, 9].map(PageName.ofObject);
const STORED = Uint8Array.of(9);

function setup({
  canSplit = true,
  chosen = [] as PageName[],
  outline = Promise.resolve({ items: [] as OutlineItem[], cut: false }),
} = {}) {
  const engine = {
    bake: vi.fn(),
    outline: vi.fn(() => outline),
    keepPages: vi.fn(async (_bytes: Uint8Array, indexes: readonly number[]) =>
      Uint8Array.from(indexes),
    ),
  };
  const ready = {
    binding: { doc: PdfLiveChanges.load() },
    pages: NAMES.map((name) => ({ name, rotation: 0, width: 612, height: 792 })),
    engine,
  } as never;
  let made = 0;
  const store = vi.fn(async () => ({ ok: true as const, documentId: `doc-${(made += 1)}` }));
  const onProblem = vi.fn();
  const hook = renderHook(() =>
    usePdfPageSplits({
      ready,
      canSplit,
      documentName: 'Contract',
      readStored: async () => STORED,
      chosen,
      place: { ownerId: 'ada', home: 'room', documentId: 'source' },
      store,
      onProblem,
    }),
  );
  return { ...hook, engine, store, onProblem };
}

describe('usePdfPageSplits', () => {
  it('is offered only to whoever may split', () => {
    expect(setup().result.current.actions[PAGES_SPLIT]).toBeDefined();
    expect(setup({ canSplit: false }).result.current.actions).toEqual({});
  });

  it('reads the top-level bookmarks, then opens Split pages', async () => {
    const items: OutlineItem[] = [
      { title: 'Start', depth: 0, target: { kind: 'place', page: NAMES[2]!, x: null, y: null } },
    ];
    const { result } = setup({ outline: Promise.resolve({ items, cut: false }) });
    await act(() => result.current.ask());
    expect(result.current.asking).toEqual({
      count: 4,
      bookmarks: [{ page: 2, title: 'Start' }],
      after: '',
    });
  });

  it('opens without bookmarks where the outline cannot be read', async () => {
    const { result } = setup({ outline: Promise.reject(new Error('no')) });
    await act(() => result.current.ask());
    expect(result.current.asking).toEqual({ count: 4, bookmarks: [], after: '' });
  });

  it('makes the documents, the bake every live change in it, and says so', async () => {
    const { result, engine, store } = setup();
    await act(() => result.current.ask());
    let answer: string | null = 'unset';
    await act(async () => {
      answer = await result.current.split({ by: 'pages', typed: '2' });
    });
    expect(answer).toBeNull();
    expect(engine.keepPages).toHaveBeenCalledWith(STORED, [2, 3]);
    expect(store).toHaveBeenCalledWith('Contract part 2', Uint8Array.of(2, 3));
    expect(result.current.asking).toBeNull();
    expect(result.current.said).toBe('2 PDF documents made, beside this one.');
  });

  it('answers a field it cannot take under it, the dialog staying open', async () => {
    const { result, store } = setup();
    await act(() => result.current.ask());
    let answer: string | null = null;
    await act(async () => {
      answer = await result.current.split({ by: 'pages', typed: '4' });
    });
    expect(answer).toBe(PdfPageSplitsCopy.one);
    expect(result.current.asking).not.toBeNull();
    expect(store).not.toHaveBeenCalled();
  });

  it('says what stopped it, closing the dialog', async () => {
    const { result, engine, onProblem } = setup();
    engine.keepPages.mockResolvedValue(null as never);
    await act(() => result.current.ask());
    await act(async () => {
      await result.current.split({ by: 'after', typed: '1' });
    });
    expect(onProblem).toHaveBeenCalledWith(
      "These pages couldn't be made into a PDF document. Try again.",
    );
    expect(result.current.asking).toBeNull();
  });

  it('opens on the pages selected in the organise view, as After pages takes them', async () => {
    const { result } = setup({ chosen: [NAMES[2]!, NAMES[0]!, NAMES[1]!] });
    await act(() => result.current.ask());
    expect(result.current.asking?.after).toBe('1-3');
  });

  it('cancels', async () => {
    const { result } = setup();
    await act(() => result.current.ask());
    act(() => result.current.cancel());
    expect(result.current.asking).toBeNull();
  });
});

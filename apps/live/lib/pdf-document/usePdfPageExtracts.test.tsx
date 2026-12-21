// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PageName, PdfLiveChanges } from '@livedoc/pdf-documents';
import { PAGES_EXTRACT } from './pdf-menus';
import { usePdfPageExtracts } from './usePdfPageExtracts';

// docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and replacing": Extract; "Share roles".

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const NAMES = [3, 5, 8].map(PageName.ofObject);
const STORED = Uint8Array.of(9);

function setup({
  canExtract = true,
  editing = true,
  page = 0,
  chosen = [] as PageName[],
  stored = true,
} = {}) {
  const doc = PdfLiveChanges.load();
  const engine = {
    bake: vi.fn(),
    keepPages: vi.fn(async (_bytes: Uint8Array, indexes: readonly number[]) =>
      Uint8Array.from(indexes),
    ),
  };
  const ready = {
    binding: { doc },
    pages: NAMES.map((name) => ({ name, rotation: 0, width: 612, height: 792 })),
    engine,
  } as never;
  let made = 0;
  const store = vi.fn(async () => ({ ok: true as const, documentId: `doc-${(made += 1)}` }));
  const remove = vi.fn();
  const open = vi.fn();
  const onProblem = vi.fn();
  const hook = renderHook(() =>
    usePdfPageExtracts({
      ready,
      canExtract,
      editing,
      page,
      chosen,
      documentName: 'Contract',
      readStored: stored ? async () => STORED : null,
      place: { ownerId: 'ada', home: 'room', documentId: 'source' },
      store,
      remove,
      open,
      onProblem,
    }),
  );
  return { ...hook, engine, store, remove, open, onProblem };
}

describe('usePdfPageExtracts', () => {
  it('offers Extract to whoever may extract, with the stored file at hand', () => {
    expect(setup().result.current.actions[PAGES_EXTRACT]).toBeDefined();
    expect(setup({ canExtract: false }).result.current.actions).toEqual({});
    expect(setup({ stored: false }).result.current.actions).toEqual({});
  });

  it('opens Extract pages on the page in view, deletable for an Editor in Editing', () => {
    const { result } = setup({ page: 1 });
    act(() => result.current.actions[PAGES_EXTRACT]!.run());
    expect(result.current.asking).toEqual({
      indexes: [1],
      names: [NAMES[1]],
      all: false,
      deletable: true,
    });
  });

  it('opens on the pages selected, in the live order; a Participant may not delete them', () => {
    const { result } = setup({ chosen: [NAMES[2]!, NAMES[0]!, NAMES[1]!], editing: false });
    act(() => result.current.ask());
    expect(result.current.asking).toMatchObject({
      indexes: [0, 1, 2],
      all: true,
      deletable: false,
    });
  });

  it('opens the one document made, the bake every live change in it', async () => {
    const { result, engine, store, open } = setup({ page: 2 });
    act(() => result.current.ask());
    await act(() => result.current.extract('one', false));
    // The live changes are none, so the bake is the stored file as it is (saving.md "An unchanged file").
    expect(engine.keepPages).toHaveBeenCalledWith(STORED, [2]);
    expect(store).toHaveBeenCalledWith('Contract, page 3', Uint8Array.of(2));
    expect(open).toHaveBeenCalledWith('doc-1');
    expect(result.current.asking).toBeNull();
    expect(result.current.busy).toBe(false);
  });

  it('says several documents made, the view staying here', async () => {
    const { result, open } = setup({ chosen: [NAMES[0]!, NAMES[1]!] });
    act(() => result.current.ask());
    await act(() => result.current.extract('each', false));
    expect(open).not.toHaveBeenCalled();
    expect(result.current.said).toBe('2 PDF documents made, beside this one.');
  });

  it('deletes the pages after, by Delete’s own path, and stays here', async () => {
    const { result, remove, open } = setup({ chosen: [NAMES[1]!] });
    act(() => result.current.ask());
    await act(() => result.current.extract('one', true));
    expect(remove).toHaveBeenCalledWith([NAMES[1]]);
    expect(open).not.toHaveBeenCalled();
    expect(result.current.said).toBe('“Contract, page 2” made, beside this one.');
  });

  it('deletes nothing where every page is extracted, or for a Participant', async () => {
    const all = setup({ chosen: [...NAMES] });
    act(() => all.result.current.ask());
    await act(() => all.result.current.extract('one', true));
    expect(all.remove).not.toHaveBeenCalled();
    const participant = setup({ editing: false });
    act(() => participant.result.current.ask());
    await act(() => participant.result.current.extract('one', true));
    expect(participant.remove).not.toHaveBeenCalled();
  });

  it('says what refused an extract, deleting nothing', async () => {
    const { result, engine, remove, onProblem } = setup();
    engine.keepPages.mockResolvedValue(null as never);
    act(() => result.current.ask());
    await act(() => result.current.extract('one', true));
    expect(onProblem).toHaveBeenCalledWith(
      "These pages couldn't be made into a PDF document. Try again.",
    );
    expect(remove).not.toHaveBeenCalled();
  });

  it('cancels', () => {
    const { result } = setup();
    act(() => result.current.ask());
    act(() => result.current.cancel());
    expect(result.current.asking).toBeNull();
  });
});

// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PageName, PdfLiveChanges } from '@livedoc/pdf-documents';
import { PAGES_MOVE } from './pdf-menus';
import { pdfUndo } from './pdf-undo';
import { usePdfPageMoves } from './usePdfPageMoves';

// docs/specs/035-pdf-documents/organising-pages.md "Keyboard and accessibility": Move to…; "The organise view": the
// Pages menu takes the selection while the organise view is open.

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const NAMES = [3, 5, 8, 9].map(PageName.ofObject);

function readyOf() {
  const doc = PdfLiveChanges.load();
  const ready = {
    binding: { doc },
    undo: pdfUndo(doc),
    storedFile: `blob-${Math.random()}`,
    storedPages: NAMES,
    pages: NAMES.map((name) => ({ name })),
  } as never;
  return { ready, order: () => PdfLiveChanges.pageOrder(doc, NAMES) };
}

describe('usePdfPageMoves', () => {
  it('asks Move to… for the page in view where none is selected', () => {
    const { ready, order } = readyOf();
    const { result } = renderHook(() =>
      usePdfPageMoves({ ready, editing: true, page: 1, onLanded: vi.fn() }),
    );
    act(() => result.current.actions[PAGES_MOVE]!.run());
    expect(result.current.asking).toEqual({ pages: [NAMES[1]], from: 1 });
    let said: string | null = null;
    act(() => void (said = result.current.moveTo(9)));
    expect(said).toBe('There is no page 9. This PDF has 4 pages.');
    act(() => void result.current.moveTo(4));
    expect(order()).toEqual([NAMES[0], NAMES[2], NAMES[3], NAMES[1]]);
    expect(result.current.said).toBe('Page moved to the end.');
  });

  it('moves the pages selected, in their order, by Move to…', () => {
    const { ready, order } = readyOf();
    const onLanded = vi.fn();
    const { result } = renderHook(() =>
      usePdfPageMoves({ ready, editing: true, page: 0, onLanded, chosen: [NAMES[2]!, NAMES[3]!] }),
    );
    act(() => result.current.actions[PAGES_MOVE]!.run());
    expect(result.current.asking).toEqual({ pages: [NAMES[2], NAMES[3]], from: 2 });
    act(() => void result.current.moveTo(1));
    expect(order()).toEqual([NAMES[2], NAMES[3], NAMES[0], NAMES[1]]);
    expect(result.current.said).toBe('2 pages moved to the start.');
    expect(onLanded).toHaveBeenCalledWith(NAMES[2]);
  });

  it('asks for any pages named, as the organise view’s toolbar does', () => {
    const { ready } = readyOf();
    const { result } = renderHook(() =>
      usePdfPageMoves({ ready, editing: true, page: 0, onLanded: vi.fn() }),
    );
    act(() => result.current.ask([NAMES[3]!]));
    expect(result.current.asking).toEqual({ pages: [NAMES[3]], from: 3 });
  });

  it('offers nothing outside Editing', () => {
    const { ready } = readyOf();
    const { result } = renderHook(() =>
      usePdfPageMoves({ ready, editing: false, page: 0, onLanded: vi.fn() }),
    );
    expect(result.current.actions).toEqual({});
  });
});

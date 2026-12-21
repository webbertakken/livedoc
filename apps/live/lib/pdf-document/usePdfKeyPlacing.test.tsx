// @vitest-environment jsdom
// docs/specs/035-pdf-documents/accessibility.md "Keyboard alone": Placing by keyboard. Enter on the pages, with a
// tool in hand that places by a press, places on the page in view; a mark made is selected with Select in hand; Insert
// text waits for the text caret; Enter on a control keeps its own meaning; a page not yet drawn places nothing.
// "Telemetry and observability": [pdf] placed-by-key, [pdf] placed-by-key-refused.
import { act, renderHook } from '@testing-library/react';
import type { KeyboardEvent } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { debugLog } from '@/lib/debug-log';
import type { PdfPageTool } from './usePdfMarkTools';
import { caretSpot, placesByKey, usePdfKeyPlacing } from './usePdfKeyPlacing';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const pages = document.createElement('div');
const button = document.createElement('button');

function enter(target: EventTarget, extra: Partial<KeyboardEvent<HTMLElement>> = {}) {
  const preventDefault = vi.fn();
  return {
    event: {
      key: 'Enter',
      target,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      preventDefault,
      ...extra,
    } as unknown as KeyboardEvent<HTMLElement>,
    preventDefault,
  };
}

function placing(inHand: PdfPageTool = 'stamp', marking = true) {
  const pickTool = vi.fn();
  const hook = renderHook(() => usePdfKeyPlacing({ marking, inHand, page: 1, pages, pickTool }));
  return { hook, pickTool };
}

beforeEach(() => vi.mocked(debugLog).mockClear());

describe('placesByKey', () => {
  it('names the tools that place by a press, and never Insert text or a drawing tool', () => {
    const placing: PdfPageTool[] = ['stamp', 'sign', 'note', 'pinned', 'text', 'callout'];
    for (const tool of [...placing, 'fill-tick', 'fill-text'] as PdfPageTool[])
      expect(placesByKey(tool)).toBe(true);
    const not: PdfPageTool[] = ['select', 'insert', 'highlight', 'drawing', 'rectangle', 'erase'];
    for (const tool of not) expect(placesByKey(tool)).toBe(false);
  });
});

describe('usePdfKeyPlacing', () => {
  it('places on the page in view by Enter on the pages, then selects the mark made with Select', async () => {
    const { hook, pickTool } = placing();
    const first = vi.fn(() => Promise.resolve('m-0'));
    const inView = vi.fn(() => Promise.resolve('m-1'));
    act(() => {
      hook.result.current.keys.register(0, first);
      hook.result.current.keys.register(1, inView);
    });
    const { event, preventDefault } = enter(pages);
    let taken = false;
    await act(async () => {
      taken = hook.result.current.onKey(event);
    });
    expect(taken).toBe(true);
    expect(preventDefault).toHaveBeenCalled();
    expect(first).not.toHaveBeenCalled();
    expect(inView).toHaveBeenCalledOnce();
    expect(debugLog).toHaveBeenCalledWith('[pdf] placed-by-key tool=stamp page=2 at=centre');
    expect(pickTool).toHaveBeenCalledWith('select');
    expect(hook.result.current.keys.focusing).toEqual({ page: 1, id: 'm-1' });
    act(() => hook.result.current.keys.focused());
    expect(hook.result.current.keys.focusing).toBeNull();
  });

  it('keeps the tool where nothing is made: a draft or a box opened for typing', async () => {
    const { hook, pickTool } = placing('note');
    act(() => hook.result.current.keys.register(1, () => Promise.resolve(null)));
    await act(async () => {
      hook.result.current.onKey(enter(pages).event);
    });
    expect(pickTool).not.toHaveBeenCalled();
    expect(hook.result.current.keys.focusing).toBeNull();
  });

  it('leaves Enter to a control, to a modifier, to Insert text, and outside Reviewing', () => {
    const placer = vi.fn(() => Promise.resolve('m'));
    const cases = [
      { hook: placing().hook, event: enter(button).event },
      { hook: placing().hook, event: enter(pages, { shiftKey: true }).event },
      { hook: placing().hook, event: enter(pages, { key: 'a' }).event },
      { hook: placing('insert').hook, event: enter(pages).event },
      { hook: placing('select').hook, event: enter(pages).event },
      { hook: placing('stamp', false).hook, event: enter(pages).event },
    ];
    for (const { hook, event } of cases) {
      act(() => hook.result.current.keys.register(1, placer));
      expect(hook.result.current.onKey(event)).toBe(false);
    }
    expect(placer).not.toHaveBeenCalled();
  });

  it('places nothing on a page not drawn yet, and says so', () => {
    const { hook, pickTool } = placing();
    act(() => hook.result.current.keys.register(1, () => null));
    expect(hook.result.current.onKey(enter(pages).event)).toBe(true);
    expect(debugLog).toHaveBeenCalledWith('[pdf] placed-by-key-refused reason=not_drawn page=2');
    act(() => hook.result.current.keys.register(1, null));
    expect(hook.result.current.onKey(enter(pages).event)).toBe(true);
    expect(debugLog).toHaveBeenCalledTimes(2);
    expect(pickTool).not.toHaveBeenCalled();
  });

  it('selects a mark placed into a signature field by its control', () => {
    const { hook, pickTool } = placing('sign');
    act(() => hook.result.current.keys.placed(2, 'm-2'));
    expect(pickTool).toHaveBeenCalledWith('select');
    expect(hook.result.current.keys.focusing).toEqual({ page: 2, id: 'm-2' });
  });
});

// "Placing by keyboard": Enter places at the text caret where one is placed, on its page.
describe('placing at the text caret', () => {
  it('places on the caret’s page at the middle of its drawn line', async () => {
    const { hook } = placing();
    const inView = vi.fn(() => Promise.resolve('m-1'));
    const caretPage = vi.fn((_at?: { x: number; y: number }) => Promise.resolve('m-0'));
    act(() => {
      hook.result.current.keys.register(0, caretPage);
      hook.result.current.keys.register(1, inView);
    });
    const spot = caretSpot({ page: 0, at: 3, quad: [99, 708, 101, 708, 99, 700, 101, 700] });
    expect(spot).toEqual({ page: 0, at: { x: 100, y: 704 } });
    await act(async () => {
      hook.result.current.onKey(enter(pages).event, spot);
    });
    expect(inView).not.toHaveBeenCalled();
    expect(caretPage).toHaveBeenCalledWith({ x: 100, y: 704 });
    expect(debugLog).toHaveBeenCalledWith('[pdf] placed-by-key tool=stamp page=1 at=caret');
    expect(hook.result.current.keys.focusing).toEqual({ page: 0, id: 'm-0' });
  });

  it('has no place where no caret is placed, or none is drawn', () => {
    expect(caretSpot(null)).toBeNull();
    expect(caretSpot({ page: 0, at: 0, quad: null })).toBeNull();
  });
});

// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import type { DragEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { PageName } from '@livedoc/pdf-documents';
import { PAGE_DRAG, PAGES_DRAG, readPagesDrag, usePdfPageDrag } from './usePdfPageDrag';

// docs/specs/035-pdf-documents/organising-pages.md "Moving and duplicating": a thumbnail dragged to a gap, shown by a
// line, moves its page there, ⌥ copies; a drag from another PDF document lands as a paste from it does.

const NAMES = [3, 5].map(PageName.ofObject);
const HELD = {
  id: 'drag',
  op: 'cut',
  from: { ownerId: 'ada', documentId: 'contract', tabId: 'pdf', shareCode: null, name: 'Contract' },
  pages: [NAMES[0]],
  copyOut: true,
};

/** A drag event over a thumbnail whose box runs from 0 to 100 down the column. */
const dragAt = (clientY: number, data: Partial<DataTransfer>, altKey = false) =>
  ({
    clientY,
    clientX: 0,
    altKey,
    preventDefault: vi.fn(),
    dataTransfer: { dropEffect: 'none', ...data },
    currentTarget: { getBoundingClientRect: () => ({ top: 0, height: 100, left: 0, width: 50 }) },
  }) as unknown as DragEvent<HTMLElement>;

describe('usePdfPageDrag', () => {
  it('moves a thumbnail dragged down the column to the gap below the middle of another', () => {
    const onMove = vi.fn();
    const { result } = renderHook(() => usePdfPageDrag({ onMove, axis: 'y' }));
    const setData = vi.fn();
    act(() => result.current.startDrag([NAMES[0]!], dragAt(0, { setData })));
    expect(setData).toHaveBeenCalledWith(PAGE_DRAG, NAMES[0]);
    expect(setData).not.toHaveBeenCalledWith(PAGES_DRAG, expect.anything());
    act(() => result.current.dragOver(dragAt(80, {}), 1));
    expect(result.current.gap).toBe(2);
    act(() => result.current.drop(dragAt(80, {})));
    expect(onMove).toHaveBeenCalledWith([NAMES[0]], 2);
    expect(result.current.gap).toBeNull();
  });

  it('takes pages from another document only where they are carried and a drop is taken', () => {
    const onDropPages = vi.fn();
    const { result } = renderHook(() => usePdfPageDrag({ onDropPages, axis: 'y' }));
    const carried = { types: [PAGES_DRAG], getData: () => JSON.stringify(HELD) };
    act(() => result.current.dragOver(dragAt(10, { types: ['Files'] }), 0));
    expect(result.current.gap).toBeNull();
    act(() => result.current.dragOver(dragAt(10, carried), 0));
    expect(result.current.gap).toBe(0);
    act(() => result.current.drop(dragAt(10, carried)));
    expect(onDropPages).toHaveBeenCalledWith(HELD, 0, false);
    act(() => result.current.dragOver(dragAt(10, carried), 0));
    act(() => result.current.drop(dragAt(10, { types: [PAGES_DRAG], getData: () => '{bad' })));
    expect(onDropPages).toHaveBeenCalledTimes(1);
  });

  it('reads no pages from a drag that carries none', () => {
    expect(readPagesDrag({ getData: () => '' })).toBeNull();
    expect(readPagesDrag({ getData: () => JSON.stringify(HELD) })).toEqual(HELD);
  });
});

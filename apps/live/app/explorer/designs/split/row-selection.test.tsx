// @vitest-environment jsdom

// docs/specs/013-workspace/explorer-designs.md "Split", "The list": a check box says what is ticked, from the first one.
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { usePaneSelection } from '../../usePaneSelection';
import type { PaneDocument } from '../../views';
import { rowSelection } from './row-selection';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const DOCUMENTS = ['a', 'b', 'c'].map((id) => ({ id }) as PaneDocument);

function setUp() {
  const { result } = renderHook(() => usePaneSelection('all', DOCUMENTS));
  const row = (id: string) =>
    rowSelection(result.current.selectionFor(id), result.current.selection.picked);
  const ticked = () => DOCUMENTS.map((d) => d.id).filter((id) => row(id).selected);
  return { row, ticked };
}

describe('rowSelection', () => {
  it('ticks the first document whose check box is pressed', () => {
    const { row, ticked } = setUp();
    act(() => row('b').toggle('Pointer'));
    expect(ticked()).toEqual(['b']);
    act(() => row('b').toggle('Pointer'));
    expect(ticked()).toEqual([]);
  });

  it('ticks nothing for a press on a row, which shows its document', () => {
    const { row, ticked } = setUp();
    act(() => row('a').only());
    expect(ticked()).toEqual([]);
    expect(row('b').anySelected).toBe(false);
  });

  it('ticks the document shown when its own check box is pressed', () => {
    const { row, ticked } = setUp();
    act(() => row('a').only());
    act(() => row('a').toggle('Pointer'));
    expect(ticked()).toEqual(['a']);
    act(() => row('a').toggle('Keyboard'));
    expect(ticked()).toEqual([]);
  });

  it('takes the document shown along when another is ticked', () => {
    const { row, ticked } = setUp();
    act(() => row('a').only());
    act(() => row('c').toggle('Pointer'));
    expect(ticked()).toEqual(['a', 'c']);
  });
});

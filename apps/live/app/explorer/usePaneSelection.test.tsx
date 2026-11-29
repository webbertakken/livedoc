// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PaneDocument } from './views';
import { ENTRY_ATTRIBUTE } from './useExplorerSelection';

const drop = vi.hoisted(() => ({
  value: null as null | { arrivals: { seq: number; placeKey: string; ids: string[] } | null },
}));
vi.mock('./file-drop/FileDropContext', () => ({ useFileDrop: () => drop.value }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const { usePaneSelection } = await import('./usePaneSelection');

// docs/specs/013-workspace/explorer-selection.md: the pane's selection, what a drag of a selected document carries,
// Clear that keeps the keyboard in the list, and the arrivals of a drop selected where they landed.

const doc = (id: string, extra: Partial<PaneDocument> = {}) =>
  ({ id, name: id, ownerId: 'owner-1', ...extra }) as PaneDocument;

afterEach(() => {
  cleanup();
  drop.value = null;
  document.body.innerHTML = '';
});

const render = (documents: PaneDocument[], placeKey = 'all') =>
  renderHook(({ docs }) => usePaneSelection(placeKey, docs), { initialProps: { docs: documents } });

describe('usePaneSelection', () => {
  it('lets a selected document carry the whole selection on a drag, and an unselected one only itself', () => {
    const hook = render([doc('a'), doc('b'), doc('c')]);
    act(() => hook.result.current.selection.select(['a', 'b']));
    const { selectionFor } = hook.result.current;
    expect(selectionFor('a').together.map((d) => d.id)).toEqual(['a', 'b']);
    expect(selectionFor('c').together).toEqual([]);
    expect(hook.result.current.sharedInSelection).toBe(false);
  });

  it('drags only the one dragged when a document shared with the reader is selected', () => {
    const shared = doc('s', { shared: { ownerName: 'Ada' } as PaneDocument['shared'] });
    const hook = render([doc('a'), shared]);
    act(() => hook.result.current.selection.select(['a', 's']));
    expect(hook.result.current.sharedInSelection).toBe(true);
    expect(hook.result.current.selectionFor('a').together).toEqual([]);
  });

  it("hands each entry its gestures on the pane's selection", () => {
    const hook = render([doc('a'), doc('b'), doc('c')]);
    act(() => hook.result.current.selectionFor('b').only());
    act(() => hook.result.current.selectionFor('a').toggle('Pointer'));
    expect(hook.result.current.selection.ids).toEqual(['a', 'b']);
    act(() => hook.result.current.selectionFor('a').only());
    act(() => hook.result.current.selectionFor('c').range('Pointer'));
    expect(hook.result.current.selection.ids).toEqual(['a', 'b', 'c']);
    act(() => hook.result.current.selectionFor('a').only());
    act(() => hook.result.current.selectionFor('a').rangeTo('b', 'Keyboard'));
    expect(hook.result.current.selection.ids).toEqual(['a', 'b']);
    expect(hook.result.current.selectionFor('a').anySelected).toBe(true);
  });

  it('carries nothing along for a selection of one', () => {
    const hook = render([doc('a'), doc('b')]);
    act(() => hook.result.current.selection.select(['a']));
    expect(hook.result.current.selectionFor('a').together).toEqual([]);
  });

  it('clears and puts focus on the first selected document, in list order', () => {
    document.body.innerHTML = `<div ${ENTRY_ATTRIBUTE}="a"><a href="/document/a">a</a></div>`;
    const hook = render([doc('a'), doc('b')]);
    act(() => hook.result.current.selection.select(['b', 'a']));
    act(() => hook.result.current.clearSelection());
    expect(hook.result.current.selection.size).toBe(0);
    expect(document.activeElement?.getAttribute('href')).toBe('/document/a');
  });

  it('clears an empty selection without moving focus', () => {
    const hook = render([doc('a')]);
    act(() => hook.result.current.clearSelection());
    expect(document.activeElement).toBe(document.body);
  });

  it('selects the arrivals of a drop once, and only where they landed', () => {
    drop.value = { arrivals: { seq: 1, placeKey: 'all', ids: ['a', 'b'] } };
    const hook = render([doc('a'), doc('b')]);
    expect(hook.result.current.selection.ids).toEqual(['a', 'b']);
    act(() => hook.result.current.selection.clear());
    hook.rerender({ docs: [doc('a'), doc('b')] });
    expect(hook.result.current.selection.size).toBe(0);

    drop.value = { arrivals: { seq: 2, placeKey: 'folder:f1', ids: ['a'] } };
    hook.rerender({ docs: [doc('a'), doc('b')] });
    expect(hook.result.current.selection.size).toBe(0);
  });
});

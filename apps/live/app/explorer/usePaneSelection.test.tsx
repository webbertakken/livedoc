// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PaneDocument } from './views';
import { ENTRY_ATTRIBUTE } from './useExplorerSelection';

type Arrivals = { seq: number; placeKey: string; droppedOn: string; ids: string[] };
const drop = vi.hoisted(() => ({
  value: null as null | {
    arrivals: Arrivals | null;
    claimArrivals: (seq: number, act: 'select' | 'follow') => boolean;
  },
}));
// The page's claim, as useFileDropController keeps it: once per batch for each act.
const withArrivals = (arrivals: Arrivals) => {
  const claimed = { select: 0, follow: 0 };
  drop.value = {
    arrivals,
    claimArrivals: (seq, act) => {
      if (seq <= claimed[act]) return false;
      claimed[act] = seq;
      return true;
    },
  };
  return drop.value;
};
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

const render = (documents: PaneDocument[], placeKey = 'all', follow?: () => void) =>
  renderHook(({ docs, place }) => usePaneSelection(place, docs, follow), {
    initialProps: { docs: documents, place: placeKey },
  });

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

  // docs/specs/013-workspace/explorer-file-drop.md "After the drop": arrivals kept in This Browser are followed there.
  it('follows arrivals kept in This Browser once, from the place they were dropped on', () => {
    withArrivals({ seq: 1, placeKey: 'offline', droppedOn: 'all', ids: ['a'] });
    const follow = vi.fn();
    const mine = render([doc('x')], 'all', follow);
    expect(follow).toHaveBeenCalledOnce();
    expect(mine.result.current.selection.size).toBe(0);

    // This Browser's pane selects them; coming back to My Documents never follows the batch again.
    const there = render([doc('a')], 'offline', follow);
    expect(there.result.current.selection.ids).toEqual(['a']);
    render([doc('x')], 'all', follow);
    expect(follow).toHaveBeenCalledOnce();
  });

  it('stays where it is when the person moved on before the batch was done', () => {
    withArrivals({ seq: 1, placeKey: 'offline', droppedOn: 'all', ids: ['a'] });
    const follow = vi.fn();
    render([doc('x')], 'folder:f1', follow);
    render([doc('x')], 'all');
    expect(follow).not.toHaveBeenCalled();
  });

  it('selects the arrivals of a drop once, and only where they landed', () => {
    const page = withArrivals({ seq: 1, placeKey: 'all', droppedOn: 'all', ids: ['a', 'b'] });
    const hook = render([doc('a'), doc('b')]);
    expect(hook.result.current.selection.ids).toEqual(['a', 'b']);
    act(() => hook.result.current.selection.clear());
    hook.rerender({ docs: [doc('a'), doc('b')], place: 'all' });
    expect(hook.result.current.selection.size).toBe(0);
    // A pane drawn again never selects the same batch twice.
    hook.unmount();
    expect(render([doc('a'), doc('b')]).result.current.selection.size).toBe(0);

    page.arrivals = { seq: 2, placeKey: 'folder:f1', droppedOn: 'folder:f1', ids: ['a'] };
    const other = render([doc('a'), doc('b')]);
    expect(other.result.current.selection.size).toBe(0);
  });
});

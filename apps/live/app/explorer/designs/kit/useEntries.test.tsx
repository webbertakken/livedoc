// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { EntrySelection } from '../../entry-selection';
import type { PaneModel } from '../../usePaneModel';
import type { PaneDocument } from '../../views';
import { useEntries } from './useEntries';

// docs/specs/013-workspace/explorer-designs.md "Split": choosing a document redraws two rows, never the list.
const doc = (id: string) => ({ id, name: id, savedAt: 1 }) as PaneDocument;
const [a, b] = [doc('a'), doc('b')];

/** The view as the pane binds it anew on every draw: new functions each time, over what is selected then. */
function view(selected: string[] = [], over: object = {}) {
  const selectionFor = (id: string): EntrySelection => ({
    selected: selected.includes(id),
    anySelected: selected.length > 0,
    only: () => {},
    toggle: () => {},
    range: () => {},
    rangeTo: () => {},
    together: [],
  });
  return {
    ownerId: 'me',
    renamingDocumentId: null,
    isSelected: (id: string) => selected.includes(id),
    selectionFor,
    favouriteIds: new Set<string>(),
    recentExcludedIds: [],
    onStartRenameDocument: () => {},
    onDeleteDocument: () => {},
    ...over,
  } as unknown as PaneModel['documentViewProps'];
}
const draw = (first = view()) =>
  renderHook(({ shown }) => useEntries(shown), { initialProps: { shown: first } });

describe('useEntries', () => {
  it('keeps an entry through a draw that changes nothing it shows', () => {
    const { result, rerender } = draw();
    const before = result.current(a);
    rerender({ shown: view() });
    expect(result.current(a)).toBe(before);
  });

  it('changes the entries a selection moved between, and no other', () => {
    const { result, rerender } = draw(view(['a']));
    const c = doc('c');
    const before = [a, b, c].map(result.current);
    rerender({ shown: view(['b']) });
    const after = [a, b, c].map(result.current);
    expect(after.map((entry, i) => entry === before[i])).toEqual([false, false, true]);
    expect(after.map((entry) => entry.selected)).toEqual([false, true, false]);
  });

  it.each([
    ['its document', view(), { ...a, name: 'renamed' }],
    ['its star', view([], { favouriteIds: new Set(['a']) }), a],
    ['its rename field', view([], { renamingDocumentId: 'a' }), a],
  ])('changes an entry with %s', (_what, shown, document) => {
    const { result, rerender } = draw();
    const before = result.current(a);
    rerender({ shown });
    expect(result.current(document)).not.toBe(before);
  });

  it('does what the newest draw would do, from an entry kept since the first', () => {
    const [then, now, pick] = [vi.fn(), vi.fn(), vi.fn()];
    const { result, rerender } = draw(view([], { onDeleteDocument: then }));
    const kept = result.current(a);
    const latest = view([], { onDeleteDocument: now });
    rerender({
      shown: { ...latest, selectionFor: (id) => ({ ...latest.selectionFor(id), toggle: pick }) },
    });
    expect(result.current(a)).toBe(kept);
    kept.onDelete();
    kept.selection!.toggle('Pointer');
    expect(then).not.toHaveBeenCalled();
    expect(now).toHaveBeenCalledExactlyOnceWith('a');
    expect(pick).toHaveBeenCalledExactlyOnceWith('Pointer');
  });
});

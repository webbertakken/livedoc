'use client';

// The Explorer's selection (docs/specs/013-workspace/explorer-selection.md): held by the page for the place in view,
// of the documents it lists. Pointer and keyboard gestures change it; Escape, a click on empty space, or another place
// clears it.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExplorerSelection } from '@/lib/explorer-selection/explorer-selection';
import { track } from '@/lib/telemetry';

/** The attribute every document row and card carries, naming its document: a click inside one is no empty space. */
export const ENTRY_ATTRIBUTE = 'data-explorer-document';
/** The attribute the main pane carries: a click in it on no document and no control clears the selection. */
export const PANE_ATTRIBUTE = 'data-explorer-pane';

// What a click lands on that is no empty space: a document, or a control that acts (on the selection, it may be).
const NOT_EMPTY = `[${ENTRY_ATTRIBUTE}], button, a, input, select, textarea, [role="menu"], [role="dialog"]`;

/** Whether a click on `target` is a click on the pane's empty space. */
export function isEmptySpace(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    !!target.closest(`[${PANE_ATTRIBUTE}]`) &&
    !target.closest(NOT_EMPTY)
  );
}

// Where Ctrl/Cmd+A selects every document: focus in the pane, and not in a field that takes the keys itself.
function selectsAllHere(target: EventTarget | null): boolean {
  if (!(target instanceof Element) || !target.closest(`[${PANE_ATTRIBUTE}]`)) return false;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return false;
  if (target instanceof HTMLInputElement) return target.type === 'checkbox';
  return !(target as HTMLElement).isContentEditable;
}

/** How a selection of two or more was made, for its telemetry. */
export type SelectionVia = 'Drop' | 'Pointer' | 'Keyboard';

export type ExplorerSelectionHandle = {
  isSelected: (id: string) => boolean;
  /** How many listed documents are selected. */
  size: number;
  /** The selected documents still listed, in list order. */
  ids: readonly string[];
  /** Whether it was picked by a check box, a key, a modifier or a drop: a press selects a document on its way. */
  picked: boolean;
  select: (ids: Iterable<string>, via?: SelectionVia) => void;
  only: (id: string) => void;
  toggle: (id: string, via: SelectionVia) => void;
  range: (id: string, via: SelectionVia) => void;
  clear: () => void;
};

export function useExplorerSelection(
  placeKey: string,
  listedIds: readonly string[] = [],
): ExplorerSelectionHandle {
  const [state, setState] = useState<{
    placeKey: string;
    selection: ExplorerSelection;
    via?: SelectionVia;
  }>(() => ({ placeKey, selection: ExplorerSelection.empty() }));
  // Another place starts with nothing selected; derived during render, so no stale frame shows the old selection.
  const selection = state.placeKey === placeKey ? state.selection : ExplorerSelection.empty();
  if (state.placeKey !== placeKey) setState({ placeKey, selection });
  const listed = useRef(listedIds);
  // A document that leaves the list leaves the selection, so it comes back unselected; one not listed yet (a drop's
  // arrival) stays.
  useEffect(() => {
    const now = new Set(listedIds);
    const gone = listed.current.filter((id) => !now.has(id));
    listed.current = listedIds;
    if (gone.length > 0)
      setState((s) => {
        const kept = ExplorerSelection.without(s.selection, gone);
        return kept === s.selection ? s : { ...s, selection: kept };
      });
  }, [listedIds]);

  // Every change goes through here, saying how it was made.
  const change = useCallback(
    (next: (s: ExplorerSelection) => ExplorerSelection, via?: SelectionVia) =>
      setState((s) => ({ placeKey: s.placeKey, selection: next(s.selection), via })),
    [],
  );

  const select = useCallback(
    (ids: Iterable<string>, via?: SelectionVia) => change(() => ExplorerSelection.of(ids), via),
    [change],
  );
  const only = useCallback((id: string) => change(() => ExplorerSelection.only(id)), [change]);
  const toggle = useCallback(
    (id: string, via: SelectionVia) => change((s) => ExplorerSelection.toggle(s, id), via),
    [change],
  );
  const range = useCallback(
    (id: string, via: SelectionVia) =>
      change((s) => ExplorerSelection.range(s, id, listed.current), via),
    [change],
  );
  const clear = useCallback(
    () =>
      setState((s) =>
        ExplorerSelection.size(s.selection) === 0
          ? s
          : { ...s, selection: ExplorerSelection.clear() },
      ),
    [],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === 'Escape') return clear();
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
        if (listed.current.length === 0 || !selectsAllHere(event.target)) return;
        event.preventDefault();
        change((s) => ExplorerSelection.all(s, listed.current), 'Keyboard');
      }
    };
    const onClick = (event: MouseEvent) => {
      if (isEmptySpace(event.target)) clear();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('click', onClick);
    };
  }, [clear, change]);

  // A selection that reaches two documents counts once, by how it got there.
  const size = ExplorerSelection.listed(selection, listedIds).length;
  const before = useRef(size);
  const { via } = state;
  useEffect(() => {
    if (via && before.current < 2 && size >= 2) track('Explorer', 'Selected', `Selection.${via}`);
    before.current = size;
  }, [size, via]);

  return useMemo(() => {
    const ids = ExplorerSelection.listed(selection, listedIds);
    return {
      isSelected: (id: string) => ExplorerSelection.has(selection, id),
      size: ids.length,
      ids,
      picked: ids.length > 0 && via !== undefined,
      select,
      only,
      toggle,
      range,
      clear,
    };
  }, [selection, listedIds, via, select, only, toggle, range, clear]);
}

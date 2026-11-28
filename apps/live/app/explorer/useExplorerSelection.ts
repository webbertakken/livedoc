'use client';

// The Explorer's selection (docs/specs/013-workspace/explorer-selection.md): held by the page for the place in view;
// Escape, a click on empty space, or another place clears it.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ExplorerSelection } from '@/lib/explorer-selection/explorer-selection';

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

export type ExplorerSelectionHandle = {
  isSelected: (id: string) => boolean;
  size: number;
  ids: readonly string[];
  select: (ids: Iterable<string>) => void;
  clear: () => void;
};

export function useExplorerSelection(placeKey: string): ExplorerSelectionHandle {
  const [state, setState] = useState(() => ({ placeKey, selection: ExplorerSelection.empty() }));
  // Another place starts with nothing selected; derived during render, so no stale frame shows the old selection.
  const selection = state.placeKey === placeKey ? state.selection : ExplorerSelection.empty();
  if (state.placeKey !== placeKey) setState({ placeKey, selection });

  const select = useCallback(
    (ids: Iterable<string>) => setState({ placeKey, selection: ExplorerSelection.of(ids) }),
    [placeKey],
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
      if (event.key === 'Escape' && !event.defaultPrevented) clear();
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
  }, [clear]);

  return useMemo(
    () => ({
      isSelected: (id: string) => ExplorerSelection.has(selection, id),
      size: ExplorerSelection.size(selection),
      ids: ExplorerSelection.ids(selection),
      select,
      clear,
    }),
    [selection, select, clear],
  );
}

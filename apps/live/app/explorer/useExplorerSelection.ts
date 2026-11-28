'use client';

// The Explorer's selection (docs/specs/013-workspace/explorer-selection.md): held by the page for the place in view;
// Escape, a click on empty space, or another place clears it.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ExplorerSelection } from '@/lib/explorer-selection/explorer-selection';

/** The attribute every document row and card carries, naming its document: a click inside one is no empty space. */
export const ENTRY_ATTRIBUTE = 'data-explorer-document';

export type ExplorerSelectionHandle = {
  isSelected: (id: string) => boolean;
  size: number;
  ids: readonly string[];
  select: (ids: Iterable<string>) => void;
  clear: () => void;
  /** Spread on the pane: a click that lands on no document clears the selection. */
  onPaneClick: (event: React.MouseEvent) => void;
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
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [clear]);

  return useMemo(
    () => ({
      isSelected: (id: string) => ExplorerSelection.has(selection, id),
      size: ExplorerSelection.size(selection),
      ids: ExplorerSelection.ids(selection),
      select,
      clear,
      onPaneClick: (event: React.MouseEvent) => {
        const { target } = event;
        if (!(target instanceof Element) || !target.closest(`[${ENTRY_ATTRIBUTE}]`)) clear();
      },
    }),
    [selection, select, clear],
  );
}

'use client';

// The Explorer pane's part in the selection (docs/specs/013-workspace/explorer-selection.md): the selection of the
// place in view, what each listed document can do to it, Clear that keeps the keyboard in the list, the arrivals of a
// drop of files selected where they landed, and what a drag of a selected document carries along.
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { isInThisBrowser } from '@/lib/document-space';
import { useFileDrop } from './file-drop/FileDropContext';
import { THIS_BROWSER_PLACE_KEY } from './file-drop/file-drop-words';
import { debugLog } from '@/lib/debug-log';
import { ENTRY_ATTRIBUTE, useExplorerSelection } from './useExplorerSelection';
import type { EntrySelection } from './entry-selection';
import type { PaneDocument } from './views';

export function usePaneSelection(
  placeKey: string,
  documents: readonly PaneDocument[],
  /** Moves to This Browser, where arrivals kept in this browser are listed. */
  followToThisBrowser?: () => void,
) {
  const listedIds = useMemo(() => documents.map((d) => d.id), [documents]);
  const selection = useExplorerSelection(placeKey, listedIds);
  const fileDrop = useFileDrop();
  const arrivals = fileDrop?.arrivals ?? null;
  const claimArrivals = fileDrop?.claimArrivals;
  const selectArrivals = selection.select;
  // What each listed document can do to the selection (explorer-selection.md "Selecting").
  const anySelected = selection.size > 0;
  const selectedDocuments = useMemo(
    () => documents.filter((d) => selection.isSelected(d.id)),
    [selection, documents],
  );
  const sharedInSelection = selectedDocuments.some((d) => d.shared);
  // A drag of a selected document carries them all (explorer-selection.md "Acting on the selection"), unless one was
  // shared with the reader: then it carries only itself.
  const together = useMemo(
    () =>
      selectedDocuments.length < 2 || sharedInSelection
        ? []
        : selectedDocuments.map((d) => ({ id: d.id, localOnly: isInThisBrowser(d) })),
    [selectedDocuments, sharedInSelection],
  );
  const selectionFor = useCallback(
    (id: string): EntrySelection => ({
      selected: selection.isSelected(id),
      anySelected,
      only: () => selection.only(id),
      toggle: (via) => selection.toggle(id, via),
      range: (via) => selection.range(id, via),
      rangeTo: (other, via) => selection.range(other, via),
      together: selection.isSelected(id) ? together : [],
    }),
    [selection, anySelected, together],
  );
  // Clear keeps the keyboard in the list: focus goes to the first document that was selected.
  const clearSelection = useCallback(() => {
    const first = selection.ids[0];
    selection.clear();
    if (first)
      document
        .querySelector<HTMLElement>(
          `[${ENTRY_ATTRIBUTE}="${CSS.escape(first)}"] a[href^="/document/"]`,
        )
        ?.focus();
  }, [selection]);
  // Each batch once, by its sequence number, and only where it landed. A batch kept in This Browser, landing while
  // the place it was dropped on is in view, takes the Explorer there, whose pane then selects it.
  // The claim is the page's, not this pane's: the pane drawn again after a move never acts on the batch twice.
  const follow = useRef(followToThisBrowser);
  useEffect(() => {
    follow.current = followToThisBrowser;
  });
  useEffect(() => {
    if (!arrivals || !claimArrivals) return;
    if (arrivals.placeKey === placeKey) {
      if (claimArrivals(arrivals.seq, 'select')) selectArrivals(arrivals.ids, 'Drop');
      return;
    }
    const kept = arrivals.placeKey === THIS_BROWSER_PLACE_KEY && arrivals.droppedOn === placeKey;
    if (!kept || !follow.current || !claimArrivals(arrivals.seq, 'follow')) return;
    debugLog(`[explorer-file-drop] follow to=this-browser count=${arrivals.ids.length}`);
    follow.current();
  }, [arrivals, placeKey, selectArrivals, claimArrivals]);

  return { selection, selectionFor, clearSelection, sharedInSelection };
}

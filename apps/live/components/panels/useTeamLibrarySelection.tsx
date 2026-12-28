'use client';

// The Explorer's selection over the documents in a team page's card (docs/specs/013-workspace/explorer-selection.md
// "The model"): its bar, what each document can do to it, and the card kept in step with what the Explorer then moves.
import { useEffect, useMemo, useRef } from 'react';
import { useOptionalExplorer } from '@/app/explorer/ExplorerContext';
import { SelectionBar } from '@/app/explorer/SelectionBar';
import { usePaneSelection } from '@/app/explorer/usePaneSelection';
import type { PaneDocument } from '@/app/explorer/views';

type Placed = { id: string; folderId: string | null };

const placementOf = (documents: readonly Placed[]): string =>
  documents
    .map((d) => `${d.id}:${d.folderId ?? ''}`)
    .sort()
    .join(' ');

export function useTeamLibrarySelection({
  teamId,
  folderId,
  visible,
  library,
}: {
  teamId: string;
  /** The folder the card shows, or null at the team's root. */
  folderId: string | null;
  /** The documents listed, in their order. */
  visible: readonly PaneDocument[];
  library: { documents: readonly Placed[]; refresh: () => unknown };
}) {
  const explorer = useOptionalExplorer();
  const { selection, selectionFor, clearSelection, sharedInSelection } = usePaneSelection(
    `team-library:${teamId}:${folderId ?? ''}`,
    visible,
  );

  // A drop and the bar move through the Explorer, whose lists follow; the card reads the library itself, so it reads
  // it again when they tell of a move it has not seen.
  const swept = explorer?.teamDocuments;
  const placement = useMemo(
    () => placementOf((swept ?? []).filter((d) => d.team.id === teamId)),
    [swept, teamId],
  );
  const latest = useRef(library);
  useEffect(() => {
    latest.current = library;
  });
  const seen = useRef(placement);
  useEffect(() => {
    if (seen.current === placement) return;
    seen.current = placement;
    if (placementOf(latest.current.documents) !== placement) void latest.current.refresh();
  }, [placement]);

  const bar =
    explorer && selection.size > 1 ? (
      <SelectionBar
        count={selection.size}
        sharedInSelection={sharedInSelection}
        onMove={(anchor) => explorer.openMovePickerForDocuments(selection.ids, anchor)}
        onTrash={() => {
          const ids = selection.ids;
          selection.clear();
          void explorer.deleteDocuments(ids);
        }}
        onClear={clearSelection}
      />
    ) : null;
  return { bar, isSelected: selection.isSelected, selectionFor };
}

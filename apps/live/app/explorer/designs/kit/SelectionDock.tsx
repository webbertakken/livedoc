'use client';

import { useExplorer } from '../../ExplorerContext';
import { SelectionBar } from '../../SelectionBar';
import type { PaneModel } from '../../usePaneModel';

/** The selection's bar (docs/specs/013-workspace/explorer-selection.md), docked over the list so nothing moves for it. */
export function SelectionDock({ pane }: { pane: PaneModel }) {
  const { deleteDocuments, openMovePickerForDocuments } = useExplorer();
  const { selection } = pane;
  if (selection.size < 2) return null;
  return (
    <div className="design-dock pointer-events-none fixed inset-x-0 bottom-[var(--design-floor,1rem)] z-[var(--z-chrome)] flex justify-center px-4 max-sm:bottom-20">
      <div className="pointer-events-auto w-full max-w-md rounded-surface bg-white shadow-xl *:mb-0! dark:bg-slate-900">
        <SelectionBar
          count={selection.size}
          sharedInSelection={pane.sharedInSelection}
          onMove={(anchor) => openMovePickerForDocuments(selection.ids, anchor)}
          onTrash={() => {
            const ids = selection.ids;
            selection.clear();
            void deleteDocuments(ids);
          }}
          onClear={pane.clearSelection}
        />
      </div>
    </div>
  );
}

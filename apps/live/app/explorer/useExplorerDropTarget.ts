'use client';

import { useDocumentDropTarget } from '@/components/panels/useDocumentDropTarget';
import { debugLog } from '@/lib/debug-log';
import { isInThisBrowser } from '@/lib/document-space';
import { useOptionalExplorer } from './ExplorerContext';
import type { ExplorerStateValue } from './useExplorerState';
import { planDocumentDrop, type DropPlace } from './document-drop';
import { useFileDrop } from './file-drop/FileDropContext';

// Dropped documents moved to `to`, as the move picker moves them: one alone, or a selection dragged together as
// one batch (docs/specs/013-workspace/explorer-selection.md "Acting on the selection"). Nothing for a row it cannot
// find or one already there.
export function moveDroppedDocuments(
  explorer: Pick<
    ExplorerStateValue,
    'documents' | 'teamDocuments' | 'moveDocumentTo' | 'moveDocumentsTo'
  >,
  ids: readonly string[],
  to: DropPlace,
): void {
  const { documents, teamDocuments } = explorer;
  const moving = ids.filter((id) => {
    const team = teamDocuments.find((d) => d.id === id);
    const own = team ? null : documents.find((d) => d.id === id);
    if (!team && !own) {
      // Shared-with-you rows are never drag sources; anything else unknown is a stale row.
      console.warn(`[explorer-drop] unknown document=${id}; nothing moved`);
      return false;
    }
    const from: DropPlace = team
      ? { teamId: team.team.id, folderId: team.folderId }
      : { teamId: null, folderId: own!.folderId };
    const plan = planDocumentDrop({ from, to, localOnly: own ? isInThisBrowser(own) : false });
    debugLog(
      `[explorer-drop] ${plan} document=${id} to=${to.teamId ? 'team' : 'personal'}:${to.folderId ? 'folder' : 'root'}`,
    );
    return plan === 'move';
  });
  if (ids.length > 1) {
    debugLog(
      `[explorer-selection] action=drag count=${ids.length} refused=${ids.length - moving.length}`,
    );
  }
  if (moving.length === 1) explorer.moveDocumentTo(moving[0]!, to);
  else if (moving.length > 1) void explorer.moveDocumentsTo(moving, to);
}

// What the drop zone calls a place: the folder by its name, else where a drop on the root is kept.
const placeLabel = (explorer: ExplorerStateValue, folderId: string | null, root: string) =>
  folderId ? (explorer.folders.find((f) => f.id === folderId)?.name ?? 'this folder') : root;

// A place on the Explorer page that takes a dragged document (docs/specs/013-workspace/folders.md
// "Drag-and-drop"): a sidebar folder, My Documents, a team or team folder, a folder row or card in
// the pane. The move goes through the move picker's own path (`moveDocumentTo`), so a drop and a
// pick land identically: optimistic update, rollback and telemetry (`Document·Moved`, `Team·…`).
// `onLongHover` opens or closes an expandable row while a drag rests on it. Outside the Explorer
// page (no ExplorerContext) the place takes no drops.
export function useExplorerDropTarget(to: DropPlace, opts: { onLongHover?: () => void } = {}) {
  const explorer = useOptionalExplorer();

  // Files from the computer land only in the person's own places, where they may add (explorer-file-drop.md "Where it
  // lands"): My Documents and its folders, never a team's.
  const files = useFileDrop();
  const takesFiles = !!explorer && !!files && to.teamId === null;

  return useDocumentDropTarget(
    explorer ? (ids) => moveDroppedDocuments(explorer, ids, to) : undefined,
    {
      onLongHover: opts.onLongHover,
      ...(takesFiles
        ? {
            onDropFiles: (dropped: File[]) =>
              files.drop(dropped, to.folderId ? { folderId: to.folderId } : {}, 'folder'),
            onFilesHover: (over: boolean) =>
              files.setHovered(over ? placeLabel(explorer, to.folderId, files.rootLabel) : null),
          }
        : {}),
      // A team's library lives on the server: no drop for a document only in this browser.
      refuseLocalOnly: to.teamId !== null,
    },
  );
}

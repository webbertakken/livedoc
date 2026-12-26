'use client';

import { useExplorer } from '../../ExplorerContext';
import { NewDocumentButton } from '../../new-document/NewDocumentButton';
import type { PaneModel } from '../../usePaneModel';
import { useTeamFolderId } from './useDesignList';

/** New, in a design's bar: a document in the place shown, and a folder where folders live, the person's or a team's. */
export function BarNew({ pane }: { pane: PaneModel }) {
  const { selected, createFolder, createTeamFolder } = useExplorer();
  const teamFolderId = useTeamFolderId();
  if (!pane.newDocumentPlace) return null;
  const inFolder = selected.kind === 'folder' || teamFolderId !== null;
  const newFolder =
    selected.kind === 'team'
      ? () => void createTeamFolder(selected.id, teamFolderId)
      : () => void createFolder(selected.kind === 'folder' ? selected.id : null);
  return (
    <NewDocumentButton
      place={pane.newDocumentPlace}
      onCreateFolder={pane.offers.newFolder || selected.kind === 'team' ? newFolder : undefined}
      folderLabel={inFolder ? 'New Subfolder' : 'New Folder'}
    />
  );
}

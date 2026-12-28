'use client';

import { useExplorerDesign } from '../designs/explorer-design';
import { useExplorer } from '../ExplorerContext';
import { paneHeaderActions } from '../pane-header-actions';
import { useTeamPlace } from '../team-place';
import { VIEW_TITLES } from '../view-titles';

/** A new folder in the place shown, as every control that makes one offers it. */
export type NewFolderHere = {
  /** Where it is made: a menu with nothing else in it takes this name. */
  place: { id: string; name: string };
  label: 'New Folder' | 'New Subfolder';
  create: () => void;
};

/** What a new folder is called in a folder, or at the root of a space. */
export const newFolderLabel = (inFolder: boolean): NewFolderHere['label'] =>
  inFolder ? 'New Subfolder' : 'New Folder';

/**
 * The new folder the Explorer's own list takes (docs/specs/013-workspace/folders.md "The place's own menu"): in
 * Documents, a folder, or a team. None where it would not show once made: a view the app gathers, a list the filters
 * narrow, or a team's own page, whose documents have a list and an offer of their own.
 */
export function useNewFolderHere(): NewFolderHere | null {
  const { selected, lensResult, folderById, teams, teamFolders, createFolder, createTeamFolder } =
    useExplorer();
  const classic = useExplorerDesign() === 'classic';
  const { teamFolderId, teamPage } = useTeamPlace();
  if (lensResult.active) return null;
  if (selected.kind === 'team') {
    if (classic || teamPage) return null;
    const place = teamFolderId
      ? teamFolders.find((f) => f.id === teamFolderId)
      : teams.find((t) => t.id === selected.id);
    if (!place) return null;
    return {
      place: { id: place.id, name: place.name },
      label: newFolderLabel(teamFolderId !== null),
      create: () => void createTeamFolder(selected.id, teamFolderId),
    };
  }
  if (!paneHeaderActions(selected.kind).newFolder) return null;
  if (selected.kind !== 'folder')
    return {
      place: { id: 'my-documents', name: VIEW_TITLES.all },
      label: newFolderLabel(false),
      create: () => void createFolder(null),
    };
  const folder = folderById.get(selected.id);
  if (!folder) return null;
  return {
    place: { id: folder.id, name: folder.name },
    label: newFolderLabel(true),
    create: () => void createFolder(folder.id),
  };
}

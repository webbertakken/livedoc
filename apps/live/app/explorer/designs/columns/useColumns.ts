'use client';

// The columns on screen (docs/specs/013-workspace/explorer-designs.md "Columns"): the place, then one for each folder
// opened in it, each with its own folders and documents.
import { useMemo } from 'react';
import { useExplorer } from '../../ExplorerContext';
import { SIDEBAR_LABELS } from '../../sidebar/sidebar-structure';
import type { PaneDocument } from '../../views';
import type { DesignList, ListedFolder } from '../kit/useDesignList';
import { useOpenTeamFolder } from '../useOpenTeamFolder';

export type FolderColumn = {
  key: string;
  title: string;
  folders: ListedFolder[];
  documents: PaneDocument[];
  /** The folder opened in this column, whose own column follows. */
  openFolderId: string | null;
  /** Makes this the last column. */
  open: () => void;
};

/** The columns of a space, or null when the place is one list with no folders to open in it. */
export function useFolderColumns(
  list: DesignList,
  /** The folder picked in the menu, whose own column comes first; none starts at the space. */
  from: string | null,
): FolderColumn[] | null {
  const {
    selected,
    folderById,
    childrenByParent,
    documentsByFolder,
    teams,
    teamFolders,
    teamDocuments,
    go,
  } = useExplorer();
  const openTeamFolder = useOpenTeamFolder();
  const columns = useMemo(() => {
    if (list.narrowed) return null;
    if (selected.kind === 'all' || selected.kind === 'folder') {
      const chain: (string | null)[] = [];
      const seen = new Set<string>();
      let id: string | null = selected.kind === 'folder' ? selected.id : null;
      while (id && !seen.has(id)) {
        seen.add(id);
        chain.unshift(id);
        id = folderById.get(id)?.parentId ?? null;
      }
      chain.unshift(null);
      return chain.map((folderId, i): FolderColumn => ({
        key: folderId ?? 'root',
        title: folderId ? (folderById.get(folderId)?.name ?? 'Folder') : SIDEBAR_LABELS.myDocuments,
        folders: (childrenByParent.get(folderId) ?? []).map((f) => ({
          id: f.id,
          name: f.name,
          count:
            (documentsByFolder.get(f.id)?.length ?? 0) + (childrenByParent.get(f.id)?.length ?? 0),
          latest: [],
          open: () => go({ kind: 'folder', id: f.id }),
          teamId: null,
          own: f,
        })),
        documents: documentsByFolder.get(folderId) ?? [],
        openFolderId: chain[i + 1] ?? null,
        open: () => go(folderId ? { kind: 'folder', id: folderId } : { kind: 'all' }),
      }));
    }
    if (selected.kind !== 'team' || list.teamPage) return null;
    const teamId = selected.id;
    const mine = teamFolders.filter((f) => f.teamId === teamId);
    const docs = teamDocuments
      .filter((d) => d.team.id === teamId)
      .sort((a, b) => b.savedAt - a.savedAt);
    const chain: (string | null)[] = [];
    const seen = new Set<string>();
    let id = list.teamFolderId;
    while (id && !seen.has(id)) {
      seen.add(id);
      chain.unshift(id);
      const at: string = id;
      id = mine.find((f) => f.id === at)?.parentId ?? null;
    }
    chain.unshift(null);
    return chain.map((folderId, i): FolderColumn => ({
      key: folderId ?? teamId,
      title: folderId
        ? (mine.find((f) => f.id === folderId)?.name ?? 'Folder')
        : (teams.find((t) => t.id === teamId)?.name ?? 'Team'),
      folders: mine
        .filter((f) => f.parentId === folderId)
        .map((f) => ({
          id: f.id,
          name: f.name,
          count:
            docs.filter((d) => d.folderId === f.id).length +
            mine.filter((k) => k.parentId === f.id).length,
          latest: [],
          open: () => openTeamFolder(teamId, f.id),
          teamId,
          own: null,
        })),
      documents: docs.filter((d) => d.folderId === folderId),
      openFolderId: chain[i + 1] ?? null,
      open: () => (folderId ? openTeamFolder(teamId, folderId) : go({ kind: 'team', id: teamId })),
    }));
  }, [
    list.narrowed,
    list.teamPage,
    list.teamFolderId,
    selected,
    folderById,
    childrenByParent,
    documentsByFolder,
    teams,
    teamFolders,
    teamDocuments,
    go,
    openTeamFolder,
  ]);
  // The menu already shows the folders above the one picked in it.
  return useMemo(() => {
    const at = from === null || !columns ? 0 : columns.findIndex((c) => c.key === from);
    return at > 0 ? columns!.slice(at) : columns;
  }, [columns, from]);
}

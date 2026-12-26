'use client';

// One folder in a drawn design, whatever it looks like: where it opens, its menu, marks and rename field, the drop that
// files a document in it, and, for the person's own, its drag to the Trash.
import type { ReactNode } from 'react';
import { folderDragProps } from '@/components/panels/explorer-drag-mime';
import { DefaultFolderMarker } from '@/components/placement/DefaultFolderMarker';
import { FolderSyncMarker } from '@/components/placement/FolderSyncMarker';
import { EllipsisTriggerButton } from '@/components/primitives/EllipsisTriggerButton';
import { InlineRenameInput } from '@/components/primitives/InlineRenameInput';
import { useRowMenu } from '@/components/primitives/useRowMenu';
import { useExplorer } from '../../ExplorerContext';
import { FolderActionsMenu } from '../../folder-actions-menu';
import { menuHandlers } from '../../folder-menu-handlers';
import { useExplorerDropTarget } from '../../useExplorerDropTarget';
import type { ListedFolder } from './useDesignList';

export function useDesignFolder(folder: Pick<ListedFolder, 'id' | 'name' | 'teamId' | 'own'>): {
  root: Record<string, unknown>;
  isDragOver: boolean;
  /** The rename field in the name's place, while the folder is being renamed. */
  rename: ReactNode | null;
  /** What it is besides a folder, after its name: a default for new documents, synced to a reMarkable. */
  marks: ReactNode | null;
  menuButton: ReactNode;
  menu: ReactNode;
} {
  const {
    renamingFolderId,
    setRenamingFolderId,
    commitRenameFolder,
    folderActions,
    teamFolderActions,
  } = useExplorer();
  const { own, teamId } = folder;
  const renaming = renamingFolderId === folder.id;
  const menu = useRowMenu({ disabled: renaming });
  const actions = () =>
    own
      ? folderActions(own, menu.triggerRef.current)
      : teamId
        ? teamFolderActions({ id: folder.id, name: folder.name, teamId })
        : null;
  const offered = menu.open ? actions() : null;
  const drop = useExplorerDropTarget({ teamId: folder.teamId, folderId: folder.id });
  return {
    root: {
      ...drop.handlers,
      onContextMenu: menu.onContextMenu,
      ...(own ? folderDragProps(own, renaming) : {}),
    },
    isDragOver: drop.isDragOver,
    rename: renaming ? (
      <InlineRenameInput
        initial={folder.name}
        ariaLabel={`Rename ${folder.name}`}
        onCommit={(name) => commitRenameFolder(folder.id, name)}
        onCancel={() => setRenamingFolderId(null)}
        className="min-w-0 flex-1 rounded-control border border-brand-500 bg-white px-1 py-0 text-body text-slate-900 dark:bg-slate-900 dark:text-slate-100"
      />
    ) : null,
    marks: renaming ? null : (
      <>
        <DefaultFolderMarker folderId={folder.id} />
        <FolderSyncMarker folderId={folder.id} />
      </>
    ),
    menuButton: renaming ? null : (
      <EllipsisTriggerButton {...menu.triggerProps} reveal label={`Menu for ${folder.name}`} />
    ),
    menu: offered ? (
      <FolderActionsMenu
        folder={folder}
        anchor={menu.triggerRef.current}
        onClose={menu.close}
        {...menuHandlers(offered)}
      />
    ) : null,
  };
}

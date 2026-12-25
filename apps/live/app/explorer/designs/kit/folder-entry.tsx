'use client';

// One folder in a drawn design, whatever it looks like: where it opens, its menu, marks and rename field when it is the
// person's own, the drop that files a document in it, and its own drag to the Trash.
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
  const { renamingFolderId, setRenamingFolderId, commitRenameFolder, folderActions } =
    useExplorer();
  const renaming = folder.own !== null && renamingFolderId === folder.id;
  const menu = useRowMenu({ disabled: renaming || folder.own === null });
  const drop = useExplorerDropTarget({ teamId: folder.teamId, folderId: folder.id });
  return {
    root: {
      ...drop.handlers,
      ...(folder.own
        ? { onContextMenu: menu.onContextMenu, ...folderDragProps(folder.own, renaming) }
        : {}),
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
    marks:
      folder.own && !renaming ? (
        <>
          <DefaultFolderMarker folderId={folder.id} />
          <FolderSyncMarker folderId={folder.id} />
        </>
      ) : null,
    menuButton:
      folder.own && !renaming ? (
        <EllipsisTriggerButton {...menu.triggerProps} reveal label={`Menu for ${folder.name}`} />
      ) : null,
    menu:
      folder.own && menu.open ? (
        <FolderActionsMenu
          folder={folder.own}
          anchor={menu.triggerRef.current}
          onClose={menu.close}
          {...menuHandlers(folderActions(folder.own, menu.triggerRef.current))}
        />
      ) : null,
  };
}

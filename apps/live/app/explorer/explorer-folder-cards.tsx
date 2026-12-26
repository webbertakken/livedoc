'use client';

// The Explorer card grid's folders (docs/specs/013-workspace/folder-tiles.md): a compact tile each, a folder glyph and
// the name in one bar, four to a document card's height, opening on a click and taking drops.

import { EllipsisTriggerButton } from '@/components/primitives/EllipsisTriggerButton';
import { CountBadge } from '@livedoc/ui';
import { useRowMenu } from '@/components/primitives/useRowMenu';
import { InlineRenameInput } from '@/components/primitives/InlineRenameInput';
import { FolderActionsMenu } from './folder-actions-menu';
import { FolderSolidIcon } from '@/components/primitives/explorer-icons';
import type { Folder } from '@/lib/api-client';
import type { FolderActionBundle } from './explorer-view-props';
import { menuHandlers } from './folder-menu-handlers';
import { DefaultFolderMarker } from '@/components/placement/DefaultFolderMarker';
import { FolderSyncMarker } from '@/components/placement/FolderSyncMarker';
import { DROP_TARGET_RING } from '@/components/panels/useDocumentDropTarget';
import { folderDragProps } from '@/components/panels/explorer-drag-mime';
import { useExplorerDropTarget } from './useExplorerDropTarget';

// A folder tile's bar (folder-tiles.md "The tile"): 52 px, so four and their gaps make about one document card.
const FOLDER_TILE =
  'group relative flex h-13 items-center gap-1 rounded-surface border border-slate-200 bg-white pr-2 shadow-sm transition hover:border-brand-300 hover:shadow dark:border-slate-700 dark:bg-slate-800 dark:hover:border-brand-500/50';

// The folder glyph that makes a tile read as a folder, in the brand ink: brand-700 in light, as every brand ink.
function FolderTileGlyph() {
  return (
    <span
      aria-hidden
      className="flex shrink-0 text-brand-700 dark:text-brand-300 [&_svg]:size-icon-title"
    >
      <FolderSolidIcon open={false} />
    </span>
  );
}

export function FolderCard({
  folder,
  childCount,
  renaming,
  onOpen,
  onCommitRename,
  onCancelRename,
  getActions,
}: {
  folder: Folder;
  childCount: number;
  renaming: boolean;
  onOpen: () => void;
  onCommitRename: (name: string) => void;
  onCancelRename: () => void;
  getActions: (anchor: HTMLElement | null) => FolderActionBundle;
}) {
  const menu = useRowMenu({ disabled: renaming });
  // A document or files dragged onto any part of the tile drop into this folder (docs/specs/013-workspace/folders.md).
  const drop = useExplorerDropTarget({ teamId: folder.teamId ?? null, folderId: folder.id });
  return (
    <div
      className={`${FOLDER_TILE} ${drop.isDragOver ? DROP_TARGET_RING : ''}`}
      onContextMenu={menu.onContextMenu}
      {...drop.handlers}
      // One of the reader's own folders drags to the sidebar's Trash (explorer-structure.md "Dragging to the Trash").
      {...folderDragProps(folder, renaming)}
    >
      {renaming ? (
        <div className="flex min-w-0 flex-1 items-center gap-3 pl-3">
          <FolderTileGlyph />
          <InlineRenameInput
            initial={folder.name}
            ariaLabel={`Rename ${folder.name}`}
            onCommit={onCommitRename}
            onCancel={onCancelRename}
            className="min-w-0 flex-1 rounded-control border border-brand-300 bg-white px-1 py-0 text-body text-slate-900 dark:border-brand-500/50 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>
      ) : (
        // The whole bar but the menu opens it: one button, its name holding the visible name (WCAG 2.5.3).
        <button
          type="button"
          onClick={onOpen}
          onDoubleClick={onOpen}
          aria-label={`Open folder ${folder.name}`}
          className="flex min-w-0 flex-1 items-center gap-3 self-stretch rounded-l-surface pl-3 text-left text-body text-slate-900 transition hover:text-brand-700 dark:text-slate-100 dark:hover:text-brand-300"
        >
          <FolderTileGlyph />
          <span className="truncate">{folder.name}</span>
          {childCount > 0 ? <CountBadge count={childCount} className="shrink-0" /> : null}
          <DefaultFolderMarker folderId={folder.id} />
          <FolderSyncMarker folderId={folder.id} />
        </button>
      )}
      {renaming ? null : (
        <EllipsisTriggerButton
          {...menu.triggerProps}
          tuck
          label={`Menu for folder ${folder.name}`}
        />
      )}
      {menu.open ? (
        <FolderActionsMenu
          folder={folder}
          anchor={menu.triggerRef.current}
          onClose={menu.close}
          {...menuHandlers(getActions(menu.triggerRef.current))}
        />
      ) : null}
    </div>
  );
}

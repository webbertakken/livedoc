'use client';

// The one folder actions menu (docs/specs/013-workspace/folders.md): the Explorer page's rows, cards
// and sidebar tree, and the floating Explorer panel's personal and team
// trees all open this. Same shape as the document menu in
// document-row-shared.tsx: a header naming the folder, full-width rows
// with the icon on the left, Delete last under its own separator.
//
// Every verb is optional and a row only renders when its handler is
// passed, so a surface that can't offer one (the panel's team tree can't
// rename or delete a team folder) simply leaves it out rather than
// showing a row that does nothing.

import { CloseIcon } from '@livedoc/ui';
import {
  FolderOutlineIcon,
  OpenIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from '@/components/primitives/explorer-icons';
import {
  MenuActionRow,
  MenuGroupSeparator,
  MenuHeader,
  PortalMenu,
} from '@/components/primitives/PortalMenu';
import { UseAsDefaultMenu } from '@/components/placement/UseAsDefaultMenu';
import { SyncToRemarkableRow } from '@/components/placement/SyncToRemarkableRow';
import type { DefaultFolderMenu } from '@/hooks/persistence/useDefaultFolderMenus';

export function FolderActionsMenu({
  folder,
  anchor,
  at,
  onClose,
  onShowInExplorer,
  onRename,
  onNewSubfolder,
  newFolderLabel = 'New Subfolder',
  onMove,
  onDelete,
  onRemoveFromTimeline,
  defaults,
  syncToRemarkable,
}: {
  folder: { id: string; name: string };
  anchor: HTMLElement | null;
  // Where the pointer opened it, for a menu no control stands for (the place a list shows).
  at?: { x: number; y: number };
  onClose: () => void;
  // Jump to this folder's page in the full Explorer. Offered by the
  // floating panel (which is a compact view of the same library); the
  // Explorer page itself leaves it out, since you are already there.
  onShowInExplorer?: () => void;
  onRename?: () => void;
  onNewSubfolder?: () => void;
  // "New Folder" at the root of a space, which is no folder.
  newFolderLabel?: string;
  onMove?: () => void;
  onDelete?: () => void;
  // Timeline only (docs/specs/013-workspace/timeline.md §2.9): take THIS card off the reader's feed.
  // Says nothing about the folder, so it sits apart from Delete.
  onRemoveFromTimeline?: () => void;
  // "Use as Default for" (docs/specs/013-workspace/default-folders.md): the reader's default
  // folders, checked for this folder (or for Documents). Absent until the defaults load, and
  // on a folder the reader may not file into.
  defaults?: DefaultFolderMenu;
  // "Sync to reMarkable" (docs/specs/020-import-export/remarkable-import.md "Folders that sync to the tablet"): offered
  // on the reader's own folders only, by the reader who may set it; absent on a team's folder and Documents.
  syncToRemarkable?: { ownerId: string };
}) {
  // Run a verb, then close: every row does this, so it's one wrapper.
  const then = (fn: () => void) => () => {
    fn();
    onClose();
  };
  const verbs = [
    onRename,
    onNewSubfolder,
    onMove,
    defaults,
    syncToRemarkable,
    onRemoveFromTimeline,
  ].some(Boolean);
  return (
    <PortalMenu anchor={anchor} at={at} placement="below" onClose={onClose}>
      <MenuHeader title={folder.name} />
      {onShowInExplorer ? (
        <>
          <MenuActionRow
            icon={<OpenIcon />}
            label="Show in Explorer"
            onClick={then(onShowInExplorer)}
          />
          {verbs || onDelete ? <MenuGroupSeparator /> : null}
        </>
      ) : null}
      {onRename ? (
        <MenuActionRow icon={<PencilIcon size={12} />} label="Rename" onClick={then(onRename)} />
      ) : null}
      {onNewSubfolder ? (
        <MenuActionRow icon={<PlusIcon />} label={newFolderLabel} onClick={then(onNewSubfolder)} />
      ) : null}
      {onMove ? (
        <MenuActionRow icon={<FolderOutlineIcon />} label="Change Folder" onClick={then(onMove)} />
      ) : null}
      {defaults ? <UseAsDefaultMenu menu={defaults} /> : null}
      {syncToRemarkable ? (
        <SyncToRemarkableRow
          folder={folder}
          ownerId={syncToRemarkable.ownerId}
          onChosen={onClose}
        />
      ) : null}
      {onRemoveFromTimeline ? (
        <MenuActionRow
          icon={<CloseIcon size={11} />}
          label="Remove from Timeline"
          onClick={then(onRemoveFromTimeline)}
        />
      ) : null}
      {onDelete ? (
        <>
          {verbs ? <MenuGroupSeparator /> : null}
          <MenuActionRow icon={<TrashIcon size={12} />} label="Delete" onClick={then(onDelete)} />
        </>
      ) : null}
    </PortalMenu>
  );
}

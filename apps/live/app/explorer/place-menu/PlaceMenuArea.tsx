'use client';

// The menu of the place a list shows (docs/specs/013-workspace/folders.md "The place's own menu"): a right-click on
// nothing in particular, or on the column headers, offers a new folder right there. One area round every design and
// view, so none of them can miss it or say it differently.
import { useCallback, useState, type MouseEvent, type ReactNode } from 'react';
import { track } from '@/lib/telemetry';
import { FolderActionsMenu } from '../folder-actions-menu';
import { isPlaceMenuSpot } from './place-menu-spot';
import type { NewFolderHere } from './useNewFolderHere';

export function PlaceMenuArea({
  newFolder,
  children,
}: {
  /** None where no folder can be made: the browser's own menu opens. */
  newFolder: NewFolderHere | null;
  children: ReactNode;
}) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const close = useCallback(() => setAt(null), []);
  const onContextMenu = (e: MouseEvent) => {
    if (!newFolder || e.defaultPrevented || !isPlaceMenuSpot(e.target, e.currentTarget)) return;
    e.preventDefault();
    setAt({ x: e.clientX, y: e.clientY });
  };
  return (
    <div className="contents" onContextMenu={onContextMenu}>
      {children}
      {at && newFolder ? (
        <FolderActionsMenu
          folder={newFolder.place}
          anchor={null}
          at={at}
          onClose={close}
          newFolderLabel={newFolder.label}
          onNewSubfolder={() => {
            track('Explorer', 'Used', 'PlaceMenuNewFolder');
            newFolder.create();
          }}
        />
      ) : null}
    </div>
  );
}

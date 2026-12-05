'use client';

import { MenuCheckRow } from '@/components/primitives/MenuCheckRow';
import { useFolderSync, useSetFolderRemarkableSync } from '@/hooks/persistence/useFolderSync';
import { RemarkableSyncIcon } from './RemarkableSyncIcon';

// "Sync to reMarkable" (docs/specs/020-import-export/remarkable-import.md "Folders that sync to the tablet"): a
// checkable row of the folder menu, between Use as Default for and Delete. Checked when the folder's own setting is on;
// checked and unavailable, under the words "Synced through <folder>", when a folder above it carries the setting, since
// a folder inside a synced one cannot be set off alone. A folder the page's list does not hold has no row.
export function SyncToRemarkableRow({
  folder,
  ownerId,
  onChosen,
}: {
  folder: { id: string };
  ownerId: string;
  /** The menu closes on a choice, as every row of it. */
  onChosen: () => void;
}) {
  const sync = useFolderSync(folder.id);
  const set = useSetFolderRemarkableSync(ownerId);
  if (!sync) return null;
  const through = sync.source && sync.source.id !== folder.id ? sync.source.name : null;
  return (
    <MenuCheckRow
      label="Sync to reMarkable"
      hint={through === null ? undefined : `Synced through ${through}`}
      icon={<RemarkableSyncIcon size={14} solid={sync.own} />}
      checked={sync.source !== null}
      disabled={through !== null}
      onToggle={() => {
        set(folder.id, !sync.own);
        onChosen();
      }}
    />
  );
}

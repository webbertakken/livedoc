'use client';

// A team's folders in the Explorer's own lists (docs/specs/013-workspace/team-shared-documents.md "What everyone can
// do"): any joined member may make, rename, move and delete them, as on the team's page.
import { useTeamFolderWrites } from '@/hooks/persistence/useTeamFolderWrites';
import type { DefaultFolderMenu } from '@/hooks/persistence/useDefaultFolderMenus';
import type { TeamFolderRow } from '@/hooks/persistence/useTeamLibrariesSweep';
import type { ConfirmOptions } from '@/hooks/ui/useConfirm';
import { folderDeleteConfirmation } from '@/lib/folder-delete-confirmation';
import { folderDefaultKeys } from '@/lib/placement-defaults/default-destination';
import { placementDefaultsSnapshot } from '@/lib/placement-defaults/placement-defaults-store';
import type { FolderActionBundle } from './explorer-view-props';
import { teamFolderPath } from './routes';

export type TeamFolderSubject = Pick<TeamFolderRow, 'id' | 'name' | 'teamId'>;

export function useTeamFolders({
  ownerId,
  folders,
  refresh,
  confirm,
  defaultsFor,
  startRename,
  startMove,
  open,
}: {
  ownerId: string | null;
  folders: readonly TeamFolderRow[];
  refresh: () => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  defaultsFor: (folder: { id: string; teamId: string }) => DefaultFolderMenu | undefined;
  startRename: (id: string) => void;
  startMove: (folder: TeamFolderSubject) => void;
  /** Goes to an Explorer address: the folder a new one is made in. */
  open: (href: string) => void;
}) {
  const writes = useTeamFolderWrites(ownerId, {
    nameOf: (id) => folders.find((f) => f.id === id)?.name,
    onWritten: refresh,
  });
  const create = async (teamId: string, parentId: string | null) => {
    const created = await writes.create(teamId, parentId);
    if (created) startRename(created.id);
  };
  const remove = async (folder: TeamFolderSubject) => {
    const parentId = folders.find((f) => f.id === folder.id)?.parentId ?? null;
    const ok = await confirm(
      folderDeleteConfirmation({
        name: folder.name,
        parentName: folders.find((f) => f.id === parentId)?.name ?? null,
        scope: 'team',
        defaultKeys: folderDefaultKeys(folder.id, placementDefaultsSnapshot().defaults),
      }),
    );
    if (ok) await writes.remove(folder.id);
  };
  const actions = (folder: TeamFolderSubject): FolderActionBundle => {
    const defaults = defaultsFor(folder);
    return {
      ...(defaults ? { defaults } : {}),
      rename: () => startRename(folder.id),
      newSubfolder: () => {
        // Made where it can be seen, and named there.
        open(teamFolderPath(folder.teamId, folder.id));
        void create(folder.teamId, folder.id);
      },
      move: () => startMove(folder),
      delete: () => void remove(folder),
    };
  };
  return { create, rename: writes.rename, move: writes.move, actions };
}

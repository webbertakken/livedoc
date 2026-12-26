'use client';

// What any joined member may do to a team's folders (docs/specs/013-workspace/team-shared-documents.md): the writes
// themselves, their telemetry and their failures' words, for the team page and for the Explorer's own lists. The library
// is shared, so nothing is drawn ahead of the server: `onWritten` reads it again.
import { useMemo } from 'react';
import type { Folder } from '@livedoc/api-schema';
import { useLatest } from '@/hooks/ui/useLatest';
import { useToast } from '@/hooks/ui/useToast';
import { apiCreateFolder, apiDeleteFolder, apiUpdateFolder } from '@/lib/api-client';
import { logMoveFailure } from '@/lib/move-failure';
import { track } from '@/lib/telemetry';
import { FOLDER_FAILURE } from '@/lib/write-failure-copy';

export type TeamFolderWrites = {
  /** `name` defaults to the rename-me stub. */
  create: (teamId: string, parentId: string | null, name?: string) => Promise<Folder | undefined>;
  rename: (id: string, name: string) => Promise<void>;
  move: (id: string, parentId: string | null) => Promise<void>;
  remove: (id: string) => Promise<void>;
};

export function useTeamFolderWrites(
  ownerId: string | null,
  library: {
    /** A folder's name as listed, for what a failure says. */
    nameOf: (id: string) => string | undefined;
    /** After each write; only after one that landed for a new folder. */
    onWritten: () => Promise<void> | void;
  },
): TeamFolderWrites {
  const toast = useToast();
  const latest = useLatest(library);
  return useMemo(() => {
    const failed = (what: string, message: string, err: unknown) => {
      console.warn(`[team-library] ${what} failed`, { message: (err as Error).message });
      toast.error(message);
    };
    return {
      create: async (teamId, parentId, name) => {
        if (!ownerId) return undefined;
        try {
          const folder = await apiCreateFolder(ownerId, {
            id: crypto.randomUUID(),
            name: name?.trim() || 'New folder',
            parentId,
            teamId,
          });
          track('Folder', 'Created', 'Team');
          await latest.current.onWritten();
          return folder;
        } catch (err) {
          failed('create-folder', FOLDER_FAILURE.create(name), err);
          return undefined;
        }
      },
      rename: async (id, name) => {
        if (!ownerId || !name.trim()) return;
        try {
          await apiUpdateFolder(ownerId, id, { name: name.trim() });
          track('Folder', 'Renamed', 'Team');
        } catch (err) {
          failed('rename-folder', FOLDER_FAILURE.rename(latest.current.nameOf(id)), err);
        }
        await latest.current.onWritten();
      },
      move: async (id, parentId) => {
        if (!ownerId) return;
        try {
          await apiUpdateFolder(ownerId, id, { parentId });
          track('Folder', 'Moved', 'Team');
        } catch (err) {
          logMoveFailure('folder', ` folder=${id}`, err);
          toast.error(FOLDER_FAILURE.move(latest.current.nameOf(id)));
        }
        await latest.current.onWritten();
      },
      remove: async (id) => {
        if (!ownerId) return;
        try {
          await apiDeleteFolder(ownerId, id);
          track('Folder', 'Deleted', 'Team');
        } catch (err) {
          failed('delete-folder', FOLDER_FAILURE.delete(latest.current.nameOf(id)), err);
        }
        await latest.current.onWritten();
      },
    };
  }, [ownerId, toast, latest]);
}

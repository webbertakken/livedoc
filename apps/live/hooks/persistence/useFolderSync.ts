'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { apiUpdateFolder } from '@/lib/api-client';
import { track } from '@/lib/telemetry';
import {
  folderSyncName,
  folderSyncSnapshot,
  subscribeFolderSync,
  writeFolderSync,
  type FolderSync,
} from '@/lib/remarkable-sync/folder-sync-store';
import { FOLDER_FAILURE } from '@/lib/write-failure-copy';
import { useToast } from '@/hooks/ui/useToast';

// A folder's setting to sync to a reMarkable tablet (docs/specs/020-import-export/remarkable-import.md "Folders that
// sync to the tablet"), read from the page's one store and written through it.

const serverSnapshot = () => new Map<string, FolderSync>();

/** The folder's setting, or undefined for a folder the page's list does not hold (a team's). */
export function useFolderSync(folderId: string): FolderSync | undefined {
  const all = useSyncExternalStore(subscribeFolderSync, folderSyncSnapshot, serverSnapshot);
  return all.get(folderId);
}

/** The words a synced folder's marker and its row's description say, or '' when it does not sync. */
export function folderSyncWords(sync: FolderSync | undefined, folderId: string): string {
  if (!sync?.source) return '';
  return sync.source.id === folderId
    ? 'Syncs to reMarkable'
    : `Syncs to reMarkable through ${sync.source.name}`;
}

export function useFolderSyncWords(folderId: string): string {
  return folderSyncWords(useFolderSync(folderId), folderId);
}

/** Sets a folder's own setting: shown at once, told to the api, put back with a toast when it is refused. */
export function useSetFolderRemarkableSync(
  ownerId: string,
): (folderId: string, on: boolean) => void {
  const toast = useToast();
  return useCallback(
    (folderId, on) => {
      const name = folderSyncName(folderId);
      void writeFolderSync(folderId, on, () =>
        apiUpdateFolder(ownerId, folderId, { remarkableSync: on }),
      ).then((taken) => {
        if (taken) track('Folder', on ? 'Changed' : 'Cleared', 'RemarkableSync');
        else toast.error(FOLDER_FAILURE.remarkable(name));
      });
    },
    [ownerId, toast],
  );
}

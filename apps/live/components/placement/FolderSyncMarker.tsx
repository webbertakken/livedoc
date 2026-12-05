'use client';

import { Tooltip } from '@livedoc/ui';
import { folderSyncWords, useFolderSync } from '@/hooks/persistence/useFolderSync';
import { RemarkableSyncIcon } from './RemarkableSyncIcon';

// The sync marker (docs/specs/020-import-export/remarkable-import.md "Folders that sync to the tablet"): after a
// folder's name, and after its default marker where it has one, a small tablet when the folder syncs to a reMarkable.
// Solid on the folder whose setting it is, an outline on a folder inside it. Its words are its tooltip and, unless the
// host carries them itself (a tree row's description), a visually hidden line, so the meaning is never colour or shape
// alone. It takes space the row already holds, so its arrival once the folders load moves nothing.

export function FolderSyncMarker({
  folderId,
  withWords = true,
}: {
  folderId: string;
  /** False where the host announces the words itself (SidebarRow's description). */
  withWords?: boolean;
}) {
  const sync = useFolderSync(folderId);
  if (!sync?.source) return null;
  const words = folderSyncWords(sync, folderId);
  return (
    <>
      <Tooltip label={words}>
        <span
          data-sync-marker={sync.source.id === folderId ? 'own' : 'inside'}
          aria-hidden
          className="inline-flex shrink-0 items-center text-slate-600 dark:text-slate-300"
        >
          <RemarkableSyncIcon size={12} solid={sync.source.id === folderId} />
        </span>
      </Tooltip>
      {withWords ? <span className="sr-only">{words}</span> : null}
    </>
  );
}

/** A row's description from its markers' words: the default's, then the sync's; '' when it has none. */
export function markerWordsOf(...words: string[]): string {
  return words.filter(Boolean).join('. ');
}

'use client';

// The Explorer's file drops, held for the page (docs/specs/013-workspace/explorer-file-drop.md). A drop of too many
// files is refused here at once; the files go to the store, which loads with the first drop.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { UploadQueue } from '@/lib/explorer-file-drop/upload-queue';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import type { FileDropStore } from './file-drop-store';
import {
  FILE_DROP_MAX_FILES,
  tooManyFiles,
  type FileDropArrivals,
  type FileDropDeps,
  type FileDropPlace,
} from './file-drop-words';

export {
  filePlaceKey,
  FILE_DROP_MAX_FILES,
  FILE_DROP_NOT_READY,
  FILE_DROP_OWNER_WAIT_MS,
  tooManyFiles,
  type FileDropArrivals,
  type FileDropDeps,
  type FileDropPlace,
} from './file-drop-words';

export type FileDropController = {
  queue: UploadQueue;
  arrivals: FileDropArrivals | null;
  /** Lists the files to send; answers why a drop was refused whole, else null. */
  drop: (files: readonly File[], place: FileDropPlace, on: 'pane' | 'folder') => string | null;
  retry: (id: string) => void;
  retryAll: () => void;
  close: () => void;
};

const NOTHING: UploadQueue = { entries: [] };
const noSubscription = () => () => {};

export function useFileDropController(deps: FileDropDeps): FileDropController {
  const latest = useRef(deps);
  useEffect(() => {
    latest.current = deps;
  });
  const [store, setStore] = useState<FileDropStore | null>(null);
  const loading = useRef<Promise<FileDropStore> | null>(null);
  const storeNow = useCallback(() => {
    loading.current ??= import('./file-drop-store').then((m) => {
      const made = m.createFileDropStore(() => latest.current);
      setStore(made);
      return made;
    });
    return loading.current;
  }, []);

  const queue = useSyncExternalStore(
    store?.subscribe ?? noSubscription,
    () => store?.queue() ?? NOTHING,
  );
  const arrivals = useSyncExternalStore(
    store?.subscribe ?? noSubscription,
    () => store?.arrivals() ?? null,
  );

  // Someone becoming known sends what waited for them.
  const { ownerId } = deps;
  useEffect(() => {
    if (ownerId) store?.wake();
  }, [ownerId, store]);

  const drop = useCallback<FileDropController['drop']>(
    (dropped, place, on) => {
      if (dropped.length === 0) return null;
      if (dropped.length > FILE_DROP_MAX_FILES) {
        debugLog(`[explorer-file-drop] refused files=${dropped.length} reason=too_many`);
        return tooManyFiles(dropped.length);
      }
      track('Explorer', 'Imported', on === 'folder' ? 'Folder' : 'Pane');
      debugLog(
        `[explorer-file-drop] dropped files=${dropped.length} place=${place.folderId ? 'folder' : 'root'}`,
      );
      void storeNow().then((s) => s.add(dropped, place));
      return null;
    },
    [storeNow],
  );

  return {
    queue,
    arrivals,
    drop,
    retry: (id) => store?.retry(id),
    retryAll: () => store?.retryAll(),
    close: () => store?.close(),
  };
}

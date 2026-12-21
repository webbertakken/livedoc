'use client';

// The Explorer's file drops, held for the page (docs/specs/013-workspace/explorer-file-drop.md). A drop of too many
// files is refused here at once; the files go to the store, which loads with the first drop.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { UploadQueue } from '@/lib/explorer-file-drop/upload-queue';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { newDocumentLocationFor } from '@/lib/new-document/new-document-location';
import { isOfflineLocation } from '@/lib/save-locations';
import type { FileDropStore } from './file-drop-store';
import {
  FILE_DROP_MAX_FILES,
  tooManyFiles,
  type FileDropArrivals,
  type FileDropDeps,
  type FileDropPlace,
  rootDropLabel,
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

/** Where files came in: dropped on the pane or anywhere else on the page, on a folder target, or pasted. */
export type FileDropOn = 'pane' | 'folder' | 'paste';

/** Each way's telemetry type (explorer-file-drop.md "Telemetry"). */
const FILE_DROP_TYPES: Readonly<Record<FileDropOn, 'Pane' | 'Folder' | 'Paste'>> = {
  pane: 'Pane',
  folder: 'Folder',
  paste: 'Paste',
};

export type FileDropController = {
  queue: UploadQueue;
  arrivals: FileDropArrivals | null;
  /** What a drop on My Documents' root is said to add to: This Browser where it keeps them there. */
  rootLabel: string;
  /**
   * Whether a batch's arrivals are still to be selected, or followed to This Browser, once each for the page: true the
   * first time it is asked for a batch, false after, so a pane drawn again never acts on the same batch twice.
   */
  claimArrivals: (seq: number, act: 'select' | 'follow') => boolean;
  /** Lists the files to send; answers why a drop was refused whole, else null. */
  drop: (files: readonly File[], place: FileDropPlace, on: FileDropOn) => string | null;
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
  const claimed = useRef({ select: 0, follow: 0 });
  const claimArrivals = useCallback<FileDropController['claimArrivals']>((seq, act) => {
    if (seq <= claimed.current[act]) return false;
    claimed.current[act] = seq;
    return true;
  }, []);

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
      track('Explorer', 'Imported', FILE_DROP_TYPES[on]);
      debugLog(
        `[explorer-file-drop] dropped files=${dropped.length} place=${place.folderId ? 'folder' : 'root'} on=${on}`,
      );
      void storeNow().then((s) => s.add(dropped, place));
      return null;
    },
    [storeNow],
  );

  return {
    queue,
    arrivals,
    rootLabel: rootDropLabel(isOfflineLocation(newDocumentLocationFor({}, deps))),
    claimArrivals,
    drop,
    retry: (id) => store?.retry(id),
    retryAll: () => store?.retryAll(),
    close: () => store?.close(),
  };
}

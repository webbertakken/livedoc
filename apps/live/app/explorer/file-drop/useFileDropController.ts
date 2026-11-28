'use client';

// The Explorer's file drops (docs/specs/013-workspace/explorer-file-drop.md): every dropped file listed with its
// progress, sent one at a time to the place it was dropped on, retried in place on failure. A settled batch refreshes
// the lists, names its arrivals for the place in view to select, and draws their previews.
import { useCallback, useEffect, useRef, useState } from 'react';
import { dropKindOf } from '@/lib/explorer-file-drop/drop-kind';
import { openDroppedFile } from '@/lib/explorer-file-drop/open-dropped-file';
import { UploadQueue, type UploadFile } from '@/lib/explorer-file-drop/upload-queue';
import { newDocumentLocationFor } from '@/lib/new-document/new-document-location';
import { track } from '@/lib/telemetry';

export type FileDropPlace = { folderId?: string };

export type FileDropDeps = {
  /** Who the documents are made for; null until the Explorer knows. */
  ownerId: string | null;
  signedIn: boolean;
  /** Reloads the person's lists, so the arrivals are listed before they are selected. */
  refresh: (ownerId: string) => Promise<unknown>;
  /** Makes one file; the real opener unless a test hands one. */
  open?: typeof openDroppedFile;
};

/** The documents a settled batch made, for the place they landed in: the pane showing it selects them. */
export type FileDropArrivals = { placeKey: string; ids: readonly string[]; seq: number };

/** The pane's key for a place: a folder's, else My Documents' root (useExplorerSelection's key). */
export const filePlaceKey = (place: FileDropPlace): string =>
  place.folderId ? `folder:${place.folderId}` : 'all';

export type FileDropController = {
  queue: UploadQueue;
  arrivals: FileDropArrivals | null;
  drop: (files: readonly File[], place: FileDropPlace, on: 'pane' | 'folder') => void;
  retry: (id: string) => void;
  retryAll: () => void;
  close: () => void;
};

let nextId = 0;

export function useFileDropController(deps: FileDropDeps): FileDropController {
  const [queue, setQueue] = useState(UploadQueue.empty);
  const [arrivals, setArrivals] = useState<FileDropArrivals | null>(null);
  const files = useRef(new Map<string, File>());
  const previews = useRef<(() => Promise<void>)[]>([]);
  const running = useRef(false);
  const latest = useRef(deps);
  useEffect(() => {
    latest.current = deps;
  });

  const drop = useCallback<FileDropController['drop']>((dropped, place, on) => {
    if (dropped.length === 0 || !latest.current.ownerId) return;
    track('Explorer', 'Imported', on === 'folder' ? 'Folder' : 'Pane');
    console.info(
      `[explorer-file-drop] dropped files=${dropped.length} place=${place.folderId ? 'folder' : 'root'}`,
    );
    const listed: UploadFile[] = dropped.map((file) => {
      const id = `upload-${(nextId += 1)}`;
      files.current.set(id, file);
      return { id, name: file.name, size: file.size, kind: dropKindOf(file.name), place };
    });
    setQueue((q) => UploadQueue.add(q, listed));
  }, []);

  const settle = useCallback(async (done: UploadQueue) => {
    const { ownerId, refresh } = latest.current;
    const ids = UploadQueue.arrivals(done);
    if (!ownerId || ids.length === 0) return;
    await refresh(ownerId);
    const last = done.entries.findLast((e) => e.documentId);
    setArrivals((a) => ({
      placeKey: filePlaceKey(last!.file.place),
      ids,
      seq: (a?.seq ?? 0) + 1,
    }));
    const pending = previews.current.splice(0);
    for (const preview of pending) await preview();
  }, []);

  // The runner: the next waiting file, while none is under way.
  useEffect(() => {
    const next = UploadQueue.next(queue);
    if (running.current) return;
    if (!next) {
      if (queue.entries.length > 0 && UploadQueue.isSettled(queue)) void settle(queue);
      return;
    }
    const { ownerId, signedIn, open = openDroppedFile } = latest.current;
    const file = files.current.get(next.file.id);
    if (!ownerId || !file) return;
    running.current = true;
    const id = next.file.id;
    setQueue((q) => UploadQueue.start(q, id));
    const where = newDocumentLocationFor(next.file.place, { signedIn });
    void open(next.file, file, { ownerId, where }, (share) =>
      setQueue((q) => UploadQueue.report(q, id, share)),
    ).then((outcome) => {
      running.current = false;
      if (outcome.ok) {
        if (outcome.preview) previews.current.push(outcome.preview);
        setQueue((q) => UploadQueue.added(q, id, outcome.documentId));
      } else setQueue((q) => UploadQueue.failed(q, id, outcome.reason));
    });
  }, [queue, settle]);

  const retry = useCallback((id: string) => setQueue((q) => UploadQueue.retry(q, id)), []);
  const retryAll = useCallback(() => setQueue((q) => UploadQueue.retryAll(q)), []);
  const close = useCallback(() => {
    files.current.clear();
    setQueue(UploadQueue.empty());
  }, []);

  return { queue, arrivals, drop, retry, retryAll, close };
}

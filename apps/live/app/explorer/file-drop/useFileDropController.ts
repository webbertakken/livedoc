'use client';

// The Explorer's file drops (docs/specs/013-workspace/explorer-file-drop.md): every dropped file listed with its
// progress, sent one at a time to the place it was dropped on, retried in place on failure. A settled batch refreshes
// the lists, names its arrivals for the place in view to select, and draws their previews.
import { useCallback, useEffect, useRef, useState } from 'react';
import { dropKindOf } from '@/lib/explorer-file-drop/drop-kind';
import type { openDroppedFile } from '@/lib/explorer-file-drop/open-dropped-file';
import { UploadQueue, type UploadFile } from '@/lib/explorer-file-drop/upload-queue';
import { newDocumentLocationFor } from '@/lib/new-document/new-document-location';
import { debugLog } from '@/lib/debug-log';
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
  /** Lists the files to send; answers why a drop was refused whole, else null. */
  drop: (files: readonly File[], place: FileDropPlace, on: 'pane' | 'folder') => string | null;
  retry: (id: string) => void;
  retryAll: () => void;
  close: () => void;
};

/** (default) Files taken from one drop; a drop of more is refused whole, with its count. Safe range: 10 to 200. */
export const FILE_DROP_MAX_FILES = 50;
/** (default) How long dropped files wait for the Explorer to know who is here. Safe range: 2,000 to 30,000 ms. */
export const FILE_DROP_OWNER_WAIT_MS = 10_000;
/** (default) Said of a file still waiting when the Explorer has not learned who is here. */
export const FILE_DROP_NOT_READY = "LiveDoc isn't ready yet. Retry in a moment.";

export const tooManyFiles = (count: number) =>
  `LiveDoc takes up to ${FILE_DROP_MAX_FILES} files in one drop; this one had ${count}.`;

let nextId = 0;

// The openers load with the first drop, never with the Explorer (web-performance.md "Every page has a budget").
const openWithTheirOpener: typeof openDroppedFile = async (...args) =>
  (await import('@/lib/explorer-file-drop/open-dropped-file')).openDroppedFile(...args);

export function useFileDropController(deps: FileDropDeps): FileDropController {
  const [queue, setQueue] = useState(UploadQueue.empty);
  const [arrivals, setArrivals] = useState<FileDropArrivals | null>(null);
  // The queue as last written, read by the pump between renders.
  const current = useRef(queue);
  const previews = useRef<{ id: string; draw: () => Promise<void> }[]>([]);
  const running = useRef(false);
  const waiting = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(deps);
  useEffect(() => {
    latest.current = deps;
  });

  const update = useCallback((change: (q: UploadQueue) => UploadQueue) => {
    current.current = change(current.current);
    setQueue(current.current);
  }, []);

  const settle = useCallback(
    async (done: UploadQueue) => {
      const { ownerId, refresh } = latest.current;
      const ids = UploadQueue.arrivals(done);
      const last = done.entries.findLast((e) => e.documentId);
      if (!ownerId || !last) return;
      await refresh(ownerId);
      setArrivals((a) => ({
        placeKey: filePlaceKey(last.file.place),
        ids,
        seq: (a?.seq ?? 0) + 1,
      }));
      const pending = previews.current.splice(0);
      for (const { id, draw } of pending) {
        await draw();
        update((q) => UploadQueue.previewed(q, id));
      }
    },
    [update],
  );

  // Sends the next waiting file, while none is under way; a settled batch is settled.
  const pump = useCallback(
    function sendNext(): void {
      if (running.current) return;
      const next = UploadQueue.next(current.current);
      if (!next) {
        if (current.current.entries.length > 0) void settle(current.current);
        return;
      }
      const { ownerId, signedIn, open = openWithTheirOpener } = latest.current;
      // Files dropped before the Explorer knows who is here wait for it, then are told why they could not go.
      if (!ownerId) {
        waiting.current ??= setTimeout(() => {
          waiting.current = null;
          update((q) =>
            q.entries.reduce(
              (out, e) =>
                e.state === 'waiting'
                  ? UploadQueue.failed(out, e.file.id, FILE_DROP_NOT_READY)
                  : out,
              q,
            ),
          );
        }, FILE_DROP_OWNER_WAIT_MS);
        return;
      }
      if (waiting.current) clearTimeout(waiting.current);
      waiting.current = null;
      running.current = true;
      const id = next.file.id;
      update((q) => UploadQueue.start(q, id));
      const where = newDocumentLocationFor(next.file.place, { signedIn });
      void open(next.file, next.file.source, { ownerId, where }, (share) =>
        update((q) => UploadQueue.report(q, id, share)),
      ).then((outcome) => {
        running.current = false;
        if (outcome.ok) {
          if (outcome.preview) previews.current.push({ id, draw: outcome.preview });
          update((q) => UploadQueue.added(q, id, outcome.documentId, !!outcome.preview));
        } else update((q) => UploadQueue.failed(q, id, outcome.reason));
        sendNext();
      });
    },
    [settle, update],
  );

  // Someone becoming known sends what waited for them.
  const { ownerId } = deps;
  useEffect(() => {
    if (ownerId) queueMicrotask(pump);
  }, [ownerId, pump]);
  useEffect(
    () => () => {
      if (waiting.current) clearTimeout(waiting.current);
    },
    [],
  );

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
      const listed: UploadFile[] = dropped.map((source) => ({
        id: `upload-${(nextId += 1)}`,
        name: source.name,
        size: source.size,
        kind: dropKindOf(source.name),
        place,
        source,
      }));
      update((q) => UploadQueue.add(q, listed));
      pump();
      return null;
    },
    [pump, update],
  );

  const retry = useCallback(
    (id: string) => {
      update((q) => UploadQueue.retry(q, id));
      pump();
    },
    [pump, update],
  );
  const retryAll = useCallback(() => {
    update((q) => UploadQueue.retryAll(q));
    pump();
  }, [pump, update]);
  const close = useCallback(() => update(() => UploadQueue.empty()), [update]);

  return { queue, arrivals, drop, retry, retryAll, close };
}

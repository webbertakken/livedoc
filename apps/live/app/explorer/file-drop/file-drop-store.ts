// The Explorer's file drops, behind the hook that holds them (docs/specs/013-workspace/explorer-file-drop.md): every
// dropped file listed with its progress, sent one at a time to the place it was dropped on, retried in place on failure.
// A settled batch refreshes the lists, names its arrivals for the place in view to select, and draws their previews.
// It loads with the first drop, never with the Explorer (web-performance.md "Every page has a budget").
import { dropKindOf } from '@/lib/explorer-file-drop/drop-kind';
import { openDroppedFile } from '@/lib/explorer-file-drop/open-dropped-file';
import { UploadQueue, type UploadFile } from '@/lib/explorer-file-drop/upload-queue';
import { newDocumentLocationFor } from '@/lib/new-document/new-document-location';
import { isOfflineLocation } from '@/lib/save-locations';
import { forgetThumbnailsOf } from '@/lib/thumbnail-cache';
import {
  filePlaceKey,
  FILE_DROP_NOT_READY,
  FILE_DROP_OWNER_WAIT_MS,
  THIS_BROWSER_PLACE_KEY,
  type FileDropArrivals,
  type FileDropDeps,
  type FileDropPlace,
} from './file-drop-words';

export type FileDropStore = {
  subscribe: (listener: () => void) => () => void;
  queue: () => UploadQueue;
  arrivals: () => FileDropArrivals | null;
  add: (files: readonly File[], place: FileDropPlace) => void;
  retry: (id: string) => void;
  retryAll: () => void;
  close: () => void;
  /** Sends what waits, once someone is known. */
  wake: () => void;
};

let nextId = 0;

export function createFileDropStore(deps: () => FileDropDeps): FileDropStore {
  let queue = UploadQueue.empty();
  let arrivals: FileDropArrivals | null = null;
  const listeners = new Set<() => void>();
  const previews: { id: string; draw: () => Promise<void> }[] = [];
  let running = false;
  let waiting: ReturnType<typeof setTimeout> | null = null;

  const tell = () => listeners.forEach((listener) => listener());
  const update = (change: (q: UploadQueue) => UploadQueue) => {
    queue = change(queue);
    tell();
  };

  async function settle(done: UploadQueue) {
    const { ownerId, refresh } = deps();
    const ids = UploadQueue.arrivals(done);
    const last = done.entries.findLast((e) => e.documentId);
    if (!ownerId || !last) return;
    await refresh(ownerId);
    // Kept in this browser, they are listed in This Browser, not the place dropped on (save-locations.md).
    const keptHere = isOfflineLocation(newDocumentLocationFor(last.file.place, deps()));
    const droppedOn = filePlaceKey(last.file.place);
    const placeKey = keptHere ? THIS_BROWSER_PLACE_KEY : droppedOn;
    arrivals = { placeKey, droppedOn, ids, seq: (arrivals?.seq ?? 0) + 1 };
    tell();
    for (const { id, draw } of previews.splice(0)) {
      await draw();
      update((q) => UploadQueue.previewed(q, id));
    }
    // Every arrival is drawn now, by this browser or by LiveDoc: the lists learn so, and each thumbnail asks again.
    await refresh(ownerId);
    ids.forEach(forgetThumbnailsOf);
  }

  // Sends the next waiting file, while none is under way; a settled batch is settled.
  function sendNext(): void {
    if (running) return;
    const next = UploadQueue.next(queue);
    if (!next) {
      if (queue.entries.length > 0) void settle(queue);
      return;
    }
    const {
      ownerId,
      signedIn,
      open = openDroppedFile,
      ownerWaitMs = FILE_DROP_OWNER_WAIT_MS,
    } = deps();
    // Files dropped before the Explorer knows who is here wait for it, then are told why they could not go.
    if (!ownerId) {
      waiting ??= setTimeout(() => {
        waiting = null;
        update((q) =>
          q.entries.reduce(
            (out, e) =>
              e.state === 'waiting' ? UploadQueue.failed(out, e.file.id, FILE_DROP_NOT_READY) : out,
            q,
          ),
        );
      }, ownerWaitMs);
      return;
    }
    if (waiting) clearTimeout(waiting);
    waiting = null;
    running = true;
    const id = next.file.id;
    update((q) => UploadQueue.start(q, id));
    const where = newDocumentLocationFor(next.file.place, { signedIn });
    void open(next.file, next.file.source, { ownerId, where }, (share) =>
      update((q) => UploadQueue.report(q, id, share)),
    ).then((outcome) => {
      running = false;
      if (outcome.ok) {
        if (outcome.preview) previews.push({ id, draw: outcome.preview });
        update((q) => UploadQueue.added(q, id, outcome.documentId, !!outcome.preview));
      } else update((q) => UploadQueue.failed(q, id, outcome.reason));
      sendNext();
    });
  }

  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    queue: () => queue,
    arrivals: () => arrivals,
    add: (files, place) => {
      const listed: UploadFile[] = files.map((source) => ({
        id: `upload-${(nextId += 1)}`,
        name: source.name,
        size: source.size,
        kind: dropKindOf(source.name),
        place,
        source,
      }));
      update((q) => UploadQueue.add(q, listed));
      sendNext();
    },
    retry: (id) => {
      update((q) => UploadQueue.retry(q, id));
      sendNext();
    },
    retryAll: () => {
      update((q) => UploadQueue.retryAll(q));
      sendNext();
    },
    close: () => update(() => UploadQueue.empty()),
    wake: sendNext,
  };
}

// The page's one copy of which folders sync to a reMarkable tablet (docs/specs/020-import-export/remarkable-import.md
// "Folders that sync to the tablet", R38). The page's folder list feeds it; the folder menus, the markers and the
// rows' descriptions read it, so they agree at once on a change. A change shows at once and is taken back when the api
// refuses it; when several are waiting on one folder, the newest shows, and a refusal of an older one changes nothing.

import { remarkableSyncSources, type SyncableFolder } from '@livedoc/api-schema';
import { createListeners } from '@/lib/listeners';

export type SyncFolder = SyncableFolder & { name: string };

/** What the setting says of one folder: its own, and the folder whose setting covers it (itself, or one above). */
export type FolderSync = {
  /** The folder's own setting. */
  own: boolean;
  /** The folder whose setting makes this one synced, null when none does. */
  source: { id: string; name: string } | null;
};

type Pending = { seq: number; value: boolean };

let folders: readonly SyncFolder[] = [];
const pending = new Map<string, Pending>();
let nextSeq = 0;
let snapshot: ReadonlyMap<string, FolderSync> = new Map();
const listeners = createListeners();

function publish(): void {
  const shown = folders.map((f) => ({
    ...f,
    remarkableSync: pending.get(f.id)?.value ?? f.remarkableSync,
  }));
  const sources = remarkableSyncSources(shown);
  const names = new Map(shown.map((f) => [f.id, f.name]));
  snapshot = new Map(
    shown.map((f) => {
      const sourceId = sources.get(f.id) ?? null;
      return [
        f.id,
        {
          own: f.remarkableSync,
          source: sourceId === null ? null : { id: sourceId, name: names.get(sourceId)! },
        },
      ];
    }),
  );
  listeners.notify();
}

export const subscribeFolderSync = listeners.subscribe;

export function folderSyncSnapshot(): ReadonlyMap<string, FolderSync> {
  return snapshot;
}

/** The page's personal folders as the api holds them; replaces the last list. */
export function feedFolderSync(next: readonly SyncFolder[]): void {
  folders = next;
  publish();
}

/**
 * Sets one folder's own setting: shown at once, then `send` to the api. Answers whether the api took it; a refusal
 * (a thrown error) takes back only this change.
 */
export async function writeFolderSync(
  folderId: string,
  value: boolean,
  send: () => Promise<unknown>,
): Promise<boolean> {
  const seq = ++nextSeq;
  pending.set(folderId, { seq, value });
  publish();
  const settle = () => {
    if (pending.get(folderId)?.seq === seq) pending.delete(folderId);
  };
  try {
    await send();
  } catch (err) {
    settle();
    publish();
    console.warn('[folders] remarkable sync failed', {
      folder: folderId,
      message: (err as Error).message,
    });
    return false;
  }
  // The api holds it now: the list agrees, so a newer change still waiting stays on top of it.
  folders = folders.map((f) => (f.id === folderId ? { ...f, remarkableSync: value } : f));
  settle();
  publish();
  return true;
}

export function folderSyncName(folderId: string): string | undefined {
  return folders.find((f) => f.id === folderId)?.name;
}

/** A test's reset. */
export function resetFolderSync(): void {
  folders = [];
  pending.clear();
  snapshot = new Map();
  listeners.clear();
}

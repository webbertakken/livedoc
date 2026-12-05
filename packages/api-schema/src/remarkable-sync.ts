// Folders that sync to a reMarkable tablet (docs/specs/020-import-export/remarkable-import.md "Folders that sync to the
// tablet"): the setting's reading, shared by the api, the verbs and the editor.

/** `GET /api/documents?remarkable=synced`: the caller's documents of the folders set to sync to the tablet. */
export const REMARKABLE_QUERY = 'remarkable';
export const REMARKABLE_SYNCED = 'synced';
/** The most documents that listing answers (R41, a default); past it `truncated` is true. */
export const REMARKABLE_SYNCED_MAX_DOCUMENTS = 1000;

/** One document of a synced folder, as D1's listing knows it: `savedAt` trails a write by up to a minute, `tabCount` is null until its room's summary has landed. */
export type RemarkableSyncedDocument = {
  documentId: string;
  name: string;
  folderId: string;
  savedAt: number;
  tabCount: number | null;
};

export type RemarkableSyncedListing = {
  synced: RemarkableSyncedDocument[];
  truncated: boolean;
};

/** The part of a folder the setting reads. */
export type SyncableFolder = { id: string; parentId: string | null; remarkableSync: boolean };

/**
 * The folder whose setting makes each folder synced, for every folder at once: itself when its own is on, else the
 * nearest folder above with it on, `null` when none is (R38). A parent chain that loops or leaves the list reads as
 * not synced.
 */
export function remarkableSyncSources(
  folders: readonly SyncableFolder[],
): ReadonlyMap<string, string | null> {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const sources = new Map<string, string | null>();
  const resolve = (id: string, walking: Set<string>): string | null => {
    const known = sources.get(id);
    if (known !== undefined) return known;
    const folder = byId.get(id);
    if (!folder || walking.has(id)) return null;
    let source: string | null = null;
    if (folder.remarkableSync) source = id;
    else if (folder.parentId !== null) source = resolve(folder.parentId, walking.add(id));
    sources.set(id, source);
    return source;
  };
  for (const { id } of folders) resolve(id, new Set());
  return sources;
}

/** One folder's source (see `remarkableSyncSources`), `null` for a folder that is not in the list. */
export function remarkableSyncSource(
  folders: readonly SyncableFolder[],
  folderId: string,
): string | null {
  return remarkableSyncSources(folders).get(folderId) ?? null;
}

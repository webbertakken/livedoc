// Where going back from a document lands (docs/specs/013-workspace/explorer-structure.md "Back"): the Explorer place
// this browser tab showed last, else the document's own place, else Home. The one answer for every way back the app
// draws: the brand group's Back, the office title row's, and the delete that leaves the editor.
import { EXPLORER_RETURN_KEY } from './account-keepings';
import { debugLog } from './debug-log';
import { EXPLORER_LANDING_PATH } from './explorer-landing';

// An Explorer address on this site: a path under /explorer, its query kept, nothing that climbs out of it.
const EXPLORER_ADDRESS = /^\/explorer(?:\/[\w-]*)*(?:\?[^#]*)?$/;

/** A document's own place in the Explorer: its folder, its team's library, This Browser, or Documents. */
export type DocumentPlace = { folderId: string | null; teamId: string | null; local: boolean };

export function documentExplorerPath({ folderId, teamId, local }: DocumentPlace): string {
  if (folderId) return `/explorer/folder?id=${encodeURIComponent(folderId)}`;
  if (teamId) return `/explorer/team?id=${encodeURIComponent(teamId)}`;
  return local ? '/explorer/offline' : '/explorer/all';
}

/** Kept as the Explorer shows a place: `path` is its address, path and query. */
export function rememberExplorerPlace(path: string): void {
  if (!EXPLORER_ADDRESS.test(path)) return;
  try {
    window.sessionStorage.setItem(EXPLORER_RETURN_KEY, path);
  } catch {
    // Storage off: Back goes to the document's own place.
  }
}

/** The Explorer place this tab showed last; null when none (or no storage). */
export function rememberedExplorerPlace(): string | null {
  try {
    const path = window.sessionStorage.getItem(EXPLORER_RETURN_KEY);
    return path !== null && EXPLORER_ADDRESS.test(path) ? path : null;
  } catch {
    return null;
  }
}

/** Where Back goes, and why: the remembered place, the document's own, or Home. */
export type ExplorerReturn = { path: string; to: 'remembered' | 'document' | 'home' };

/** Where Back goes for a document in `place` (null: one this tab cannot place). Reads only; logs nothing. */
export function explorerReturn(
  place: DocumentPlace | null,
  remembered: string | null = rememberedExplorerPlace(),
): ExplorerReturn {
  if (remembered) return { path: remembered, to: 'remembered' };
  if (place) return { path: documentExplorerPath(place), to: 'document' };
  return { path: EXPLORER_LANDING_PATH, to: 'home' };
}

/** Said as Back is taken, once: where it went. */
export function logExplorerReturn({ to }: ExplorerReturn): void {
  debugLog(`[explorer-return] to=${to}`);
}

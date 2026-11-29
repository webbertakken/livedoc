// What the Explorer's file drop says and is shaped as (docs/specs/013-workspace/explorer-file-drop.md), apart from its
// store, so the page loads these and the store loads with the first drop.
import type { openDroppedFile } from '@/lib/explorer-file-drop/open-dropped-file';

export type FileDropPlace = { folderId?: string };

export type FileDropDeps = {
  /** Who the documents are made for; null until the Explorer knows. */
  ownerId: string | null;
  signedIn: boolean;
  /** Reloads the person's lists, so the arrivals are listed before they are selected. */
  refresh: (ownerId: string) => Promise<unknown>;
  /** Makes one file; the real opener unless a test hands one. */
  open?: typeof openDroppedFile;
  /** How long files wait for someone to be known; `FILE_DROP_OWNER_WAIT_MS` unless a test hands a shorter. */
  ownerWaitMs?: number;
};

/**
 * The documents a settled batch made, for the place they landed in: the pane showing it selects them. `droppedOn` is
 * the place they were dropped on, which differs when they were kept in This Browser.
 */
export type FileDropArrivals = {
  placeKey: string;
  droppedOn: string;
  ids: readonly string[];
  seq: number;
};

/** The pane's key for This Browser, where documents kept in this browser are listed. */
export const THIS_BROWSER_PLACE_KEY = 'offline';

/**
 * What a drop on My Documents' root is said to add to, before it does: This Browser where the files will be kept
 * there (a guest where sign-in is offered), else My Documents (explorer-file-drop.md "While dragging").
 */
export const rootDropLabel = (keptInThisBrowser: boolean): string =>
  keptInThisBrowser ? 'This Browser' : 'My Documents';

/** The pane's key for a place: a folder's, else My Documents' root (useExplorerSelection's key). */
export const filePlaceKey = (place: FileDropPlace): string =>
  place.folderId ? `folder:${place.folderId}` : 'all';

/** (default) Files taken from one drop; a drop of more is refused whole, with its count. Safe range: 10 to 200. */
export const FILE_DROP_MAX_FILES = 50;
/** (default) How long dropped files wait for the Explorer to know who is here. Safe range: 2,000 to 30,000 ms. */
export const FILE_DROP_OWNER_WAIT_MS = 10_000;
/** (default) Said of a file still waiting when the Explorer has not learned who is here. */
export const FILE_DROP_NOT_READY = "LiveDoc isn't ready yet. Retry in a moment.";

export const tooManyFiles = (count: number) =>
  `LiveDoc takes up to ${FILE_DROP_MAX_FILES} files in one drop; this one had ${count}.`;

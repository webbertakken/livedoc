// What a reMarkable notebook made, kept on the document (docs/specs/020-import-export/remarkable-import.md "Notebook
// origin"): the notebook a document was made from, and the notebooks whose notes a board took. Untrusted on the way
// in, so each is validated whole; a value that fails is refused, never trimmed to fit.

import { DOCUMENT_DATE_SKEW_MS, isDocumentDate as isDate } from './document-dates';
import { isKeyId } from './key-id';

/**
 * One page of the notebook: its id, the tab it landed on, the tab revision the import left, and the fingerprint of the
 * tab's elements as it left them. `fingerprint` is null on a page recorded before fingerprints: it is compared by
 * revision alone (remarkable-import.md "Importing again").
 */
export type NotebookOriginPage = {
  pageId: string;
  tabId: string;
  rev: number;
  fingerprint: string | null;
};

/** A page as a client sends it: a client from before fingerprints leaves it out. */
export type NotebookOriginPageInput = Omit<NotebookOriginPage, 'fingerprint'> & {
  fingerprint?: string | null;
};

/** The notebook a document was made from; `syncedAt` is the api's clock when it last wrote this. */
export type NotebookOrigin = {
  notebookId: string;
  modifiedAt: number;
  syncedAt: number;
  pages: NotebookOriginPage[];
};

/** An origin as a client sends it: the api stamps `syncedAt` itself. */
export type NotebookOriginInput = Omit<NotebookOrigin, 'syncedAt' | 'pages'> & {
  pages: NotebookOriginPageInput[];
};

/** A notebook that wrote on a board: the layer its notes landed on, and their fingerprint as the import left them. */
export type NotebookNote = {
  notebookId: string;
  modifiedAt: number;
  tabId: string;
  layerId: string;
  fingerprint: string;
};

/** A document made from a notebook, as the listings by origin answer it. */
export type NotebookDocument = {
  documentId: string;
  name: string;
  folderId: string | null;
  teamId: string | null;
  inTrash: boolean;
  notebookOrigin: NotebookOrigin;
};

export const NOTEBOOK_ORIGIN_INVALID = 'invalid_notebook_origin';
// The most pages one origin records (the spec's "at most 2,000 pages", a default): far past any notebook a
// tablet keeps, small enough that the JSON stays a few hundred kilobytes.
export const NOTEBOOK_ORIGIN_MAX_PAGES = 2000;
// The most notebooks one board's notes record (R28, a default).
export const NOTEBOOK_NOTES_MAX = 100;
// `GET /api/documents?notebook=<id>`: the caller's live documents made from that notebook.
export const NOTEBOOK_QUERY = 'notebook';
// `GET /api/documents?notebooks=all`: every document the caller owns made from a notebook, the Trash included.
export const NOTEBOOKS_QUERY = 'notebooks';
export const NOTEBOOKS_ALL = 'all';

// A changeset fingerprint's form (agent-changesets.md CS6): 16 lowercase hex characters.
const FINGERPRINT = /^[0-9a-f]{16}$/;

export const isNotebookId = isKeyId;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isRev = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

const distinct = (values: string[]) => new Set(values).size === values.length;

function readPage(v: unknown): NotebookOriginPage | null {
  if (!isRecord(v)) return null;
  const { pageId, tabId, rev, fingerprint = null } = v;
  if (!isKeyId(pageId) || !isKeyId(tabId) || !isRev(rev)) return null;
  if (fingerprint !== null && !(typeof fingerprint === 'string' && FINGERPRINT.test(fingerprint)))
    return null;
  return { pageId, tabId, rev, fingerprint };
}

function readOrigin(v: unknown, syncedAt: number, now: number): NotebookOrigin | null {
  if (!isRecord(v)) return null;
  const { notebookId, modifiedAt, pages } = v;
  if (!isKeyId(notebookId) || !isDate(modifiedAt, now)) return null;
  if (!Array.isArray(pages) || pages.length > NOTEBOOK_ORIGIN_MAX_PAGES) return null;
  const read = pages.map(readPage);
  if (read.some((p) => p === null)) return null;
  const kept = read as NotebookOriginPage[];
  if (!distinct(kept.map((p) => p.pageId)) || !distinct(kept.map((p) => p.tabId))) return null;
  return { notebookId, modifiedAt, syncedAt, pages: kept };
}

function readNote(v: unknown, now: number): NotebookNote | null {
  if (!isRecord(v)) return null;
  const { notebookId, modifiedAt, tabId, layerId, fingerprint } = v;
  const ok =
    isKeyId(notebookId) &&
    isDate(modifiedAt, now) &&
    isKeyId(tabId) &&
    isKeyId(layerId) &&
    typeof fingerprint === 'string' &&
    FINGERPRINT.test(fingerprint);
  return ok ? { notebookId, modifiedAt, tabId, layerId, fingerprint } : null;
}

function readNotes(v: unknown, now: number): NotebookNote[] | null {
  if (!Array.isArray(v) || v.length > NOTEBOOK_NOTES_MAX) return null;
  const read = v.map((n) => readNote(n, now));
  if (read.some((n) => n === null)) return null;
  const kept = read as NotebookNote[];
  return distinct(kept.map((n) => n.notebookId)) ? kept : null;
}

/** A request's origin: null clears it; the api's `syncedAt` replaces any the client sent. */
export function readNotebookOrigin(
  v: unknown,
  syncedAt: number,
  now: number,
): { ok: true; origin: NotebookOrigin | null } | { ok: false } {
  if (v === null) return { ok: true, origin: null };
  const origin = readOrigin(v, syncedAt, now);
  return origin ? { ok: true, origin } : { ok: false };
}

/** A request's board notes: null clears them. */
export function readNotebookNotes(
  v: unknown,
  now: number,
): { ok: true; notes: NotebookNote[] | null } | { ok: false } {
  if (v === null) return { ok: true, notes: null };
  const notes = readNotes(v, now);
  return notes ? { ok: true, notes } : { ok: false };
}

// What was stored was valid when written, against a clock that has only moved on since.
const STORED_NOW = Number.MAX_SAFE_INTEGER - DOCUMENT_DATE_SKEW_MS;

function parse(json: string): unknown {
  try {
    return JSON.parse(json);
  } catch {
    return undefined;
  }
}

/** A stored origin, or null when there is none or it cannot be read. */
export function readStoredNotebookOrigin(json: string | null): NotebookOrigin | null {
  if (json === null) return null;
  const v = parse(json);
  if (!isRecord(v) || !isDate(v.syncedAt, STORED_NOW)) return null;
  return readOrigin(v, v.syncedAt, STORED_NOW);
}

/** Stored board notes, or null when there are none or they cannot be read. */
export function readStoredNotebookNotes(json: string | null): NotebookNote[] | null {
  return json === null ? null : readNotes(parse(json), STORED_NOW);
}

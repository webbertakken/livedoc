// What a reMarkable notebook made, on the document's D1 row (docs/specs/020-import-export/remarkable-import.md
// "Notebook origin"): its write beside a PUT, and the listings by origin a re-import and `notebook ls` read. The
// create writes both columns in its own INSERT (upsertDocumentMeta); a copy names its columns and so carries neither.

import {
  readStoredNotebookNotes,
  readStoredNotebookOrigin,
  type NotebookDocument,
  type NotebookNote,
  type NotebookOrigin,
} from '@livedoc/api-schema';
import type { Env } from '../types';

/** The columns a document read carries for the origin, read back by `readNotebookColumns`. */
export const NOTEBOOK_COLS = 'notebook_origin, notebook_notes';

export type NotebookColumns = { notebook_origin?: string | null; notebook_notes?: string | null };

/** A stored value that cannot be read is none, and said once in the log. */
export function readNotebookColumns(
  documentId: string,
  row: NotebookColumns,
): { notebookOrigin: NotebookOrigin | null; notebookNotes: NotebookNote[] | null } {
  const origin = row.notebook_origin ?? null;
  const notes = row.notebook_notes ?? null;
  const notebookOrigin = readStoredNotebookOrigin(origin);
  const notebookNotes = readStoredNotebookNotes(notes);
  if ((origin !== null && !notebookOrigin) || (notes !== null && !notebookNotes)) {
    console.warn('[notebook-origin] unreadable', { documentId });
  }
  return { notebookOrigin, notebookNotes };
}

/** The value a column stores: JSON, or NULL for none. */
export const notebookJson = (value: NotebookOrigin | NotebookNote[] | null | undefined) =>
  value ? JSON.stringify(value) : null;

/** A PUT's write: each field given is set (null clears it); an absent one is left alone. At least one is given. */
export async function setNotebookRecord(
  env: Env,
  documentId: string,
  record: { origin?: NotebookOrigin | null; notes?: NotebookNote[] | null },
): Promise<void> {
  const sets: string[] = [];
  const binds: (string | null)[] = [];
  if (record.origin !== undefined) {
    sets.push('notebook_origin = ?');
    binds.push(notebookJson(record.origin));
  }
  if (record.notes !== undefined) {
    sets.push('notebook_notes = ?');
    binds.push(notebookJson(record.notes));
  }
  await env.DB.prepare(`UPDATE documents SET ${sets.join(', ')} WHERE id = ?`)
    .bind(...binds, documentId)
    .run();
  console.info('[notebook-origin] written', {
    documentId,
    pages: record.origin === undefined ? undefined : (record.origin?.pages.length ?? null),
    notes: record.notes === undefined ? undefined : (record.notes?.length ?? null),
  });
}

type NotebookRow = {
  id: string;
  name: string;
  folder_id: string | null;
  team_id: string | null;
  trashed_at: number | null;
  notebook_origin: string;
};

/**
 * The caller's documents made from a notebook, newest saved first: those of one notebook and live only, or with
 * `notebookId` null every one, the Trash included.
 */
export async function listNotebookDocuments(
  env: Env,
  ownerId: string,
  notebookId: string | null,
): Promise<NotebookDocument[]> {
  const where =
    notebookId === null
      ? 'owner_id = ?1 AND notebook_id IS NOT NULL'
      : 'owner_id = ?1 AND notebook_id = ?2 AND trashed_at IS NULL';
  const { results } = await env.DB.prepare(
    `SELECT id, name, folder_id, team_id, trashed_at, notebook_origin FROM documents
      WHERE ${where} ORDER BY saved_at DESC`,
  )
    .bind(...(notebookId === null ? [ownerId] : [ownerId, notebookId]))
    .all<NotebookRow>();
  return results.flatMap((row) => {
    const { notebookOrigin } = readNotebookColumns(row.id, row);
    if (!notebookOrigin) return [];
    return [
      {
        documentId: row.id,
        name: row.name,
        folderId: row.folder_id,
        teamId: row.team_id ?? null,
        inTrash: row.trashed_at !== null,
        notebookOrigin,
      },
    ];
  });
}

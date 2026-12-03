// The notebook origin's doors on /api/documents (docs/specs/020-import-export/remarkable-import.md "Notebook origin"):
// reading `notebookOrigin` and `notebookNotes` from a create's or a PUT's body, and the listings by origin.

import {
  NOTEBOOK_ORIGIN_INVALID,
  NOTEBOOK_QUERY,
  NOTEBOOKS_ALL,
  NOTEBOOKS_QUERY,
  isNotebookId,
  readNotebookNotes,
  readNotebookOrigin,
  type NotebookNote,
  type NotebookOrigin,
} from '@livedoc/api-schema';
import { listNotebookDocuments } from '../db';
import { json } from '../responses';
import type { RouteContext } from './context';

/** What a body asks of the record: each field absent (`undefined`), cleared (`null`) or set. */
export type NotebookRecord = {
  origin?: NotebookOrigin | null;
  notes?: NotebookNote[] | null;
};

function refused(route: string, reason: string): Response {
  console.warn('[notebook-origin] refused', { route, reason });
  return json({ error: NOTEBOOK_ORIGIN_INVALID }, { status: 400 });
}

/** The body's origin and notes, validated whole before anything is written; a refusal is the 400 to answer. */
export function readNotebookRecord(
  body: { notebookOrigin?: unknown; notebookNotes?: unknown },
  route: string,
): NotebookRecord | Response {
  const now = Date.now();
  const record: NotebookRecord = {};
  if (body.notebookOrigin !== undefined) {
    const read = readNotebookOrigin(body.notebookOrigin, now, now);
    if (!read.ok) return refused(route, 'origin');
    record.origin = read.origin;
  }
  if (body.notebookNotes !== undefined) {
    const read = readNotebookNotes(body.notebookNotes, now);
    if (!read.ok) return refused(route, 'notes');
    record.notes = read.notes;
  }
  return record;
}

export const asksNotebookRecord = (record: NotebookRecord) =>
  record.origin !== undefined || record.notes !== undefined;

/**
 * `GET /api/documents?notebook=<id>` and `?notebooks=all`, or null when the request asks neither. The caller's own
 * documents: a re-import finds the one an earlier import made, from any machine.
 */
export async function answerNotebookListing(
  ctx: RouteContext,
  owner: string,
): Promise<Response | null> {
  const params = ctx.url.searchParams;
  const one = params.get(NOTEBOOK_QUERY);
  const all = params.get(NOTEBOOKS_QUERY);
  if (one === null && all === null) return null;
  if (one !== null) {
    if (!isNotebookId(one)) return refused('list', 'notebook');
    return json({ notebooks: await listNotebookDocuments(ctx.env, owner, one) });
  }
  if (all !== NOTEBOOKS_ALL) return refused('list', 'notebooks');
  return json({ notebooks: await listNotebookDocuments(ctx.env, owner, null) });
}

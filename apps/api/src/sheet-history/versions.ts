// A spreadsheet's versions (docs/specs/029-sheets/sheet-store.md "Taking a version", "The history's api"): listed,
// named, and the current one named. A version is taken inside a stamp of its own (stamp.ts), so the writes after it
// are always after its mark.
import { SHEET_NAMED_VERSIONS_MAX, SHEET_VERSION_NAME_MAX_CHARS } from '@livedoc/sheets';
import type { DocumentEnv } from '../types';
import { historyStamp, takeVersionStatements, type HistoryPerson } from './stamp';

export type HistoryEditor = {
  readonly key: string | null;
  readonly name: string | null;
  readonly color: string | null;
};

export type SheetVersionRecord = {
  readonly id: string;
  readonly seq: number;
  readonly kind: 'automatic' | 'named';
  readonly name: string | null;
  readonly takenAt: number;
  readonly takenBy: HistoryEditor | null;
  readonly restoredFrom: string | null;
  readonly editors: readonly HistoryEditor[];
};

export type HistoryTrim = { readonly at: number; readonly why: 'cap' | 'write_too_large' };

type VersionRow = {
  id: string;
  seq: number;
  kind: 'automatic' | 'named';
  name: string | null;
  taken_at: number;
  taken_by_key: string | null;
  taken_by_name: string | null;
  taken_by_color: string | null;
  restored_from: string | null;
  editors: string;
};

const fromRow = (r: VersionRow): SheetVersionRecord => ({
  id: r.id,
  seq: r.seq,
  kind: r.kind,
  name: r.name,
  takenAt: r.taken_at,
  takenBy: r.taken_by_key
    ? { key: r.taken_by_key, name: r.taken_by_name, color: r.taken_by_color }
    : null,
  restoredFrom: r.restored_from,
  editors: JSON.parse(r.editors) as HistoryEditor[],
});

/** The versions, newest first, and the history's trimmed mark. */
export async function listVersions(
  env: DocumentEnv,
  documentId: string,
): Promise<{ versions: SheetVersionRecord[]; trimmed: HistoryTrim | null }> {
  const [rows, trim] = await Promise.all([
    env.DOCUMENT_DB.prepare(
      `SELECT id, seq, kind, name, taken_at, taken_by_key, taken_by_name, taken_by_color, restored_from, editors
         FROM sheet_versions WHERE document_id = ? ORDER BY seq DESC`,
    )
      .bind(documentId)
      .all<VersionRow>(),
    env.DOCUMENT_DB.prepare('SELECT at, why FROM sheet_history_trim WHERE document_id = ?')
      .bind(documentId)
      .first<HistoryTrim>(),
  ]);
  return { versions: rows.results.map(fromRow), trimmed: trim ?? null };
}

/** One version, or null when the document holds no such version. */
export async function readVersionRecord(
  env: DocumentEnv,
  documentId: string,
  versionId: string,
): Promise<SheetVersionRecord | null> {
  const row = await env.DOCUMENT_DB.prepare(
    `SELECT id, seq, kind, name, taken_at, taken_by_key, taken_by_name, taken_by_color, restored_from, editors
       FROM sheet_versions WHERE document_id = ? AND id = ?`,
  )
    .bind(documentId, versionId)
    .first<VersionRow>();
  return row ? fromRow(row) : null;
}

export type NameRefusal =
  'version_name_invalid' | 'version_name_too_long' | 'named_versions_full' | 'version_not_found';

const nameProblem = (name: string): NameRefusal | null =>
  [...name].length > SHEET_VERSION_NAME_MAX_CHARS ? 'version_name_too_long' : null;

async function namedCount(env: DocumentEnv, documentId: string, except: string | null) {
  const row = await env.DOCUMENT_DB.prepare(
    "SELECT count(*) AS n FROM sheet_versions WHERE document_id = ? AND kind = 'named' AND id IS NOT ?",
  )
    .bind(documentId, except)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** Takes a version of now, inside a stamp of its own, unless one was taken at the newest write: then that one.
 *  Answers its id, or null for a document with no history. */
export async function takeVersionNow(
  env: DocumentEnv,
  documentId: string,
  take: {
    kind: 'automatic' | 'named';
    name: string | null;
    by: HistoryPerson;
    restoredFrom: string | null;
  },
  now: number,
): Promise<string | null> {
  const id = crypto.randomUUID();
  // A version alone writes nothing: its stamp has no writer, so it adds no editor.
  const stamp = historyStamp(env, documentId, null, now);
  await env.DOCUMENT_DB.batch([
    ...stamp.start,
    ...takeVersionStatements(env, documentId, { id, at: now, ...take }),
    ...stamp.end,
  ]);
  const taken = await env.DOCUMENT_DB.prepare(
    'SELECT id FROM sheet_versions WHERE document_id = ? AND id = ?',
  )
    .bind(documentId, id)
    .first<{ id: string }>();
  return taken?.id ?? null;
}

/** The newest version when nothing was written since it (no record after its mark), else null. */
async function newestUnchanged(env: DocumentEnv, documentId: string): Promise<string | null> {
  const row = await env.DOCUMENT_DB.prepare(
    `SELECT v.id FROM sheet_versions v
      WHERE v.document_id = ? AND v.seq = (SELECT max(seq) FROM sheet_versions WHERE document_id = v.document_id)
        AND NOT EXISTS (SELECT 1 FROM sheet_history_cells r WHERE r.document_id = v.document_id AND r.seq > v.seq)
        AND NOT EXISTS (SELECT 1 FROM sheet_history_sheets r WHERE r.document_id = v.document_id AND r.seq > v.seq)
        AND NOT EXISTS (SELECT 1 FROM sheet_history_axes r WHERE r.document_id = v.document_id AND r.seq > v.seq)
        AND NOT EXISTS (SELECT 1 FROM sheet_history_workbook r WHERE r.document_id = v.document_id AND r.seq > v.seq)`,
  )
    .bind(documentId)
    .first<{ id: string }>();
  return row?.id ?? null;
}

/** Names, renames or (an empty name) unnames a version. */
export async function nameVersion(
  env: DocumentEnv,
  documentId: string,
  versionId: string,
  name: string,
): Promise<NameRefusal | null> {
  const trimmed = name.trim();
  const problem = nameProblem(trimmed);
  if (problem) return problem;
  const version = await readVersionRecord(env, documentId, versionId);
  if (!version) return 'version_not_found';
  if (trimmed && (await namedCount(env, documentId, versionId)) >= SHEET_NAMED_VERSIONS_MAX)
    return 'named_versions_full';
  await env.DOCUMENT_DB.prepare(
    'UPDATE sheet_versions SET kind = ?, name = ? WHERE document_id = ? AND id = ?',
  )
    .bind(trimmed ? 'named' : 'automatic', trimmed || null, documentId, versionId)
    .run();
  return null;
}

/** Names the current version: the newest when nothing was written since it, else a version of now. */
export async function nameCurrentVersion(
  env: DocumentEnv,
  documentId: string,
  name: string,
  by: HistoryPerson,
  now: number,
): Promise<{ id: string } | { refused: NameRefusal }> {
  const trimmed = name.trim();
  const problem = nameProblem(trimmed) ?? (trimmed ? null : 'version_name_invalid');
  if (problem) return { refused: problem };
  const unchanged = await newestUnchanged(env, documentId);
  if ((await namedCount(env, documentId, unchanged)) >= SHEET_NAMED_VERSIONS_MAX)
    return { refused: 'named_versions_full' };
  if (unchanged) {
    await nameVersion(env, documentId, unchanged, trimmed);
    return { id: unchanged };
  }
  const id = await takeVersionNow(
    env,
    documentId,
    { kind: 'named', name: trimmed, by, restoredFrom: null },
    now,
  );
  return id ? { id } : { refused: 'version_not_found' };
}

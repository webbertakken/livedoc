// Who edited a spreadsheet (docs/specs/029-sheets/settings.md "Activity Dashboard"): the writers its history log
// names, each by their newest write, and those whose writes were trimmed by the newest kept version naming them. A
// write the room could not name (no key) is no one's. Viewers are never read: an open is private to its maker.
import type { SheetActivityDto, SheetActivityEditorDto } from '@livedoc/api-schema';
import type { DocumentEnv } from '../types';
import type { HistoryEditor } from './versions';

type WriterRow = { key: string; name: string | null; color: string | null; at: number };
type VersionRow = { taken_at: number; editors: string };
type TrimRow = { trimmed_at: number | null; oldest_write: number | null };

const newestFirst = (a: SheetActivityEditorDto, b: SheetActivityEditorDto) =>
  b.lastEditedAt - a.lastEditedAt || a.key.localeCompare(b.key);

/** The editors, the most recent first, and when the kept history starts (null when nothing was trimmed). */
export async function readSheetActivity(
  env: DocumentEnv,
  documentId: string,
): Promise<SheetActivityDto> {
  const db = env.DOCUMENT_DB;
  const [writers, versions, trim] = await db.batch([
    // SQLite takes the bare columns from the row max(seq) picks: each writer's newest write.
    db
      .prepare(
        `SELECT by_key AS key, by_name AS name, by_color AS color, at, max(seq) AS seq
           FROM sheet_history_writes WHERE document_id = ? AND by_key IS NOT NULL GROUP BY by_key`,
      )
      .bind(documentId),
    db
      .prepare(
        'SELECT taken_at, editors FROM sheet_versions WHERE document_id = ? ORDER BY seq DESC',
      )
      .bind(documentId),
    db
      .prepare(
        `SELECT (SELECT at FROM sheet_history_trim WHERE document_id = ?1) AS trimmed_at,
                (SELECT min(at) FROM sheet_history_writes WHERE document_id = ?1) AS oldest_write`,
      )
      .bind(documentId),
  ]);
  const byKey = new Map<string, SheetActivityEditorDto>();
  for (const w of writers!.results as WriterRow[])
    byKey.set(w.key, { key: w.key, name: w.name, color: w.color, lastEditedAt: w.at });
  for (const v of versions!.results as VersionRow[])
    for (const e of JSON.parse(v.editors) as HistoryEditor[])
      if (e.key !== null && !byKey.has(e.key))
        byKey.set(e.key, { key: e.key, name: e.name, color: e.color, lastEditedAt: v.taken_at });
  // The one row the scalar subqueries make.
  const mark = (trim!.results as TrimRow[])[0]!;
  const keptFrom = mark.trimmed_at === null ? null : (mark.oldest_write ?? mark.trimmed_at);
  return { editors: [...byKey.values()].sort(newestFirst), keptFrom };
}

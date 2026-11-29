// A version as the history reads it (docs/specs/029-sheets/sheet-store.md "History", "The history's api"): the
// workbook now with each thing changed since the version's mark put back as the log's earliest record after it.
// Answered as a delta: only what differs now, which the browser lays over the workbook it holds (the restore lays it
// over the store).
import { cellFormatSql } from '../db/sheet-styles';
import type { DocumentEnv } from '../types';

export type VersionShapeSheet = {
  readonly id: string;
  readonly tabId: string;
  readonly title: string;
};

/** A cell as it was at the version, or null where it was empty. */
export type VersionCell = {
  readonly r: string;
  readonly c: string;
  readonly was: { input: string | null; format: string | null; note: string | null } | null;
};

export type VersionSheetDelta = {
  /** The sheet did not exist at the version (it was made since). */
  readonly absent?: true;
  /** Its title and layout (without its order) as they were, where they changed since. */
  readonly title?: string;
  readonly layout?: string;
  /** Its order chunks as they were, where they changed since; null for a chunk made since. */
  readonly axes?: { r: Record<number, string | null>; c: Record<number, string | null> };
  readonly cells: VersionCell[];
};

export type VersionDelta = {
  readonly seq: number;
  readonly shape: readonly VersionShapeSheet[];
  readonly sheets: Record<string, VersionSheetDelta>;
  /** The workbook's settings and named functions as they were, where they changed since. */
  readonly workbook?: { settings: string; functions: string | null };
};

type VersionRow = { seq: number; shape: string };

/** The version's mark and shape, or null when the document holds no such version. */
export async function readVersionMark(
  env: DocumentEnv,
  documentId: string,
  versionId: string,
): Promise<VersionRow | null> {
  return env.DOCUMENT_DB.prepare(
    'SELECT seq, shape FROM sheet_versions WHERE document_id = ? AND id = ?',
  )
    .bind(documentId, versionId)
    .first<VersionRow>();
}

const sheetDelta = (sheets: Record<string, VersionSheetDelta>, id: string) =>
  (sheets[id] ??= { cells: [] }) as {
    -readonly [K in keyof VersionSheetDelta]: VersionSheetDelta[K];
  };

/** What differs now from the state at `seq` (a mark), by sheet. */
export async function readStateAt(
  env: DocumentEnv,
  documentId: string,
  seq: number,
  shape: readonly VersionShapeSheet[],
): Promise<VersionDelta> {
  const db = env.DOCUMENT_DB;
  const sheets: Record<string, VersionSheetDelta> = {};
  // A window record holds the state at its window; the earliest at or after the mark is the state at the mark,
  // since a change between them would have left a record at an earlier window.
  const [titles, axes, workbook, cells] = await Promise.all([
    db
      .prepare(
        `SELECT sheet_id, existed, title, layout FROM sheet_history_sheets h
          WHERE h.document_id = ? AND h.window = (SELECT min(window) FROM sheet_history_sheets x
                 WHERE x.document_id = h.document_id AND x.sheet_id = h.sheet_id AND x.window >= ?)`,
      )
      .bind(documentId, seq)
      .all<{ sheet_id: string; existed: number; title: string | null; layout: string | null }>(),
    db
      .prepare(
        `SELECT sheet_id, axis, chunk, existed, ids FROM sheet_history_axes h
          WHERE h.document_id = ? AND h.window = (SELECT min(window) FROM sheet_history_axes x
                 WHERE x.document_id = h.document_id AND x.sheet_id = h.sheet_id AND x.axis = h.axis
                   AND x.chunk = h.chunk AND x.window >= ?)`,
      )
      .bind(documentId, seq)
      .all<{
        sheet_id: string;
        axis: 'r' | 'c';
        chunk: number;
        existed: number;
        ids: string | null;
      }>(),
    db
      .prepare(
        `SELECT settings, functions FROM sheet_history_workbook
          WHERE document_id = ? AND window >= ? ORDER BY window LIMIT 1`,
      )
      .bind(documentId, seq)
      .first<{ settings: string; functions: string | null }>(),
    // Each cell's earliest record after the mark: the cell as it was at it.
    db
      .prepare(
        `SELECT c.sheet_id, c.row_id, c.col_id, c.existed, c.input, ${cellFormatSql('c')} AS format, c.note
           FROM sheet_history_cells c
          WHERE c.document_id = ? AND c.seq > ?
            AND c.seq = (SELECT min(x.seq) FROM sheet_history_cells x
                          WHERE x.document_id = c.document_id AND x.sheet_id = c.sheet_id
                            AND x.row_id = c.row_id AND x.col_id = c.col_id AND x.seq > ?)`,
      )
      .bind(documentId, seq, seq)
      .all<{
        sheet_id: string;
        row_id: string;
        col_id: string;
        existed: number;
        input: string | null;
        format: string | null;
        note: string | null;
      }>(),
  ]);
  for (const t of titles.results) {
    const d = sheetDelta(sheets, t.sheet_id);
    if (!t.existed) d.absent = true;
    else {
      d.title = t.title ?? '';
      d.layout = t.layout ?? '{}';
    }
  }
  for (const a of axes.results) {
    const d = sheetDelta(sheets, a.sheet_id);
    d.axes ??= { r: {}, c: {} };
    d.axes[a.axis][a.chunk] = a.existed ? a.ids : null;
  }
  for (const c of cells.results)
    sheetDelta(sheets, c.sheet_id).cells.push({
      r: c.row_id,
      c: c.col_id,
      was: c.existed ? { input: c.input, format: c.format, note: c.note } : null,
    });
  return { seq, shape, sheets, ...(workbook ? { workbook } : {}) };
}

/** The version's delta, or null when the document holds no such version. */
export async function readVersion(
  env: DocumentEnv,
  documentId: string,
  versionId: string,
): Promise<VersionDelta | null> {
  const mark = await readVersionMark(env, documentId, versionId);
  if (!mark) return null;
  return readStateAt(env, documentId, mark.seq, JSON.parse(mark.shape) as VersionShapeSheet[]);
}

export type VersionChange = {
  readonly sheetId: string;
  readonly r: string;
  readonly c: string;
  readonly editor: { key: string | null; name: string | null; color: string | null };
};

/** The cells changed in `(from, to]`, each with the last to change it, at most `limit`. */
export async function readChanges(
  env: DocumentEnv,
  documentId: string,
  from: number,
  to: number,
  limit: number,
): Promise<VersionChange[]> {
  const rows = await env.DOCUMENT_DB.prepare(
    `SELECT c.sheet_id, c.row_id, c.col_id, w.by_key, w.by_name, w.by_color
       FROM sheet_history_cells c
       LEFT JOIN sheet_history_writes w ON w.document_id = c.document_id AND w.seq = c.seq
      WHERE c.document_id = ? AND c.seq > ? AND c.seq <= ?
        AND c.seq = (SELECT max(x.seq) FROM sheet_history_cells x
                      WHERE x.document_id = c.document_id AND x.sheet_id = c.sheet_id AND x.row_id = c.row_id
                        AND x.col_id = c.col_id AND x.seq > ? AND x.seq <= ?)
      LIMIT ?`,
  )
    .bind(documentId, from, to, from, to, limit)
    .all<{
      sheet_id: string;
      row_id: string;
      col_id: string;
      by_key: string | null;
      by_name: string | null;
      by_color: string | null;
    }>();
  return rows.results.map((r) => ({
    sheetId: r.sheet_id,
    r: r.row_id,
    c: r.col_id,
    editor: { key: r.by_key, name: r.by_name, color: r.by_color },
  }));
}

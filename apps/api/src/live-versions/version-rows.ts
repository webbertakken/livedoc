// A live tab's versions as the room's rows hold them (docs/specs/034-text-documents/live-editing-and-storage.md
// "Versions"; docs/specs/035-pdf-documents/version-history.md "What a version is"): read in order, written one at a
// time, and answered on the wire. A version reads whole as its state vector with its own deletions and every earlier
// kept version's in its term; a kind whose state is never replaced keeps one term.
import type { TextDocumentVersionDto, VersionEditorDto } from '@livedoc/api-schema';
import { VersionSnapshots } from '@livedoc/live-updates';
import { base64OfBytes } from '@livedoc/text-documents';
import { fromBlob, toBlob } from '../db/blob';
import type { DocumentEnv } from '../types';

export type VersionKind = 'automatic' | 'named';

/** The room's tables a versioned kind keeps its versions, writers and last edit in. */
export type VersionTables = {
  readonly versions: string;
  readonly clients: string;
  readonly pendingDeletions: string;
  readonly lastEdits: string;
};

export type VersionRow = {
  readonly tabId: string;
  readonly seq: number;
  readonly id: string;
  readonly kind: VersionKind;
  readonly name: string | null;
  readonly takenAt: number;
  readonly takenBy: VersionEditorDto | null;
  readonly restoredFrom: string | null;
  readonly stateVector: Uint8Array;
  readonly deletions: Uint8Array;
  readonly editors: readonly VersionEditorDto[];
  /** Each editor's deletions in it, by key, encoded. */
  readonly deletedBy: Readonly<Record<string, string>>;
  readonly bytes: number;
  /** The term of live changes it is a point in: one Yjs history, which a replacement of the state ends. */
  readonly term: number;
  /** What the state stood on (a PDF's stored file); null for a kind whose state stands on nothing. */
  readonly blob: string | null;
  /** Why the state was replaced, for the version a replacement opened; else null. */
  readonly reason: string | null;
  /** Kept for good, whatever its name: its name can't be removed (a signed PDF's). */
  readonly pinned: boolean;
};

type Record_ = Record<string, unknown>;

const parsed = <T>(text: unknown, fallback: T): T => {
  try {
    return typeof text === 'string' ? (JSON.parse(text) as T) : fallback;
  } catch {
    return fallback;
  }
};

function rowOf(r: Record_): VersionRow {
  const takenBy =
    typeof r.taken_by === 'string'
      ? {
          key: r.taken_by,
          name: (r.taken_by_name as string | null) ?? null,
          color: (r.taken_by_color as string | null) ?? null,
        }
      : null;
  return {
    tabId: r.tab_id as string,
    seq: r.seq as number,
    id: r.id as string,
    kind: r.kind === 'named' ? 'named' : 'automatic',
    name: (r.name as string | null) ?? null,
    takenAt: r.taken_at as number,
    takenBy,
    restoredFrom: (r.restored_from as string | null) ?? null,
    stateVector: fromBlob(r.state_vector),
    deletions: fromBlob(r.deletions),
    editors: parsed<VersionEditorDto[]>(r.editors, []),
    deletedBy: parsed<Record<string, string>>(r.deleted_by, {}),
    bytes: r.bytes as number,
    term: (r.term as number | null) ?? 0,
    blob: (r.blob as string | null) ?? null,
    reason: (r.reason as string | null) ?? null,
    pinned: r.pinned === 1,
  };
}

/** The bytes a row holds: what thinning and the caps weigh. */
export function rowBytes(row: Omit<VersionRow, 'bytes'>): number {
  return (
    row.stateVector.byteLength +
    row.deletions.byteLength +
    JSON.stringify(row.editors).length +
    JSON.stringify(row.deletedBy).length
  );
}

/** Every version of the tab, oldest first. */
export async function versionRows(
  env: DocumentEnv,
  tables: Pick<VersionTables, 'versions'>,
  tabId: string,
): Promise<VersionRow[]> {
  const { results } = await env.DOCUMENT_DB.prepare(
    `SELECT * FROM ${tables.versions} WHERE tab_id = ? ORDER BY seq`,
  )
    .bind(tabId)
    .all<Record_>();
  return (results ?? []).map(rowOf);
}

/** Writes the row as it stands: a new version, or one that thinning or naming changed. */
export function putVersionStatement(
  env: DocumentEnv,
  tables: Pick<VersionTables, 'versions'>,
  row: VersionRow,
): D1PreparedStatement {
  return env.DOCUMENT_DB.prepare(
    `INSERT INTO ${tables.versions} (tab_id, seq, id, kind, name, taken_at, taken_by, taken_by_name,
       taken_by_color, restored_from, state_vector, deletions, editors, deleted_by, bytes, term, blob, reason, pinned)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (tab_id, seq) DO UPDATE SET kind = excluded.kind, name = excluded.name,
       deletions = excluded.deletions, editors = excluded.editors, deleted_by = excluded.deleted_by,
       bytes = excluded.bytes`,
  ).bind(
    row.tabId,
    row.seq,
    row.id,
    row.kind,
    row.name,
    row.takenAt,
    row.takenBy?.key ?? null,
    row.takenBy?.name ?? null,
    row.takenBy?.color ?? null,
    row.restoredFrom,
    toBlob(row.stateVector),
    toBlob(row.deletions),
    JSON.stringify(row.editors),
    JSON.stringify(row.deletedBy),
    row.bytes,
    row.term,
    row.blob,
    row.reason,
    row.pinned ? 1 : 0,
  );
}

export function dropVersionStatement(
  env: DocumentEnv,
  tables: Pick<VersionTables, 'versions'>,
  tabId: string,
  id: string,
): D1PreparedStatement {
  return env.DOCUMENT_DB.prepare(`DELETE FROM ${tables.versions} WHERE tab_id = ? AND id = ?`).bind(
    tabId,
    id,
  );
}

/** The version as the wire lists it. */
export function versionDto(row: VersionRow): TextDocumentVersionDto {
  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    takenAt: row.takenAt,
    takenBy: row.takenBy,
    restoredFrom: row.restoredFrom,
    editors: [...row.editors],
  };
}

/**
 * The version at `index` of the rows (oldest first) read whole, encoded, from the deletions of its term's versions up
 * to it; the empty snapshot for none (before a term's first).
 */
export function snapshotAt(rows: readonly VersionRow[], index: number): Uint8Array {
  const row = rows[index];
  if (!row) return VersionSnapshots.encodedSnapshotOf(null, []);
  return VersionSnapshots.encodedSnapshotOf(
    row.stateVector,
    rows
      .slice(0, index + 1)
      .filter((r) => r.term === row.term)
      .map((r) => r.deletions),
  );
}

/** The index of the version before `index` in the same term; -1 where it is its term's first. */
export function previousInTerm(rows: readonly VersionRow[], index: number): number {
  const term = rows[index]?.term;
  for (let i = index - 1; i >= 0; i -= 1) if (rows[i]!.term === term) return i;
  return -1;
}

/** One version read whole: its snapshot and the one before it in its term, and who wrote what; null for none. */
export function versionReadParts(
  rows: readonly VersionRow[],
  versionId: string,
  clients: ReadonlyMap<number, VersionEditorDto>,
): {
  row: VersionRow;
  snapshot: string;
  previous: string;
  clients: Record<string, VersionEditorDto>;
  deletedBy: Record<string, string>;
} | null {
  const index = rows.findIndex((r) => r.id === versionId);
  if (index < 0) return null;
  const row = rows[index]!;
  return {
    row,
    snapshot: base64OfBytes(snapshotAt(rows, index)),
    previous: base64OfBytes(snapshotAt(rows, previousInTerm(rows, index))),
    clients: Object.fromEntries([...clients].map(([client, author]) => [String(client), author])),
    deletedBy: { ...row.deletedBy },
  };
}

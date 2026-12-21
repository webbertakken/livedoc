// A PDF tab's terms (docs/specs/035-pdf-documents/version-history.md "What a version is", "Across a replacement"): a
// term is a stored file's time as the tab's stored file; each replacement starts the next, keeping the live changes of
// the one it ended beside its previous version, so every version taken in it still reads.
import { PDF_CHUNK_BYTES } from '@livedoc/pdf-documents';
import { fromBlob, toBlob } from '../db/blob';
import { outboxTrigger } from '../document-room/outbox-trigger';
import type { VersionTables } from '../live-versions/version-rows';
import { versionTablesStep } from '../live-versions/version-schema';
import type { DocumentEnv } from '../types';

/** A tab's first term: the file it was made with. */
export const FIRST_PDF_TERM = 1;

export const PDF_VERSION_TABLES: VersionTables = {
  versions: 'pdf_versions',
  clients: 'pdf_version_clients',
  pendingDeletions: 'pdf_version_pending_deletions',
  lastEdits: 'pdf_last_edits',
};

/**
 * The room's schema step: the versions, the term each tab is in, the term each previous version ended, and the live
 * changes each kept. A version named or unnamed, taken or thinned tells the tab again, whose holds it changes
 * (blob-store.md "Holds and retention": a named version keeps its file).
 */
export const PDF_VERSIONS_STEP = `
${versionTablesStep(PDF_VERSION_TABLES)}
CREATE TABLE IF NOT EXISTS pdf_terms (
  tab_id TEXT    PRIMARY KEY REFERENCES tabs (id) ON DELETE CASCADE,
  term   INTEGER NOT NULL
);

ALTER TABLE pdf_previous ADD COLUMN term INTEGER;

CREATE TABLE IF NOT EXISTS pdf_previous_changes (
  tab_id TEXT    NOT NULL REFERENCES tabs (id) ON DELETE CASCADE,
  term   INTEGER NOT NULL,
  seq    INTEGER NOT NULL,
  bytes  BLOB    NOT NULL,
  PRIMARY KEY (tab_id, term, seq)
);
${outboxTrigger(
  'outbox_pdf_version_insert',
  'AFTER INSERT ON pdf_versions',
  "SELECT document_id, 'tab', NEW.tab_id FROM document_tabs WHERE tab_id = NEW.tab_id",
)}
${outboxTrigger(
  'outbox_pdf_version_kind',
  'AFTER UPDATE OF kind ON pdf_versions',
  "SELECT document_id, 'tab', NEW.tab_id FROM document_tabs WHERE tab_id = NEW.tab_id",
)}
${outboxTrigger(
  'outbox_pdf_version_delete',
  'AFTER DELETE ON pdf_versions',
  "SELECT document_id, 'tab', OLD.tab_id FROM document_tabs WHERE tab_id = OLD.tab_id",
)}
`;

/** The term the tab's live changes are in now. */
export async function currentPdfTerm(env: DocumentEnv, tabId: string): Promise<number> {
  const row = await env.DOCUMENT_DB.prepare('SELECT term FROM pdf_terms WHERE tab_id = ?')
    .bind(tabId)
    .first<{ term: number }>();
  return row?.term ?? FIRST_PDF_TERM;
}

/**
 * The statements a replacement writes of its terms, in its own transaction: the term it ends keeps its live changes,
 * in rows the room can hold (none where the history is cut), and the next begins.
 */
export function pdfTermEndStatements(
  env: DocumentEnv,
  tabId: string,
  ended: { term: number; state: Uint8Array | null },
): D1PreparedStatement[] {
  const db = env.DOCUMENT_DB;
  const chunks: D1PreparedStatement[] = [];
  const state = ended.state ?? new Uint8Array();
  for (let at = 0, seq = 0; at < state.byteLength; at += PDF_CHUNK_BYTES, seq += 1)
    chunks.push(
      db
        .prepare(
          'INSERT OR REPLACE INTO pdf_previous_changes (tab_id, term, seq, bytes) VALUES (?, ?, ?, ?)',
        )
        .bind(tabId, ended.term, seq, toBlob(state.subarray(at, at + PDF_CHUNK_BYTES))),
    );
  return [
    ...chunks,
    db
      .prepare(
        `INSERT INTO pdf_terms (tab_id, term) VALUES (?, ?)
         ON CONFLICT (tab_id) DO UPDATE SET term = excluded.term`,
      )
      .bind(tabId, ended.term + 1),
  ];
}

/**
 * The statements that cut a tab's history (version-history.md "Across a replacement"): every version and every term's
 * kept live changes go, for a replacement that must leave nothing earlier behind.
 */
export function pdfHistoryCutStatements(env: DocumentEnv, tabId: string): D1PreparedStatement[] {
  const db = env.DOCUMENT_DB;
  return [
    db.prepare(`DELETE FROM ${PDF_VERSION_TABLES.versions} WHERE tab_id = ?`).bind(tabId),
    db.prepare('DELETE FROM pdf_previous_changes WHERE tab_id = ?').bind(tabId),
  ];
}

/** An earlier term's live changes as it ended, one update; null when none are kept. */
export async function keptPdfChanges(
  env: DocumentEnv,
  tabId: string,
  term: number,
): Promise<Uint8Array | null> {
  const { results } = await env.DOCUMENT_DB.prepare(
    'SELECT bytes FROM pdf_previous_changes WHERE tab_id = ? AND term = ? ORDER BY seq',
  )
    .bind(tabId, term)
    .all<{ bytes: unknown }>();
  if (!results || results.length === 0) return null;
  const parts = results.map((row) => fromBlob(row.bytes));
  const whole = new Uint8Array(parts.reduce((n, part) => n + part.byteLength, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.byteLength;
  }
  return whole;
}

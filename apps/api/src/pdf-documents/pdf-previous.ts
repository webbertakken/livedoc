// A PDF tab's previous versions (docs/specs/035-pdf-documents/saving.md "Previous versions and version history";
// live-editing-and-storage.md "Replacing the stored file"): every stored file a tab held before the one it names,
// kept by the room beside the tab, with when it was replaced, why, and the term it ended. The tab holds each one's
// bytes until its day, or for good while a named version is in its term (docs/specs/006-document/blob-store.md "Holds
// and retention"; docs/specs/035-pdf-documents/version-history.md "Across a replacement").
import type { PdfStoredToldReason } from '@livedoc/api-schema';
import { FILE_PREVIOUS_VERSION_DAYS, type BlobKey } from '@livedoc/document';
import type { DocumentEnv } from '../types';

const DAY_MS = 86_400_000;

/** The room's schema step: a tab's previous versions go with the tab. */
export const PDF_PREVIOUS_STEP = `
CREATE TABLE IF NOT EXISTS pdf_previous (
  tab_id      TEXT    NOT NULL REFERENCES tabs (id) ON DELETE CASCADE,
  blob        TEXT    NOT NULL,
  size        INTEGER NOT NULL,
  replaced_at INTEGER NOT NULL,
  reason      TEXT    NOT NULL,
  PRIMARY KEY (tab_id, replaced_at, blob)
);
`;

export type PreviousStoredFile = {
  readonly blob: BlobKey;
  readonly size: number;
  readonly replacedAt: number;
  /** Held for good: a named version is in the term it ended. */
  readonly kept: boolean;
};

/** The day a previous version's bytes stop being held; null while a named version keeps it. */
export const previousVersionHeldUntil = ({
  replacedAt,
  kept,
}: Pick<PreviousStoredFile, 'replacedAt' | 'kept'>): number | null =>
  kept ? null : replacedAt + FILE_PREVIOUS_VERSION_DAYS * DAY_MS;

/** SQL true where the previous version `p` is kept for good by a named version in its term. */
export const KEPT_BY_A_NAMED_VERSION = `EXISTS (SELECT 1 FROM pdf_versions v
  WHERE v.tab_id = p.tab_id AND v.term = p.term AND v.kind = 'named')`;

/** The statement that keeps a stored file as a previous version, for the batch that replaces it. */
export function previousStoredFileStatement(
  env: DocumentEnv,
  tabId: string,
  file: { blob: BlobKey; size: number },
  replaced: { at: number; reason: PdfStoredToldReason; term: number },
): D1PreparedStatement {
  return env.DOCUMENT_DB.prepare(
    `INSERT OR REPLACE INTO pdf_previous (tab_id, blob, size, replaced_at, reason, term) VALUES (?, ?, ?, ?, ?, ?)`,
  ).bind(tabId, file.blob, file.size, replaced.at, replaced.reason, replaced.term);
}

/** A tab's previous versions, the newest first. */
export async function previousStoredFiles(
  env: DocumentEnv,
  tabId: string,
): Promise<PreviousStoredFile[]> {
  const rows = await env.DOCUMENT_DB.prepare(
    `SELECT p.blob, p.size, p.replaced_at, ${KEPT_BY_A_NAMED_VERSION} AS kept
       FROM pdf_previous p WHERE p.tab_id = ? ORDER BY p.replaced_at DESC`,
  )
    .bind(tabId)
    .all<{ blob: BlobKey; size: number; replaced_at: number; kept: number }>();
  return rows.results.map((row) => ({
    blob: row.blob,
    size: row.size,
    replacedAt: row.replaced_at,
    kept: row.kept === 1,
  }));
}

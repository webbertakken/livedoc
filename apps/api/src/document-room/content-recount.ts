// The question the empty document clean-up asks a room before it moves its document (docs/specs/013-workspace/
// empty-document-cleanup.md "The sweep"): what the document holds, counted anew from the content itself, never from a
// count stored when it was last saved; and, where its tabs hold nothing now, whether the document holds something beside
// them or in its history. Reads only.
import type { ContentSummary } from '../db/content-summary';
import { LIVE_TAB_KINDS } from '../live-tabs/live-tab-kinds';
import { storedUpdates } from '../live-tabs/live-tab-store';
import type { DocumentEnv } from '../types';
import { contentSummaryOf, type LiveTabCount } from './content-summary';
import { layoutHoldsContentSql } from './sheet-content-sql';

type RoomQuestion = { table: string; where: string };

// Content that outlives the tab it was made on: a card stays the document's once its board is gone, and a slide keeps
// its notes once what it showed is.
const BESIDE_THE_TABS: readonly RoomQuestion[] = [
  { table: 'items', where: '1' },
  {
    table: 'document',
    where: `presentation IS NOT NULL AND CASE WHEN json_valid(presentation)
              THEN EXISTS (SELECT 1 FROM json_each(presentation, '$.decks') deck
                            WHERE COALESCE(json_array_length(deck.value, '$.slides'), 0) > 0)
              ELSE 1 END`,
  },
];

// A named version is kept for good, whatever it holds.
const NAMED_VERSIONS: readonly RoomQuestion[] = [
  { table: 'text_document_versions', where: "kind = 'named'" },
  { table: 'sheet_versions', where: "kind = 'named'" },
];

// What a spreadsheet's history can bring back: a cell, an object or a named function taken out, and a deleted sheet
// still stored (docs/specs/029-sheets/sheet-store.md "History").
const SHEET_HISTORY: readonly RoomQuestion[] = [
  { table: 'sheet_history_cells', where: 'existed = 1' },
  {
    table: 'sheet_history_sheets',
    where: `existed = 1 AND ${layoutHoldsContentSql('layout')} = 1`,
  },
  { table: 'sheet_history_workbook', where: "COALESCE(functions, '[]') <> '[]'" },
  { table: 'sheets', where: 'cell_count > 0' },
];

// A room stores one document, so a row of any of these is the document's.
async function roomHoldsMore(
  env: DocumentEnv,
  tables: ReadonlySet<string> | undefined,
): Promise<boolean> {
  const asked = [...BESIDE_THE_TABS, ...NAMED_VERSIONS, ...SHEET_HISTORY].filter(
    (q) => !tables || tables.has(q.table),
  );
  if (asked.length === 0) return false;
  const answers = await env.DOCUMENT_DB.batch(
    asked.map((q) =>
      env.DOCUMENT_DB.prepare(`SELECT 1 AS found FROM ${q.table} WHERE ${q.where} LIMIT 1`),
    ),
  );
  return answers.some((answer) => (answer.results?.length ?? 0) > 0);
}

/** The document's live tabs counted from their stored states, and whether anything was ever written in one. */
async function liveTabsRecounted(
  env: DocumentEnv,
  documentId: string,
  tables: ReadonlySet<string> | undefined,
): Promise<{ counts: Map<string, LiveTabCount>; everWritten: boolean }> {
  const counts = new Map<string, LiveTabCount>();
  let everWritten = false;
  for (const kind of LIVE_TAB_KINDS) {
    if (tables && !tables.has(kind.tables.updates)) continue;
    const { results } = await env.DOCUMENT_DB.prepare(
      `SELECT t.id FROM document_tabs dt JOIN tabs t ON t.id = dt.tab_id
        WHERE dt.document_id = ?1 AND json_valid(t.data) AND json_extract(t.data, '$.kind') = ?2`,
    )
      .bind(documentId, kind.tabKind)
      .all<{ id: string }>();
    for (const { id } of results ?? []) {
      const updates = await storedUpdates(env, kind, id);
      const { characters, hasContent } = kind.state.digest(updates);
      counts.set(id, { characters, hasContent });
      everWritten ||= kind.state.everWritten(updates);
    }
  }
  return { counts, everWritten };
}

/**
 * The content summary, its live tabs counted anew, and `hasContent` true as well where the document holds something
 * beside its tabs or in its history alone. `tables`: those a room's storage holds, read by a read-only view whose schema may be behind.
 */
export async function recountContent(
  env: DocumentEnv,
  documentId: string,
  tables?: ReadonlySet<string>,
): Promise<ContentSummary> {
  const live = await liveTabsRecounted(env, documentId, tables);
  const summary = await contentSummaryOf(env, documentId, tables, live.counts);
  const hasContent = summary.hasContent || live.everWritten || (await roomHoldsMore(env, tables));
  return { ...summary, hasContent };
}

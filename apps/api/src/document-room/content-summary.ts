// The content summary built in the room (docs/specs/006-document/document-storage.md "The content
// summary"), from its own tables: the D1-era list subqueries (the first tab's count, documentStatsSql) and the empty
// clean-up's test, moved here unchanged. Pushed to D1 by the outbox's document unit and answered by `create`.
// In a spreadsheet a sheet tab's content is its sheet's filled cells, counted where a tab counts its elements; a text
// document's is its characters, from its digest (docs/specs/034-text-documents/live-editing-and-storage.md "The digest").

import type { ContentSummary } from '../db/content-summary';
import { documentStatsSql, readDocumentStats } from '../db/tab-stats';
import type { DocumentEnv } from '../types';
import { LIVE_TAB_KINDS } from '../live-tabs/live-tab-kinds';

type LiveTabKind = (typeof LIVE_TAB_KINDS)[number];

// A live tab holds content when its digest says so, whatever its kind (kinds-outside-the-canvas.md "Live state").
const liveTabHasContent = (kinds: readonly LiveTabKind[]) =>
  kinds
    .map(
      (k) =>
        `       WHEN EXISTS (SELECT 1 FROM ${k.tables.digest} d WHERE d.tab_id = t.id AND d.has_content = 1) THEN 1\n`,
    )
    .join('');

// Every live tab's digest counts, of every kind given, for the document's tabs; none without a kind.
const liveTabRows = (kinds: readonly LiveTabKind[]) =>
  kinds.length === 0
    ? 'SELECT NULL AS tab_id, 0 AS characters, 0 AS state_bytes WHERE ?1 IS NULL AND 0'
    : kinds
        .map(
          (k) => `SELECT d.tab_id, d.characters, d.state_bytes
         FROM ${k.tables.digest} d JOIN document_tabs dt ON dt.tab_id = d.tab_id
        WHERE dt.document_id = ?1`,
        )
        .join('\n UNION ALL ');

// A tab holds content (docs/specs/013-workspace/empty-document-cleanup.md): an element, an article, a form or a filled
// dashboard slot, as `tabHoldsContent` (@livedoc/document) asks it of one tab in the editor. A body that is not JSON
// fails safe as content. A CASE, so SQLite stops at the first match.
const hasContent = (kinds: readonly LiveTabKind[]) => `CASE
       WHEN NOT json_valid(t.data) THEN 1
       WHEN COALESCE(json_array_length(t.data, '$.elements'), 0) > 0 THEN 1
       WHEN EXISTS (SELECT 1 FROM json_each(t.data, '$.articles')) THEN 1
       WHEN json_type(t.data, '$.form') = 'object' THEN 1
       WHEN json_type(t.data, '$.blob') = 'text' THEN 1
${liveTabHasContent(kinds)}       WHEN EXISTS (SELECT 1 FROM json_each(t.data, '$.dashboard.rows') r, json_each(r.value, '$.slots') s
                     WHERE json_type(s.value, '$.content') = 'object') THEN 1
       ELSE 0
     END`;

type TabCountRow = {
  tab_id: string;
  element_count: number;
  has_content: number;
  // The tab names a stored file (a PDF document's): it always has that to draw.
  holds_file: number;
  // The tab is a text document.
  text_document: number;
};
// A spreadsheet's sheet tab: its sheets' filled cells and their stored bytes.
type SheetTabRow = { tab_id: string; cells: number; bytes: number };
// A live tab (a text document's): its characters and its stored state's bytes, as its last digest counted them.
type LiveTabRow = { tab_id: string; characters: number; state_bytes: number };

// The document's first tab where it is a PDF tab (docs/specs/035-pdf-documents/starting-and-finding.md "Finding it"):
// its pages as they stand, from its digest, and what the room read of its stored file, if it has.
const FIRST_PDF_SQL = `SELECT d.pages AS pages, r.reading AS reading
         FROM document_tabs dt JOIN tabs t ON t.id = dt.tab_id
         LEFT JOIN pdf_digest d ON d.tab_id = t.id
         LEFT JOIN pdf_file_readings r ON r.blob = json_extract(t.data, '$.blob')
        WHERE dt.document_id = ?1 AND json_valid(t.data) AND json_extract(t.data, '$.kind') = 'pdf'
          AND dt.order_index = (SELECT MIN(order_index) FROM document_tabs WHERE document_id = ?1)`;
type FirstPdfRow = { pages: number | null; reading: string | null };

// A PDF document's facts for the lists: its pages, and whether its stored file is signed, protected or unreadable.
function pdfFactsOf(row: FirstPdfRow | undefined): Pick<ContentSummary, 'pdf'> {
  if (!row) return {};
  let state: unknown = null;
  let signed = false;
  let read = 0;
  try {
    const reading = row.reading
      ? (JSON.parse(row.reading) as { state?: unknown; signed?: unknown; names?: unknown })
      : null;
    state = reading?.state ?? null;
    signed = reading?.signed === true;
    read = Array.isArray(reading?.names) ? reading.names.length : 0;
  } catch {
    console.warn('[pdf] summary-reading-unreadable');
  }
  return {
    pdf: {
      // The digest counts the pages once a change names the stored file; until then the file's own, as read.
      pages: row.pages || read,
      ...(signed ? { signed: true as const } : {}),
      ...(state === 'protected' ? { protected: true as const } : {}),
      ...(state === 'unreadable' ? { unreadable: true as const } : {}),
    },
  };
}

// The statements as a room of the current schema asks them, built once.
const ALL_KINDS = {
  hasContent: hasContent(LIVE_TAB_KINDS),
  liveTabRows: liveTabRows(LIVE_TAB_KINDS),
};

/**
 * The summary, from the room's own tables. Given the tables a room's storage holds (`tables`, read by a read-only
 * view, whose schema may be behind), it asks only of those: a live tab kind whose digest table is not there yet has no
 * tab, and no `sheets` or `workbook` table means no spreadsheet (document-storage.md "Refreshing the summaries").
 */
export async function contentSummaryOf(
  env: DocumentEnv,
  documentId: string,
  tables?: ReadonlySet<string>,
): Promise<ContentSummary> {
  const kinds = tables ? LIVE_TAB_KINDS.filter((k) => tables.has(k.tables.digest)) : null;
  const sql = kinds
    ? { hasContent: hasContent(kinds), liveTabRows: liveTabRows(kinds) }
    : ALL_KINDS;
  const spreadsheets = !tables || (tables.has('sheets') && tables.has('workbook'));
  const none = env.DOCUMENT_DB.prepare('SELECT 1 WHERE 0');
  const pdfs = !tables || (tables.has('pdf_digest') && tables.has('pdf_file_readings'));
  const [tabs, stats, sheetTabs, textDocumentTabs, workbook, firstPdf] =
    await env.DOCUMENT_DB.batch([
      env.DOCUMENT_DB.prepare(
        `SELECT dt.tab_id, COALESCE(t.element_count, -1) AS element_count, ${sql.hasContent} AS has_content,
              CASE WHEN json_valid(t.data) AND json_type(t.data, '$.blob') = 'text' THEN 1 ELSE 0 END AS holds_file,
              CASE WHEN json_valid(t.data) AND json_extract(t.data, '$.kind') = 'text-document' THEN 1 ELSE 0 END
                AS text_document
         FROM document_tabs dt JOIN tabs t ON t.id = dt.tab_id
        WHERE dt.document_id = ?
        ORDER BY dt.order_index ASC`,
      ).bind(documentId),
      env.DOCUMENT_DB.prepare(`SELECT ${documentStatsSql('?1')}`).bind(documentId),
      // Only a spreadsheet's, and only sheets on a tab the document holds (a deleted tab's waits to expire).
      spreadsheets
        ? env.DOCUMENT_DB.prepare(
            `SELECT s.tab_id, SUM(s.cell_count) AS cells, SUM(s.cell_bytes) AS bytes
         FROM sheets s JOIN document_tabs dt ON dt.document_id = s.document_id AND dt.tab_id = s.tab_id
        WHERE s.document_id = ?1 AND EXISTS (SELECT 1 FROM workbook w WHERE w.document_id = ?1)
        GROUP BY s.tab_id`,
          ).bind(documentId)
        : none,
      env.DOCUMENT_DB.prepare(sql.liveTabRows).bind(documentId),
      spreadsheets
        ? env.DOCUMENT_DB.prepare('SELECT 1 AS y FROM workbook WHERE document_id = ?').bind(
            documentId,
          )
        : none,
      pdfs ? env.DOCUMENT_DB.prepare(FIRST_PDF_SQL).bind(documentId) : none,
    ]);
  const rows = (tabs?.results ?? []) as TabCountRow[];
  const sheets = new Map(((sheetTabs?.results ?? []) as SheetTabRow[]).map((r) => [r.tab_id, r]));
  const texts = new Map(
    ((textDocumentTabs?.results ?? []) as LiveTabRow[]).map((r) => [r.tab_id, r]),
  );
  const countOf = (row: TabCountRow): number => {
    const sheet = sheets.get(row.tab_id);
    const count = sheet ? sheet.cells : (texts.get(row.tab_id)?.characters ?? row.element_count);
    // A PDF's live changes count no characters, and a tab stored before its file was counted says 0: its file is
    // still there to draw, so its thumbnail is asked for.
    return row.holds_file === 1 ? Math.max(1, count) : count;
  };
  const tabCounts: Record<string, number> = {};
  for (const row of rows) tabCounts[row.tab_id] = countOf(row);
  const raw = (stats?.results?.[0] as { doc_stats?: string | null } | undefined)?.doc_stats;
  return {
    v: 1,
    tabs: rows.length,
    firstTabCount: rows[0] ? countOf(rows[0]) : null,
    tabCounts,
    stats: withText(withCells(readDocumentStats(raw ?? null), [...sheets.values()]), [
      ...texts.values(),
    ]),
    hasContent: rows.some((r) => r.has_content === 1 || (sheets.get(r.tab_id)?.cells ?? 0) > 0),
    ...(workbook?.results?.length ? { spreadsheet: true as const } : {}),
    ...(rows.some((r) => r.text_document === 1) ? { textDocument: true as const } : {}),
    ...pdfFactsOf(firstPdf?.results?.[0] as FirstPdfRow | undefined),
  };
}

// A spreadsheet's stats: its filled cells are its elements, and their bytes join the tabs'.
function withCells(
  stats: ContentSummary['stats'],
  sheets: readonly SheetTabRow[],
): ContentSummary['stats'] {
  if (!stats || sheets.length === 0) return stats;
  let cells = 0;
  let bytes = 0;
  for (const s of sheets) {
    cells += s.cells;
    bytes += s.bytes;
  }
  return { ...stats, elements: cells, bytes: stats.bytes + bytes };
}

// A text document's stats: its characters join the elements, its stored state's bytes the tabs'.
function withText(
  stats: ContentSummary['stats'],
  texts: readonly LiveTabRow[],
): ContentSummary['stats'] {
  if (!stats || texts.length === 0) return stats;
  let characters = 0;
  let bytes = 0;
  for (const t of texts) {
    characters += t.characters;
    bytes += t.state_bytes;
  }
  return { ...stats, elements: stats.elements + characters, bytes: stats.bytes + bytes };
}
